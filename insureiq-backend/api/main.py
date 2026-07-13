"""
The actual web server. This is what your React frontend will call instead
of using mock/fake data.

Endpoints (matching your original spec):
  POST /upload        - upload a policy PDF, parses + chunks + indexes it
  POST /query          - ask a question about a policy, get a decision back
  GET  /policy/{id}    - basic info about one uploaded policy
  GET  /policies       - list all uploaded policies
  GET  /history/{id}   - past questions asked about a policy

Run it with (from the insureiq-backend folder, venv active):
    uvicorn api.main:app --reload --port 8000

Then open http://localhost:8000/docs - FastAPI auto-generates a page where
you can test every endpoint by clicking buttons, no frontend needed yet.
"""
import os
import sys
import shutil

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(os.path.join(BASE_DIR, "rag", "parsers"))
sys.path.append(os.path.join(BASE_DIR, "rag", "embeddings"))
sys.path.append(os.path.join(BASE_DIR, "rag", "llm"))

from pdf_parser import parse_pdf          # noqa: E402
from chunker import chunk_pages           # noqa: E402
from vector_store import index_policy, search_policy  # noqa: E402
from reasoner import get_decision, get_comparison_recommendation  # noqa: E402

from api import store

app = FastAPI(title="InsureIQ AI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)


class QueryRequest(BaseModel):
    policy_id: str
    question: str


class CompareRequest(BaseModel):
    policy_id_a: str
    policy_id_b: str


# Standard questions asked against BOTH policies to build the comparison
# table. Keep this list short — each one is a real AI call per policy.
COMPARISON_QUESTIONS = [
    ("Sum Insured", "What is the total sum insured under this policy?"),
    ("Premium", "What is the annual premium amount for this policy?"),
    ("Knee Replacement", "Is knee replacement surgery covered, and if so up to what amount?"),
    ("Pre-existing Conditions", "What is the waiting period for pre-existing conditions?"),
    ("LASIK / Dental", "Is LASIK eye surgery or dental treatment covered under this policy?"),
]


@app.get("/")
def root():
    return {"status": "InsureIQ AI backend is running"}


@app.post("/upload")
async def upload_policy(file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported right now.")

    save_path = os.path.join(UPLOAD_DIR, file.filename)
    contents = await file.read()
    with open(save_path, "wb") as f:
        f.write(contents)

    try:
        pages = parse_pdf(save_path)
        chunks = chunk_pages(pages)
    except Exception as e:
        raise HTTPException(500, f"Could not read this PDF: {e}")

    if not chunks:
        raise HTTPException(
            400,
            "No clauses could be extracted from this PDF. Try a different file.",
        )

    policy_id = store.create_policy(file.filename, chunks)
    index_policy(policy_id, chunks)

    return store.get_policy(policy_id)


@app.get("/policies")
def list_policies():
    return store.list_policies()


@app.get("/policy/{policy_id}")
def get_policy(policy_id: str):
    policy = store.get_policy(policy_id)
    if not policy:
        raise HTTPException(404, "Policy not found.")
    return policy


@app.post("/query")
def query_policy(req: QueryRequest):
    policy = store.get_policy(req.policy_id)
    if not policy:
        raise HTTPException(404, "Policy not found. Upload it first.")

    retrieved_clauses = search_policy(req.policy_id, req.question, top_k=3)
    if not retrieved_clauses:
        raise HTTPException(500, "No clauses indexed for this policy yet.")

    decision = get_decision(req.question, retrieved_clauses)
    decision["source_clauses"] = retrieved_clauses

    store.add_chat_entry(req.policy_id, req.question, decision)
    return decision


@app.get("/history/{policy_id}")
def get_history(policy_id: str):
    if not store.get_policy(policy_id):
        raise HTTPException(404, "Policy not found.")
    return store.get_chat_history(policy_id)


@app.post("/compare")
def compare_policies(req: CompareRequest):
    policy_a = store.get_policy(req.policy_id_a)
    policy_b = store.get_policy(req.policy_id_b)
    if not policy_a or not policy_b:
        raise HTTPException(404, "One or both policies not found.")

    rows = []
    for label, question in COMPARISON_QUESTIONS:
        clauses_a = search_policy(req.policy_id_a, question, top_k=2)
        clauses_b = search_policy(req.policy_id_b, question, top_k=2)
        answer_a = get_decision(question, clauses_a)["reason"] if clauses_a else "No matching clause found."
        answer_b = get_decision(question, clauses_b)["reason"] if clauses_b else "No matching clause found."
        rows.append({
            "label": label,
            "policy_a_answer": answer_a,
            "policy_b_answer": answer_b,
        })

    recommendation = get_comparison_recommendation(policy_a["filename"], policy_b["filename"], rows)

    return {
        "policy_a": {"policy_id": policy_a["policy_id"], "filename": policy_a["filename"]},
        "policy_b": {"policy_id": policy_b["policy_id"], "filename": policy_b["filename"]},
        "rows": rows,
        "recommendation": recommendation,
    }