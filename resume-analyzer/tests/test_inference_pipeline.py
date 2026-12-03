"""Unit tests for validation, evidence extraction, and graceful model fallback."""

from __future__ import annotations

import json
import tempfile
import unittest

import numpy as np

from src.inference_pipeline import InferencePipeline, PredictionInputError
from src.skills_extractor import SkillExtractor


class FakeRegression:
    def predict(self, texts):
        return np.full(len(texts), 42.5)


class FakeCategory:
    def predict(self, texts):
        return np.asarray(["Test Category"] * len(texts), dtype=object)


class FakeSemanticEncoder:
    def encode(self, texts, **kwargs):
        return np.asarray([[1.0, 0.0] for _ in texts], dtype=np.float32)


class InferencePipelineTests(unittest.TestCase):
    def setUp(self):
        self.extractor = SkillExtractor(terms=["SQL", "communication", "Excel", "project management"])
        self.pipeline = InferencePipeline(
            ats_model=FakeRegression(),
            semantic_model=FakeSemanticEncoder(),
            category_model=FakeCategory(),
            skill_extractor=self.extractor,
            semantic_enabled=True,
        )

    def test_valid_input_returns_structured_json_and_evidence(self):
        result = self.pipeline.predict(
            "Resume skills include SQL, communication and project management.",
            "Job description requires communication, SQL and Excel.",
        )

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["scores"]["ats_score_proxy"]["value"], 42.5)
        self.assertAlmostEqual(result["scores"]["semantic_similarity"]["value"], 1.0)
        self.assertIsNone(result["scores"]["compatibility_score"])
        self.assertEqual(result["resume_category"]["value"], "Test Category")
        self.assertEqual({item["skill"] for item in result["skills"]["matched"]}, {"SQL", "communication"})
        self.assertEqual([item["skill"] for item in result["skills"]["missing_from_resume"]], ["Excel"])
        self.assertEqual(len(result["evidence"]["strengths"]), 2)
        self.assertEqual(len(result["evidence"]["improvement_suggestions"]), 1)
        json.dumps(result, ensure_ascii=False, allow_nan=False)

    def test_three_scores_measure_separate_resume_and_role_signals(self):
        resume = """Alex Rivera
alex@example.com
Professional Summary
Computer science graduate seeking a software role.
Education
BSc Computer Science
Technical Skills
SQL, communication
Projects
Built a reporting dashboard with SQL.
Experience
Campus support assistant.
Certifications
Database fundamentals
Achievements
Department award
"""
        result = self.pipeline.predict(
            resume,
            "Required: SQL, communication, Excel, and project management.",
        )

        self.assertEqual(result["scores"]["resume_quality"]["value"], 100)
        self.assertEqual(result["scores"]["job_match"]["value"], 50)
        self.assertEqual(result["scores"]["skill_readiness"]["value"], 25)
        self.assertEqual(result["scores"]["job_match"]["matched_skill_count"], 2)
        self.assertEqual(result["scores"]["skill_readiness"]["practical_evidence_count"], 1)
        self.assertEqual(result["scores"]["resume_quality"]["checks"][-1]["key"], "achievements")
        self.assertIsNone(result["scores"]["compatibility_score"])
        self.assertEqual(result["scores"]["ats_score_proxy"]["value"], 42.5)

    def test_job_scores_are_unavailable_when_no_supported_job_skills_are_detected(self):
        result = self.pipeline.predict("Resume mentions SQL.", "Role requires Kubernetes.")

        self.assertIsNone(result["scores"]["job_match"]["value"])
        self.assertIsNone(result["scores"]["skill_readiness"]["value"])
        self.assertEqual(result["scores"]["job_match"]["required_skill_count"], 0)

    def test_empty_resume_is_rejected(self):
        with self.assertRaises(PredictionInputError):
            self.pipeline.predict("  \n\t", "Job requires SQL.")

    def test_empty_job_description_is_rejected(self):
        with self.assertRaises(PredictionInputError):
            self.pipeline.predict("Resume mentions SQL.", "")

    def test_non_string_input_is_rejected(self):
        with self.assertRaises(PredictionInputError):
            self.pipeline.predict(None, "Job requires SQL.")

    def test_text_without_letters_or_numbers_is_rejected(self):
        with self.assertRaises(PredictionInputError):
            self.pipeline.predict("*** ...", "Job requires SQL.")

    def test_oversized_input_is_rejected(self):
        with self.assertRaises(PredictionInputError):
            self.pipeline.predict("x" * 100_001, "Job requires SQL.")

    def test_missing_model_files_return_partial_structured_result(self):
        with tempfile.TemporaryDirectory() as temporary_dir:
            pipeline = InferencePipeline.from_artifacts(
                models_dir=temporary_dir,
                semantic_enabled=False,
                category_enabled=True,
            )
        result = pipeline.predict("Resume mentions communication.", "Job requires Excel.")
        self.assertEqual(result["status"], "partial")
        self.assertIsNone(result["scores"]["ats_score_proxy"]["value"])
        self.assertIsNone(result["resume_category"]["value"])
        self.assertTrue(result["warnings"])

    def test_skill_phrase_boundaries_do_not_match_substrings(self):
        extractor = SkillExtractor(terms=["SQL", "C++", "project management"])
        result = extractor.extract("SQLAlchemy is not SQL; C++ and project management are mentioned.")
        self.assertEqual([item["skill"] for item in result], ["SQL", "C++", "project management"])


if __name__ == "__main__":
    unittest.main()
