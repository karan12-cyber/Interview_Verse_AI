"""Private HTTP contract checks for PDF report delivery."""

from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.main import app


class ReportApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.token = "report-test-token"
        self.environment = patch.dict(os.environ, {"RESUME_ANALYZER_SERVICE_TOKEN": self.token})
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def test_report_requires_internal_service_token(self):
        response = self.client.post("/report", json={"careerGuidance": {}})
        self.assertEqual(response.status_code, 401)

    def test_report_returns_pdf_with_attachment_headers(self):
        response = self.client.post(
            "/report",
            headers={"X-Resume-Service-Token": self.token},
            json={
                "fileName": "candidate.pdf",
                "careerGuidance": {
                    "jobSuitability": {"score": 80, "status": "Good Match", "explanation": "Evidence matches the main requirements."},
                    "skillMatch": {"inResume": [], "missingFromResume": [], "resumeOnly": []},
                    "resumeImprovements": [],
                    "preparation": {"technicalTopics": [], "interviewQuestions": [], "codingPractice": [], "roadmap": []},
                },
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/pdf")
        self.assertEqual(response.headers["content-disposition"], 'attachment; filename="candidate-analysis.pdf"')
        self.assertTrue(response.content.startswith(b"%PDF-"))


if __name__ == "__main__":
    unittest.main()
