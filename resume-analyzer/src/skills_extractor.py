"""Evidence-based matching against a small, categorized skill dictionary."""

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
    """Detect listed phrases and aliases; phrase presence is not proof of proficiency."""

    def __init__(
        self,
        terms: list[str] | tuple[str, ...] | None = None,
        metadata: dict[str, Any] | None = None,
        categories: list[dict[str, Any]] | None = None,
    ):
        definitions: list[tuple[str, str, list[str]]] = []
        if categories is not None:
            for category in categories:
                if not isinstance(category, dict) or not isinstance(category.get("skills"), list):
                    continue
                category_name = str(category.get("name") or "Other")
                for item in category["skills"]:
                    if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                        continue
                    aliases = item.get("aliases", [])
                    if not isinstance(aliases, list):
                        aliases = []
                    definitions.append((item["name"], category_name, [a for a in aliases if isinstance(a, str)]))
        else:
            definitions = [(term, "Other", []) for term in (terms or []) if isinstance(term, str)]

        self._canonical_by_key: dict[str, dict[str, str]] = {}
        self._alias_by_key: dict[str, dict[str, str]] = {}
        self._phrase_by_key: dict[str, str] = {}
        for canonical, category, aliases in definitions:
            clean_canonical = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", canonical)).strip()
            canonical_key = _normalize_phrase(clean_canonical)
            if not canonical_key:
                continue
            canonical_record = {"skill": clean_canonical, "category": category}
            self._canonical_by_key.setdefault(canonical_key, canonical_record)
            for phrase in [clean_canonical, *aliases]:
                clean_phrase = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", phrase)).strip()
                phrase_key = _normalize_phrase(clean_phrase)
                if phrase_key:
                    self._alias_by_key.setdefault(phrase_key, canonical_record)
                    self._phrase_by_key.setdefault(phrase_key, clean_phrase)

        self.terms = tuple(record["skill"] for record in self._canonical_by_key.values())
        self.metadata = metadata or {
            "dictionary_id": "injected-test-dictionary",
            "verification_status": "Injected test terms; phrase presence is not verified proficiency.",
        }
        alternatives = sorted(self._phrase_by_key.values(), key=lambda phrase: (-len(phrase), _normalize_phrase(phrase)))
        pattern_text = "|".join(re.escape(phrase) for phrase in alternatives)
        self._pattern = re.compile(rf"(?<!\w)(?:{pattern_text})(?!\w)", flags=re.IGNORECASE | re.UNICODE) if pattern_text else None

    @staticmethod
    def load_dictionary(path: str | Path) -> dict[str, Any]:
        dictionary_path = Path(path)
        if not dictionary_path.is_file():
            raise FileNotFoundError(f"Skills dictionary not found: {dictionary_path}")
        dictionary = json.loads(dictionary_path.read_text(encoding="utf-8"))
        categories = dictionary.get("categories")
        if not isinstance(categories, list) or not categories:
            raise ValueError(f"Skills dictionary has no categorized skills: {dictionary_path}")
        for category in categories:
            if not isinstance(category, dict) or not isinstance(category.get("name"), str):
                raise ValueError(f"Skills dictionary has an invalid category: {dictionary_path}")
            if not isinstance(category.get("skills"), list):
                raise ValueError(f"Skills dictionary has an invalid skills list: {dictionary_path}")
        return dictionary

    @classmethod
    def from_file(cls, path: str | Path = DEFAULT_DICTIONARY_PATH) -> "SkillExtractor":
        dictionary = cls.load_dictionary(path)
        metadata = {key: value for key, value in dictionary.items() if key != "categories"}
        return cls(metadata=metadata, categories=dictionary["categories"])

    def extract(self, text: str) -> list[dict[str, Any]]:
        """Return canonical skills, category, exact alias, and text offsets."""
        if not isinstance(text, str) or not text or self._pattern is None:
            return []

        normalized_text = unicodedata.normalize("NFKC", text)
        found: dict[str, dict[str, Any]] = {}
        for match in self._pattern.finditer(normalized_text):
            alias_key = _normalize_phrase(match.group(0))
            definition = self._alias_by_key.get(alias_key)
            if not definition:
                continue
            canonical_key = _normalize_phrase(definition["skill"])
            if canonical_key not in found:
                found[canonical_key] = {
                    "skill": definition["skill"],
                    "category": definition["category"],
                    "matched_alias": self._phrase_by_key.get(alias_key, match.group(0)),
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
            "resume_detected": resume_skills,
            "job_description_detected": job_skills,
            "matched": [
                {
                    "skill": job_by_key[key]["skill"],
                    "category": job_by_key[key]["category"],
                    "resume_evidence": resume_by_key[key]["evidence"],
                    "job_description_evidence": job_by_key[key]["evidence"],
                }
                for key in matched_keys
            ],
            "missing_from_resume": [
                {
                    "skill": job_by_key[key]["skill"],
                    "category": job_by_key[key]["category"],
                    "job_description_evidence": job_by_key[key]["evidence"],
                }
                for key in missing_keys
            ],
            "resume_only": [resume_by_key[key] for key in resume_only_keys],
            "dictionary": {
                "id": self.metadata.get("dictionary_id", "custom"),
                "term_count": len(self.terms),
                "category_count": len({record["category"] for record in self._canonical_by_key.values()}),
                "verification_status": self.metadata.get("verification_status", "Curated phrase list; proficiency is not verified."),
                "method": self.metadata.get("matching_method", "Canonical phrase and alias matching with word boundaries."),
            },
        }
