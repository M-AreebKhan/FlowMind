"""Reading and writing PDF files.

- extract_text(): the text inside an uploaded PDF (pypdf), so it can be searched and summarised.
- note_pdf():      a typed note as a neat PDF.
- study_notes_pdf(): the AI's study notes (overview, key points, key terms, exam questions) as a PDF.

The PDFs use the built-in Helvetica font, which only has Latin letters. Text is cleaned with
pdf_safe() first: curly quotes and dashes become plain ones, and characters the font cannot draw
(for example Arabic script) are left out. The AI is asked to write Arabic terms in Latin letters
(e.g. "Tawhid") for exactly this reason.
"""

import io
import re
import unicodedata
from datetime import date

from fpdf import FPDF
from fpdf.enums import XPos, YPos
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_PAGES = 300  # pages read from one uploaded PDF

ACCENT = (109, 40, 217)   # violet, like the app
INK = (17, 24, 39)
MUTED = (100, 116, 139)
LINE = (226, 232, 240)

_REPLACEMENTS = {
    "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-",
    "…": "...", "•": "-", " ": " ", "→": "->", "←": "<-", "≤": "<=",
    "≥": ">=", "×": "x", "−": "-", "ﬁ": "fi", "ﬂ": "fl",
}


def pdf_safe(text: str) -> str:
    """Text the built-in PDF font can draw (Latin-1). Other characters are dropped."""
    for bad, good in _REPLACEMENTS.items():
        text = text.replace(bad, good)
    text = unicodedata.normalize("NFKC", text)
    text = text.encode("latin-1", "ignore").decode("latin-1")
    # Brackets that only held dropped characters, e.g. "Tawhid ()" -> "Tawhid".
    text = re.sub(r"\s*\(\s*\)", "", text)
    return re.sub(r"[ \t]{2,}", " ", text)


def extract_text(data: bytes) -> str:
    """All text in a PDF, page by page. Raises ValueError if the file isn't a readable PDF."""
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ValueError("This PDF is password-protected. Remove the password and upload it again.")
        pages = [page.extract_text() or "" for page in reader.pages[:MAX_PAGES]]
    except PdfReadError as error:
        raise ValueError("This file isn't a readable PDF.") from error
    text = "\n\n".join(p.strip() for p in pages if p.strip())
    return text


class _NotesPDF(FPDF):
    """A4 page with a small "FlowMind · course" header and page numbers."""

    def __init__(self, course: str):
        super().__init__(format="A4")
        self.course = pdf_safe(course)
        self.set_margins(18, 18, 18)
        self.set_auto_page_break(auto=True, margin=18)
        self.set_title("FlowMind notes")

    def header(self):
        self.set_font("Helvetica", "B", 9)
        self.set_text_color(*ACCENT)
        self.cell(0, 6, "FlowMind", new_x=XPos.RIGHT, new_y=YPos.TOP)
        self.set_font("Helvetica", "", 9)
        self.set_text_color(*MUTED)
        self.set_x(self.l_margin)
        self.cell(0, 6, f"{self.course}  |  {date.today().strftime('%d %b %Y')}", align="R",
                  new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_draw_color(*LINE)
        self.line(self.l_margin, self.get_y() + 1, self.w - self.r_margin, self.get_y() + 1)
        self.ln(6)

    def footer(self):
        self.set_y(-12)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*MUTED)
        self.cell(0, 6, f"Page {self.page_no()} of {{nb}}", align="C")

    # ---- building blocks ----

    def title_block(self, title: str, subtitle: str):
        self.set_font("Helvetica", "B", 20)
        self.set_text_color(*INK)
        self.multi_cell(0, 9, pdf_safe(title), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        if subtitle:
            self.set_font("Helvetica", "", 10)
            self.set_text_color(*MUTED)
            self.multi_cell(0, 5.5, pdf_safe(subtitle), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.ln(4)

    def heading(self, text: str):
        self.ln(2)
        self.set_font("Helvetica", "B", 13)
        self.set_text_color(*ACCENT)
        self.cell(0, 8, pdf_safe(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_text_color(*INK)

    def paragraph(self, text: str):
        self.set_font("Helvetica", "", 11)
        self.set_text_color(*INK)
        self.multi_cell(0, 6, pdf_safe(text), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.ln(1)

    def bullet(self, text: str, marker: str = "-"):
        self.set_font("Helvetica", "", 11)
        self.set_text_color(*INK)
        indent = 6
        self.cell(indent, 6, marker, new_x=XPos.RIGHT, new_y=YPos.TOP)
        self.multi_cell(0, 6, pdf_safe(text), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def term(self, name: str, definition: str):
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(*INK)
        self.multi_cell(0, 6, pdf_safe(name), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_font("Helvetica", "", 11)
        self.set_text_color(*MUTED)
        self.multi_cell(0, 6, pdf_safe(definition), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.ln(1.5)

    def to_bytes(self) -> bytes:
        return bytes(self.output())


def note_pdf(title: str, course: str, content: str) -> bytes:
    """A typed note as a PDF: title, then the text paragraph by paragraph."""
    pdf = _NotesPDF(course)
    pdf.add_page()
    pdf.title_block(title, f"Note in the {course} folder")
    for block in content.split("\n\n"):
        if block.strip():
            pdf.paragraph(block.strip())
    return pdf.to_bytes()


def study_notes_pdf(notes: dict, course: str, sources: list[str]) -> bytes:
    """The AI's study notes as a PDF. `notes` has: title, overview, key_points, key_terms, exam_questions."""
    pdf = _NotesPDF(course)
    pdf.add_page()
    pdf.title_block(notes["title"], "Study notes made by FlowMind AI from: " + ", ".join(sources))

    pdf.heading("Overview")
    pdf.paragraph(notes["overview"])

    if notes["key_points"]:
        pdf.heading("Key points")
        for point in notes["key_points"]:
            pdf.bullet(point)

    if notes["key_terms"]:
        pdf.heading("Key terms")
        for item in notes["key_terms"]:
            pdf.term(item["term"], item["definition"])

    if notes["exam_questions"]:
        pdf.heading("Practice questions")
        for number, question in enumerate(notes["exam_questions"], start=1):
            pdf.bullet(question, marker=f"{number}.")

    return pdf.to_bytes()


def study_notes_text(notes: dict) -> str:
    """The same study notes as plain text, so they can be searched and summarised again."""
    lines = [notes["title"], "", notes["overview"], "", "Key points:"]
    lines += [f"- {point}" for point in notes["key_points"]]
    lines += ["", "Key terms:"]
    lines += [f"- {item['term']}: {item['definition']}" for item in notes["key_terms"]]
    lines += ["", "Practice questions:"]
    lines += [f"{n}. {q}" for n, q in enumerate(notes["exam_questions"], start=1)]
    return "\n".join(lines)
