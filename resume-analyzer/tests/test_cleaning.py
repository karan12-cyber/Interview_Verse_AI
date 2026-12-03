"""Unit tests for conservative text/duplicate/score cleaning behavior."""

import unittest

import pandas as pd

from src.preprocessing.cleaning import (
    normalize_text,
    safe_deduplicate_by_key,
    text_key_series,
    validate_score_columns,
)


class CleaningTests(unittest.TestCase):
    def test_normalization_preserves_technical_terms_and_punctuation(self) -> None:
        source = "  C++\x00 C#\r\n.NET\tAWS  "
        self.assertEqual(normalize_text(source), "C++ C# .NET AWS")

    def test_missing_text_stays_missing(self) -> None:
        self.assertTrue(pd.isna(normalize_text(" \t\n ")))

    def test_duplicate_resume_with_conflicting_scores_is_retained(self) -> None:
        frame = pd.DataFrame(
            {
                "resume": ["Same resume", "Same resume"],
                "score": [70.0, 80.0],
                "label_clean": ["Good Fit", "Good Fit"],
            }
        )
        cleaned, summary = safe_deduplicate_by_key(
            frame,
            text_key_series(frame["resume"]),
            compare_columns=["score", "label_clean"],
            score_columns=["score"],
        )
        self.assertEqual(len(cleaned), 2)
        self.assertEqual(summary["score_conflict_groups_retained"], 1)
        self.assertEqual(summary["rows_removed_as_safe_duplicates"], 0)

    def test_identical_duplicate_rows_are_removed(self) -> None:
        frame = pd.DataFrame(
            {
                "resume": ["Same resume", "Same resume"],
                "score": [70.0, 70.0],
                "label_clean": ["Good Fit", "Good Fit"],
            }
        )
        cleaned, summary = safe_deduplicate_by_key(
            frame,
            text_key_series(frame["resume"]),
            compare_columns=["score", "label_clean"],
            score_columns=["score"],
        )
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(summary["rows_removed_as_safe_duplicates"], 1)

    def test_invalid_scores_become_missing_and_are_counted(self) -> None:
        frame = pd.DataFrame({"match_score": [25, 101, "unknown", None]})
        cleaned, report = validate_score_columns(frame)
        self.assertEqual(report["match_score"]["invalidated_to_missing_total"], 2)
        self.assertEqual(report["match_score"]["missing_before"], 1)
        self.assertEqual(report["match_score"]["valid_count"], 1)
        self.assertTrue(pd.isna(cleaned.loc[1, "match_score"]))
        self.assertTrue(pd.isna(cleaned.loc[2, "match_score"]))


if __name__ == "__main__":
    unittest.main()
