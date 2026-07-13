"""
Smart chunking: splits policy text by clause boundaries instead of
fixed character counts. Fixed-size chunking is the naive approach
most "chat with PDF" projects use, and it's bad for insurance docs
because it can split a clause's condition from its exception mid-sentence.

Strategy:
1. Detect section headings (e.g. "Section 4: Coverage and Benefits")
2. Within each section, detect clause markers (e.g. "Clause 4.2")
3. Each clause becomes one chunk, tagged with its clause number,
   section title, and source page number.
"""
import re

SECTION_PATTERN = re.compile(r"^Section\s+(\d+):\s*(.+)$", re.MULTILINE)
CLAUSE_PATTERN = re.compile(r"Clause\s+(\d+\.\d+)\s*[—\-–]\s*")


def chunk_pages(pages: list[dict]) -> list[dict]:
    """
    Input: list of {"page_number": int, "text": str} from pdf_parser.parse_pdf
    Output: list of chunk dicts, each representing one clause:
        {
            "chunk_id": "4.2",
            "section_title": "Coverage and Benefits",
            "clause_number": "4.2",
            "text": "...",
            "page_number": 3
        }
    """
    current_section = "General"
    chunks = []

    for page in pages:
        text = page["text"]
        page_number = page["page_number"]

        # A page can contain multiple sections, so we can't just take the
        # first heading match — we need each heading's position in the
        # text so we can tell which section a given clause falls under.
        section_matches = list(SECTION_PATTERN.finditer(text))

        def section_for_position(pos: int) -> str:
            """Find the nearest section heading that appears before `pos`."""
            applicable = current_section
            for m in section_matches:
                if m.start() <= pos:
                    applicable = m.group(2).strip()
                else:
                    break
            return applicable

        # Use finditer (not split) so we keep each clause marker's
        # character position, needed to look up the correct section.
        clause_matches = list(CLAUSE_PATTERN.finditer(text))
        if not clause_matches:
            if section_matches:
                current_section = section_matches[-1].group(2).strip()
            continue

        for i, m in enumerate(clause_matches):
            clause_number = m.group(1)
            start = m.end()
            end = clause_matches[i + 1].start() if i + 1 < len(clause_matches) else len(text)
            clause_text = text[start:end].strip()
            clause_text = clause_text.split("Section ")[0].strip()

            if not clause_text:
                continue

            chunks.append({
                "chunk_id": clause_number,
                "clause_number": clause_number,
                "section_title": section_for_position(m.start()),
                "text": clause_text,
                "page_number": page_number,
            })

        if section_matches:
            current_section = section_matches[-1].group(2).strip()

    return chunks


if __name__ == "__main__":
    import sys
    import json
    sys.path.append("..")
    from pdf_parser import parse_pdf

    path = sys.argv[1] if len(sys.argv) > 1 else "../../uploads/sample.pdf"
    pages = parse_pdf(path)
    chunks = chunk_pages(pages)
    print(f"Extracted {len(chunks)} clause chunks.\n")
    for c in chunks[:3]:
        print(json.dumps(c, indent=2))
        print("---")
