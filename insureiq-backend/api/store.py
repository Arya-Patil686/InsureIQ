"""
Super simple in-memory "database" for the hackathon.

Real apps would use PostgreSQL here (your original spec mentions it), but
that means installing Postgres, running migrations, etc. — extra setup that
doesn't add anything to your demo. This dict-based store does the same job
for now. Swapping it for real Postgres later is a contained change (only
this file), it won't touch your API routes or RAG pipeline.

NOTE: this resets every time you restart the server (Ctrl+C then
uvicorn again = empty again). That's expected and fine for a hackathon.
"""
import uuid
from datetime import datetime

policies: dict[str, dict] = {}
chat_history: dict[str, list[dict]] = {}  # policy_id -> list of Q&A


def create_policy(filename: str, chunks: list[dict]) -> str:
    policy_id = str(uuid.uuid4())[:8]
    policies[policy_id] = {
        "policy_id": policy_id,
        "filename": filename,
        "num_clauses": len(chunks),
        "clauses": chunks,  # full clause text/section/page for each clause
        "uploaded_at": datetime.utcnow().isoformat(),
        "status": "ready",
    }
    chat_history[policy_id] = []
    return policy_id


def get_policy(policy_id: str) -> dict | None:
    return policies.get(policy_id)


def list_policies() -> list[dict]:
    return list(policies.values())


def add_chat_entry(policy_id: str, question: str, decision: dict) -> None:
    chat_history.setdefault(policy_id, []).append({
        "question": question,
        "decision": decision,
        "asked_at": datetime.utcnow().isoformat(),
    })


def get_chat_history(policy_id: str) -> list[dict]:
    return chat_history.get(policy_id, [])