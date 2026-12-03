"""Tests for evidence-grounded resume and job description guidance."""

from __future__ import annotations

import unittest

from src.job_guidance import generate_career_guidance
from src.skills_extractor import SkillExtractor


class JobGuidanceTests(unittest.TestCase):
    def setUp(self):
        self.extractor = SkillExtractor.from_file()

    def test_aliases_match_canonical_skills_and_generic_words_are_ignored(self):
        resume = "Skills: JS, React.js, Node, Postgres. Support, focused, project and development."
        job = "Required skills: JavaScript, React, Node.js, PostgreSQL."

        result = self.extractor.compare(resume, job)

        self.assertEqual(
            {item["skill"] for item in result["matched"]},
            {"JavaScript", "React", "Node.js", "PostgreSQL"},
        )
        self.assertEqual(
            {item["skill"] for item in self.extractor.extract("support focused technology project development")},
            set(),
        )

    def test_weighted_job_suitability_uses_required_preferred_and_non_skill_evidence(self):
        resume = """Jordan Lee
jordan@example.test
Skills
Node, Postgres
Projects
Built REST APIs for customer application using Node and Postgres.
Experience
1 year developing backend services.
Education
Bachelor's degree in Computer Science.
"""
        job = """Backend Developer
Requirements
- Required: Node.js
- Required: PostgreSQL
- Preferred: Docker
Responsibilities
- Build and maintain REST APIs for customer applications.
Experience
- 2+ years experience developing backend services.
Education
- Bachelor's degree in Computer Science.
"""

        guidance = generate_career_guidance(resume, job, self.extractor)

        self.assertEqual(guidance["job_suitability"]["score"], 81)
        self.assertEqual(guidance["job_suitability"]["status"], "Good Match")
        self.assertIn("Weighted evidence coverage", guidance["job_suitability"]["method"])
        self.assertIn("Node.js", {item["skill"] for item in guidance["skill_match"]["in_resume"]})
        self.assertIn("Docker", {item["skill"] for item in guidance["skill_match"]["missing_from_resume"]})
        self.assertTrue(any(item["topic"] == "Node.js" and item["status"] == "Demonstrated in Projects or Experience" for item in guidance["preparation"]["technical_topics"]))
        self.assertFalse(any("Node.js is mentioned" in item["weakness"] for item in guidance["resume_improvements"]))
        missing_kinds = {item["kind"] for item in guidance["job_suitability"]["missing_requirements"]}
        self.assertIn("experience", missing_kinds)

    def test_no_assessable_job_requirements_does_not_fabricate_a_score(self):
        guidance = generate_career_guidance(
            "Resume\nSkills\nPython",
            "EY exists to build a better working world and help clients grow.",
            self.extractor,
        )

        self.assertIsNone(guidance["job_suitability"]["score"])
        self.assertEqual(guidance["job_suitability"]["status"], "Not enough evidence")
        self.assertEqual(guidance["job_suitability"]["assessable_requirement_count"], 0)

    def test_improvements_and_preparation_use_job_and_resume_evidence_without_inventing_claims(self):
        resume = """Skills
JavaScript
Projects
Created a student portal with React and JavaScript for course registration.
Education
Bachelor's degree in Information Technology.
"""
        job = """Frontend Developer
Required Skills
- JavaScript
- React
- TypeScript
Preferred Skills
- AWS
Responsibilities
- Build accessible web interfaces and collaborate with product teams.
"""

        guidance = generate_career_guidance(resume, job, self.extractor)

        improvements = guidance["resume_improvements"]
        self.assertTrue(improvements)
        self.assertTrue(any("TypeScript" in item["weakness"] for item in improvements))
        self.assertTrue(all("[" in item["example"] and "]" in item["example"] for item in improvements))
        self.assertTrue(guidance["preparation"]["technical_topics"])
        self.assertTrue(any(item["type"] == "Technical" for item in guidance["preparation"]["interview_questions"]))
        self.assertTrue(any(item["type"] == "Project" for item in guidance["preparation"]["interview_questions"]))
        self.assertTrue(any("HR" in item["type"] for item in guidance["preparation"]["interview_questions"]))
        self.assertEqual(len(guidance["preparation"]["roadmap"]), 7)
        self.assertTrue(all(item["tasks"] for item in guidance["preparation"]["roadmap"]))

    def test_empty_or_oversized_job_description_is_rejected(self):
        with self.assertRaises(ValueError):
            generate_career_guidance("Python", "  ", self.extractor)
        with self.assertRaises(ValueError):
            generate_career_guidance("Python", "x" * 100_001, self.extractor)


if __name__ == "__main__":
    unittest.main()
