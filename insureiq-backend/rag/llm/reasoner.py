"""
Takes the top clauses returned by vector_store.search_policy() and asks an
LLM (via Groq's free API) to decide whether a claim is covered, using ONLY
those clauses as evidence.

Why Groq: it's free, no credit card, and it speaks the exact same API shape
as OpenAI, so this code would work unchanged if you ever pointed it at a
paid provider later. We just point the "base_url" at Groq instead.

This is the piece that turns:
  [Clause 4.2 text, Clause 5.1 text]
into:
  {"decision": "Covered", "coverage": 300000, "confidence": 0.97, ...}
which is exactly the shape your React decision card expects.
"""
import os
import json
import requests
from dotenv import load_dotenv

load_dotenv()  # reads GROQ_API_KEY from a .env file (see .env.example)

GROQ_API_KEY = os.environ.get("GROQ_API_KEY")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = "llama-3.3-70b-versatile"  # free tier, strong instruction-following

SYSTEM_PROMPT = """You are an insurance claims assistant. You will be given \
one or more policy clauses and a customer question or claim scenario.

Rules you MUST follow:
1. Answer ONLY using the clauses provided. Never use outside knowledge about \
insurance in general.
2. If the clauses don't contain enough information to decide, set "decision" \
to "Not enough evidence" — do not guess.
3. Calibrate "confidence" honestly — it should NOT default to 1.0. Use 1.0 \
only when a clause states the outcome explicitly and unambiguously (e.g. a \
named exclusion or an exact rupee limit). Lower it (e.g. 0.6-0.85) when you \
had to infer, combine multiple clauses, or the wording leaves any ambiguity. \
Use 0.3-0.5 when evidence is thin.
4. "coverage" must be a plain number (no currency symbols, no commas, no \
quotes) — e.g. 300000, not "₹3,00,000" or "300000".
5. Respond with ONLY a raw JSON object, no markdown fences, no preamble, no \
explanation outside the JSON. The JSON must have exactly this shape:

{
  "decision": "Covered" | "Not Covered" | "Not enough evidence",
  "coverage": <number, in rupees, 0 if not covered or unknown>,
  "confidence": <number between 0 and 1>,
  "reason": "<one or two sentence plain-language explanation>",
  "clauses": ["<clause numbers you actually relied on, e.g. 4.2>"]
}
"""


def build_user_prompt(question: str, clauses: list[dict]) -> str:
    clause_block = "\n\n".join(
        f"Clause {c['clause_number']} ({c['section_title']}, page {c['page_number']}):\n{c['text']}"
        for c in clauses
    )
    return f"""POLICY CLAUSES:
{clause_block}

CUSTOMER QUESTION / CLAIM:
{question}

Return the JSON decision now."""


def get_decision(question: str, clauses: list[dict]) -> dict:
    """
    clauses: the list returned by vector_store.search_policy()
    Returns a dict matching the decision-card shape the frontend expects.
    """
    if not GROQ_API_KEY:
        raise RuntimeError(
            "GROQ_API_KEY not found. Create a .env file (copy .env.example) "
            "and paste your key in, e.g. GROQ_API_KEY=gsk_xxxxx"
        )

    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_user_prompt(question, clauses)},
        ],
        "temperature": 0.1,  # low = consistent, less "creative" guessing
        "response_format": {"type": "json_object"},  # forces valid JSON back
    }
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }

    resp = requests.post(GROQ_URL, headers=headers, json=payload, timeout=30)
    resp.raise_for_status()
    raw_text = resp.json()["choices"][0]["message"]["content"]

    try:
        decision = json.loads(raw_text)
        # The model sometimes returns numbers as strings (e.g. "300000").
        # Force them to real numbers so the frontend never has to guess.
        try:
            decision["coverage"] = float(decision.get("coverage", 0)) 
            if decision["coverage"] == int(decision["coverage"]):
                decision["coverage"] = int(decision["coverage"])
        except (ValueError, TypeError):
            decision["coverage"] = 0
        try:
            decision["confidence"] = round(float(decision.get("confidence", 0)), 2)
        except (ValueError, TypeError):
            decision["confidence"] = 0.0
    except json.JSONDecodeError:
        # Extremely rare with response_format=json_object, but fail safe
        # rather than crash the whole request.
        decision = {
            "decision": "Not enough evidence",
            "coverage": 0,
            "confidence": 0.0,
            "reason": "The AI response could not be parsed. Please try again.",
            "clauses": [],
        }

    # Defensive type-cleanup: the model is instructed to send numbers, but
    # never trust an LLM's formatting 100% — coerce so the frontend always
    # gets the types it expects, even on an off day from the model.
    try:
        decision["coverage"] = float(str(decision.get("coverage", 0)).replace(",", "").replace("₹", "").strip() or 0)
    except (ValueError, TypeError):
        decision["coverage"] = 0

    try:
        conf = float(decision.get("confidence", 0))
        decision["confidence"] = max(0.0, min(1.0, conf))  # clamp to 0-1
    except (ValueError, TypeError):
        decision["confidence"] = 0.0

    decision.setdefault("clauses", [])
    decision.setdefault("reason", "")
    decision.setdefault("decision", "Not enough evidence")

    return decision


def get_comparison_recommendation(name_a: str, name_b: str, rows: list[dict]) -> str:
    """
    Given the per-question answers already gathered for two policies, ask the
    LLM for a short plain-language recommendation. Not JSON here — just a
    couple of sentences, since this is a summary, not a structured decision.
    """
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY not found. See .env.example.")

    summary = "\n".join(
        f"- {r['label']}: {name_a} says \"{r['policy_a_answer']}\" | {name_b} says \"{r['policy_b_answer']}\""
        for r in rows
    )
    payload = {
        "model": MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are an insurance advisor. You will be given a side-by-side "
                    "comparison of two insurance policies across a few features. "
                    "Write a short, 2-3 sentence, plain-language recommendation. "
                    "Mention both policy names by name. Be specific about which "
                    "policy is better for which kind of buyer, based ONLY on the "
                    "comparison data given. Do not use JSON — plain text only."
                ),
            },
            {
                "role": "user",
                "content": f"Policy A: {name_a}\nPolicy B: {name_b}\n\nComparison:\n{summary}\n\nWrite the recommendation now.",
            },
        ],
        "temperature": 0.3,
    }
    headers = {"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"}
    resp = requests.post(GROQ_URL, headers=headers, json=payload, timeout=30)
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"].strip()


if __name__ == "__main__":
    import sys
    sys.path.append("../embeddings")
    sys.path.append("../parsers")
    from vector_store import search_policy, index_policy
    from pdf_parser import parse_pdf
    from chunker import chunk_pages

    # Make sure the sample policy is indexed (safe to re-run)
    pages = parse_pdf("../../uploads/sample.pdf")
    chunks = chunk_pages(pages)
    index_policy("star_health_demo", chunks)

    test_cases = [
        "Is knee replacement surgery covered?",
        "Can I claim for LASIK eye surgery?",
        "My father is 58, had bypass surgery after a heart attack, hospital bill is 4.5 lakh. Will insurance cover it?",
    ]

    for question in test_cases:
        print(f"QUESTION: {question}")
        retrieved = search_policy("star_health_demo", question, top_k=3)
        result = get_decision(question, retrieved)
        print(json.dumps(result, indent=2))
        print()