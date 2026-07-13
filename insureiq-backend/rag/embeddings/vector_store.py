"""
Takes clause chunks (from chunker.py) and stores them in ChromaDB.

ChromaDB automatically turns each chunk's text into a vector embedding
using a small built-in model (all-MiniLM-L6-v2, ~80MB) — no OpenAI or
Claude API key needed for this step. This is what makes semantic search
possible: "Can I claim for a stolen phone" will match a clause about
"theft of personal belongings while travelling" even though they don't
share any exact words.

Each policy gets its own ChromaDB "collection" so policies never mix.
"""
import chromadb

# Persistent client = saves to disk, survives server restarts.
# For the hackathon this can just live in a local folder.
client = chromadb.PersistentClient(path="./chroma_store")


def get_collection_name(policy_id: str) -> str:
    return f"policy_{policy_id}"


def index_policy(policy_id: str, chunks: list[dict]) -> int:
    """
    Embeds and stores every clause chunk for one policy.
    Returns the number of chunks indexed.
    """
    collection_name = get_collection_name(policy_id)

    # If this policy was indexed before (re-upload), start clean.
    try:
        client.delete_collection(collection_name)
    except Exception:
        pass

    collection = client.create_collection(name=collection_name)

    collection.add(
        ids=[c["chunk_id"] for c in chunks],
        documents=[c["text"] for c in chunks],
        metadatas=[
            {
                "clause_number": c["clause_number"],
                "section_title": c["section_title"],
                "page_number": c["page_number"],
            }
            for c in chunks
        ],
    )
    return len(chunks)


def search_policy(policy_id: str, query: str, top_k: int = 3) -> list[dict]:
    """
    Semantic search: returns the top_k clauses most relevant to the query.
    """
    collection = client.get_collection(get_collection_name(policy_id))
    results = collection.query(query_texts=[query], n_results=top_k)

    matches = []
    for i in range(len(results["ids"][0])):
        matches.append({
            "clause_number": results["metadatas"][0][i]["clause_number"],
            "section_title": results["metadatas"][0][i]["section_title"],
            "page_number": results["metadatas"][0][i]["page_number"],
            "text": results["documents"][0][i],
            "distance": results["distances"][0][i],  # lower = more relevant
        })
    return matches


if __name__ == "__main__":
    import sys
    sys.path.append("../parsers")
    from pdf_parser import parse_pdf
    from chunker import chunk_pages

    pages = parse_pdf("../../uploads/sample.pdf")
    chunks = chunk_pages(pages)

    n = index_policy("star_health_demo", chunks)
    print(f"Indexed {n} clauses into ChromaDB.\n")

    test_queries = [
        "Is knee replacement surgery covered?",
        "Can I claim for LASIK eye surgery?",
        "I was diagnosed with diabetes before buying this policy, is it covered?",
    ]

    for q in test_queries:
        print(f"QUERY: {q}")
        results = search_policy("star_health_demo", q, top_k=2)
        for r in results:
            print(f"  -> Clause {r['clause_number']} ({r['section_title']}, page {r['page_number']}, distance {r['distance']:.3f})")
            print(f"     {r['text'][:100]}...")
        print()
