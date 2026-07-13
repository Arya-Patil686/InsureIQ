"""
Parses a policy PDF into raw text, page by page.
We keep page numbers attached to text because the frontend's
explainability feature ("Policy Page 12 -> Clause 4.2") needs to
point back to a specific page.
"""
import pdfplumber


def parse_pdf(file_path: str) -> list[dict]:
    """
    Returns a list of {"page_number": int, "text": str} dicts,
    one per page of the PDF.
    """
    pages = []
    with pdfplumber.open(file_path) as pdf:
        for i, page in enumerate(pdf.pages):
            text = page.extract_text() or ""
            pages.append({
                "page_number": i + 1,
                "text": text
            })
    return pages


if __name__ == "__main__":
    import sys
    import json

    path = sys.argv[1] if len(sys.argv) > 1 else "../../uploads/sample.pdf"
    result = parse_pdf(path)
    print(f"Parsed {len(result)} pages.")
    print(json.dumps(result[0], indent=2)[:500])
