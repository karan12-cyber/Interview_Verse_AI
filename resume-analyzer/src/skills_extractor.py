"""Literal skill phrase detection using the documented dataset-derived lexicon."""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DICTIONARY_PATH = ROOT / "src" / "skills_dictionary.json"


def _normalize_phrase(value: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", value)).strip().casefold()


class SkillExtractor:
    """Detect exact listed skill phrases; this does not infer or verify proficiency."""

    def __init__(self, terms: list[str] | tuple[str, ...] | None = None, metadata: dict[str, Any] | None = None):
        if terms is None:
            dictionary = self.load_dictionary(DEFAULT_DICTIONARY_PATH)
            terms = dictionary["terms"]
            metadata = {key: value for key, value in dictionary.items() if key != "terms"}

        distinct: dict[str, str] = {}
        for term in terms:
            if not isinstance(term, str):
                continue
            clean = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", term)).strip()
            key = _normalize_phrase(clean)
            if key:
                distinct.setdefault(key, clean)

        self.terms = tuple(distinct.values())
        self.metadata = metadata or {"dictionary_id": "injected-test-dictionary", "verification_status": "Test terms only."}
        self._term_by_key = {_normalize_phrase(term): term for term in self.terms}
        alternatives = sorted(self.terms, key=lambda term: (-len(term), _normalize_phrase(term)))
        pattern_text = "|".join(re.escape(term) for term in alternatives)
        self._pattern = re.compile(rf"(?<!\w)(?:{pattern_text})(?!\w)", flags=re.IGNORECASE | re.UNICODE) if pattern_text else None

    @staticmethod
    def load_dictionary(path: str | Path) -> dict[str, Any]:
        dictionary_path = Path(path)
        if not dictionary_path.is_file():
            raise FileNotFoundError(f"Skills dictionary not found: {dictionary_path}")
        dictionary = json.loads(dictionary_path.read_text(encoding="utf-8"))
        if not isinstance(dictionary.get("terms"), list) or not all(isinstance(term, str) for term in dictionary["terms"]):
            raise ValueError(f"Skills dictionary has an invalid terms list: {dictionary_path}")
        return dictionary

    @classmethod
    def from_file(cls, path: str | Path = DEFAULT_DICTIONARY_PATH) -> "SkillExtractor":
        dictionary = cls.load_dictionary(path)
        metadata = {key: value for key, value in dictionary.items() if key != "terms"}
        return cls(dictionary["terms"], metadata=metadata)

    def extract(self, text: str) -> list[dict[str, Any]]:
        """Return distinct phrase matches and their literal source evidence."""
        if not isinstance(text, str) or not text or self._pattern is None:
            return []

        normalized_text = unicodedata.normalize("NFKC", text)
        found: dict[str, dict[str, Any]] = {}
        for match in self._pattern.finditer(normalized_text):
            key = _normalize_phrase(match.group(0))
            if key not in found:
                found[key] = {
                    "skill": self._term_by_key[key],
                    "evidence": match.group(0),
                    "start": match.start(),
                    "end": match.end(),
                }
        return list(found.values())

    def compare(self, resume_text: str, job_description: str) -> dict[str, Any]:
        resume_skills = self.extract(resume_text)
        job_skills = self.extract(job_description)
        resume_by_key = {_normalize_phrase(item["skill"]): item for item in resume_skills}
        job_by_key = {_normalize_phrase(item["skill"]): item for item in job_skills}
        matched_keys = [key for key in job_by_key if key in resume_by_key]
        missing_keys = [key for key in job_by_key if key not in resume_by_key]
        resume_only_keys = [key for key in resume_by_key if key not in job_by_key]

        return {
            "resume_detected": [resume_by_key[key] for key in resume_by_key],
            "job_description_detected": [job_by_key[key] for key in job_by_key],
            "matched": [
                {
                    "skill": self._term_by_key[key],
                    "resume_evidence": resume_by_key[key]["evidence"],
                    "job_description_evidence": job_by_key[key]["evidence"],
                }
                for key in matched_keys
            ],
            "missing_from_resume": [
                {"skill": self._term_by_key[key], "job_description_evidence": job_by_key[key]["evidence"]}
                for key in missing_keys
            ],
            "resume_only": [resume_by_key[key] for key in resume_only_keys],
            "dictionary": {
                "id": self.metadata.get("dictionary_id", "custom"),
                "term_count": len(self.terms),
                "verification_status": self.metadata.get("verification_status", "Not provided"),
                "method": self.metadata.get("construction", {}).get("matching", "Literal phrase matching."),
            },
        }
