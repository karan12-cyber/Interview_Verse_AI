"""Integration checks for the generated resume report PDF."""

from __future__ import annotations

import unittest
from io import BytesIO

from pypdf import PdfReader

from src.job_guidance import generate_career_guidance
from src.report_generator import build_resume_report_pdf
from src.skills_extractor import SkillExtractor


class ReportGeneratorTests(unittest.TestCase):
    def test_pdf_is_a_real_document_with_the_student_report_sections(self):
        guidance = generate_career_guidance(
            """Skills
Python, SQL
Projects
Built a Python analytics dashboard with SQL for sales reporting.
Education
Bachelor's degree in Computer Science.
""",
            """Data Analyst
Required Skills
- Python
- SQL
- Excel
Responsibilities
- Analyze customer data and build reports for business teams.
""",
            SkillExtractor.from_file(),
        )

        pdf = build_resume_report_pdf("candidate.pdf", guidance, "2026-12-03")
        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertGreater(len(pdf), 1_000)

        reader = PdfReader(BytesIO(pdf))
        self.assertGreaterEqual(len(reader.pages), 1)
        extracted = "\n".join(page.extract_text() or "" for page in reader.pages)
        for expected in (
            "Resume Job Suitability Report",
            "Job Suitability",
            "Skills Match",
            "Resume Improvements",
            "What to Prepare",
            "Interview Practice",
            "Coding Practice",
            "Seven-Day Preparation Roadmap",
            "Excel",
        ):
            self.assertIn(expected, extracted)


if __name__ == "__main__":
    unittest.main()
