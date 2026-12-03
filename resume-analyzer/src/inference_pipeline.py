"""Reusable inference pipeline for ATS proxy, resume category, and pair similarity."""

from __future__ import annotations

import re
import unicodedata
from pathlib import Path
from typing import Any

import numpy as np

from src.models.model_utils import MODELS_DIR
from src.job_guidance import generate_career_guidance
from src.skills_extractor import SkillExtractor

MAX_INPUT_CHARACTERS = 100_000

_QUALITY_SECTIONS = (
    ("contact", "Contact information", 20, re.compile(r"(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?\d[\d\s().-]{7,}\d))", re.IGNORECASE)),
    ("summary", "Career objective / professional summary", 10, re.compile(r"(?im)^\s*(?:professional\s+summary|summary|career\s+objective|objective|profile)\s*:?\s*$")),
    ("education", "Education", 15, re.compile(r"(?im)^\s*(?:education|academic\s+background|educational\s+qualification)s?\s*:?\s*$")),
    ("skills", "Technical skills", 15, re.compile(r"(?im)^\s*(?:technical\s+skills|skills|technologies|core\s+competencies)\s*:?\s*$")),
    ("projects", "Projects", 15, re.compile(r"(?im)^\s*(?:selected\s+|academic\s+)?projects?(?:\s+(?:and|&)\s+research)?\s*:?\s*$")),
    ("experience", "Internship / work experience", 15, re.compile(r"(?im)^\s*(?:work\s+experience|professional\s+experience|employment|internships?|experience)\s*:?\s*$")),
    ("certifications", "Certifications", 5, re.compile(r"(?im)^\s*(?:certifications?|licenses?)\s*:?\s*$")),
    ("achievements", "Achievements", 5, re.compile(r"(?im)^\s*(?:achievements?|awards?|honors?|accomplishments?)\s*:?\s*$")),
)

_SECTION_ALIASES = {
    "contact": ("contact", "contact information", "personal details"),
    "summary": ("professional summary", "summary", "career objective", "objective", "profile"),
    "education": ("education", "academic background", "educational qualifications"),
    "skills": ("technical skills", "skills", "technologies", "core competencies"),
    "projects": ("projects", "selected projects", "academic projects", "project experience"),
    "experience": ("work experience", "professional experience", "employment", "internship", "internships", "experience"),
    "certifications": ("certifications", "certification", "licenses", "license"),
    "achievements": ("achievements", "achievement", "awards", "award", "honors", "accomplishments"),
}


def _section_key(line: str) -> str | None:
    heading = re.sub(r"^[\s#>*\-\u2022]+|[\s:|\-\u2013\u2014]+$", "", line).strip().casefold()
    if not heading or len(heading) > 60:
        return None
    for key, aliases in _SECTION_ALIASES.items():
        if heading in aliases:
            return key
        if any(heading.startswith(alias + ":") for alias in aliases):
            return key
    return None


def _practical_section_text(resume: str) -> str:
    lines = resume.splitlines()
    sections: list[tuple[str, list[str]]] = []
    current_key: str | None = None
    current_lines: list[str] = []
    for line in lines:
        key = _section_key(line)
        if key is not None:
            if current_key in {"projects", "experience"}:
                sections.append((current_key, current_lines))
            current_key = key
            current_lines = []
        elif current_key is not None:
            current_lines.append(line)
    if current_key in {"projects", "experience"}:
        sections.append((current_key, current_lines))
    return "\n".join(line for _, content in sections for line in content)


def _resume_quality(resume: str) -> dict[str, Any]:
    checks = [
        {"key": key, "label": label, "found": bool(pattern.search(resume)), "weight": weight}
        for key, label, weight, pattern in _QUALITY_SECTIONS
    ]
    score = round(sum(item["weight"] for item in checks if item["found"]))
    return {
        "value": score,
        "method": "Weighted presence checks for contact details and common resume sections; text extraction only.",
        "checks": checks,
    }


class PredictionInputError(ValueError):
    """Raised when resume or job-description input is invalid."""


def _normalize_input(value: Any, field_name: str, max_characters: int = MAX_INPUT_CHARACTERS) -> str:
    if not isinstance(value, str):
        raise PredictionInputError(f"{field_name} must be a string.")
    if len(value) > max_characters:
        raise PredictionInputError(f"{field_name} exceeds the {max_characters:,}-character limit.")

    normalized = unicodedata.normalize("NFKC", value)
    normalized = "".join(
        character
        if character in "\n\t\r" or unicodedata.category(character) not in {"Cc", "Cf"}
        else " "
        for character in normalized
    )
    normalized = re.sub(r"[ \t]+", " ", normalized)
    normalized = re.sub(r" *\n *", "\n", normalized)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized).strip()
    if not normalized:
        raise PredictionInputError(f"{field_name} cannot be empty or whitespace only.")
    if not any(character.isalnum() for character in normalized):
        raise PredictionInputError(f"{field_name} must contain at least one letter or number.")
    return normalized


class InferencePipeline:
    """Loadable inference service; missing artifacts produce partial results, not crashes."""

    def __init__(
        self,
        ats_model=None,
        semantic_model=None,
        category_model=None,
        skill_extractor: SkillExtractor | None = None,
        *,
        semantic_enabled: bool = True,
        load_warnings: list[str] | None = None,
    ):
        self.ats_model = ats_model
        self.semantic_model = semantic_model
        self.category_model = category_model
        self.semantic_enabled = semantic_enabled
        self.load_warnings = list(load_warnings or [])
        if skill_extractor is not None:
            self.skill_extractor = skill_extractor
        else:
            try:
                self.skill_extractor = SkillExtractor.from_file()
            except (OSError, ValueError, TypeError):
                self.skill_extractor = SkillExtractor(terms=[])
                self.load_warnings.append("The documented skills dictionary is unavailable; skill extraction returned no matches.")

    @classmethod
    def from_artifacts(
        cls,
        *,
        models_dir: str | Path = MODELS_DIR,
        semantic_enabled: bool = True,
        category_enabled: bool = True,
    ) -> "InferencePipeline":
        """Load the saved pipelines and local Sentence-BERT snapshot without network access."""
        model_dir = Path(models_dir)
        warnings: list[str] = []
        ats_model = None
        category_model = None
        semantic_model = None

        try:
            import joblib

            ats_path = model_dir / "ats_score_ridge.joblib"
            if ats_path.is_file():
                ats_model = joblib.load(ats_path)
            else:
                warnings.append("ATS score model artifact is missing; ATS score proxy is unavailable.")
        except Exception:
            warnings.append("ATS score model artifact could not be loaded; ATS score proxy is unavailable.")

        if category_enabled:
            try:
                import joblib

                category_path = model_dir / "resume_category_linear_svm.joblib"
                if category_path.is_file():
                    category_model = joblib.load(category_path)
                else:
                    warnings.append("Resume-category model artifact is missing; category prediction is unavailable.")
            except Exception:
                warnings.append("Resume-category model artifact could not be loaded; category prediction is unavailable.")

        if semantic_enabled:
            try:
                from sentence_transformers import SentenceTransformer

                semantic_path = model_dir / "semantic_matcher_all_minilm_l6_v2"
                if semantic_path.is_dir():
                    semantic_model = SentenceTransformer(str(semantic_path), device="cpu")
                    semantic_model.max_seq_length = 256
                else:
                    warnings.append("Local Sentence-BERT artifact is missing; semantic similarity is unavailable.")
            except Exception:
                warnings.append("Local Sentence-BERT artifact or dependency could not be loaded; semantic similarity is unavailable.")

        return cls(
            ats_model=ats_model,
            semantic_model=semantic_model,
            category_model=category_model,
            semantic_enabled=semantic_enabled,
            load_warnings=warnings,
        )

    @staticmethod
    def _encode_semantic_text(model, text: str) -> np.ndarray:
        """Use the trained matching pipeline's chunk strategy for long text."""
        chunks = [text]
        if hasattr(model, "_first_module") and hasattr(model, "max_seq_length"):
            transformer = model._first_module()
            tokenizer = transformer.tokenizer
            token_limit = max(1, int(model.max_seq_length) - tokenizer.num_special_tokens_to_add(pair=False))
            tokens = tokenizer.encode(text, add_special_tokens=False, truncation=False)
            if tokens:
                chunks = [
                    tokenizer.decode(tokens[start : start + token_limit], skip_special_tokens=True, clean_up_tokenization_spaces=True)
                    for start in range(0, len(tokens), token_limit)
                ]

        vectors = model.encode(
            chunks,
            batch_size=64,
            convert_to_numpy=True,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        vector = np.asarray(vectors, dtype=np.float32).mean(axis=0)
        norm = float(np.linalg.norm(vector))
        if not np.isfinite(norm) or norm == 0:
            raise ValueError("Semantic encoder returned an invalid embedding.")
        return vector / norm

    def predict(self, resume_text: str, job_description: str) -> dict[str, Any]:
        """Generate evidence-grounded JSON fields for one resume/job pair."""
        resume = _normalize_input(resume_text, "resume_text")
        job = _normalize_input(job_description, "job_description")
        warnings = list(self.load_warnings)

        ats_value = None
        if self.ats_model is not None:
            try:
                prediction = np.asarray(self.ats_model.predict([resume]), dtype=float).reshape(-1)
                if prediction.size == 0 or not np.isfinite(prediction[0]):
                    raise ValueError("ATS model output is empty or non-finite.")
                ats_value = float(prediction[0])
            except Exception:
                warnings.append("ATS score model prediction failed; ATS score proxy is unavailable for this input.")

        category = None
        if self.category_model is not None:
            try:
                prediction = self.category_model.predict([resume])
                if len(prediction):
                    category = str(prediction[0])
            except Exception:
                warnings.append("Resume-category model prediction failed; category prediction is unavailable for this input.")

        semantic_value = None
        if self.semantic_enabled and self.semantic_model is not None:
            try:
                resume_vector = self._encode_semantic_text(self.semantic_model, resume)
                job_vector = self._encode_semantic_text(self.semantic_model, job)
                semantic_value = float(np.clip(np.dot(resume_vector, job_vector), -1.0, 1.0))
            except Exception:
                warnings.append("Semantic encoding failed; semantic similarity is unavailable for this input.")
        elif self.semantic_enabled:
            if not any("Sentence-BERT" in warning or "semantic similarity is unavailable" in warning for warning in warnings):
                warnings.append("Sentence-BERT is not configured; semantic similarity is unavailable.")

        skills = self.skill_extractor.compare(resume, job)
        career_guidance = generate_career_guidance(resume, job, self.skill_extractor)
        resume_quality = _resume_quality(resume)
        required_skill_count = len(skills["job_description_detected"])
        matched_skill_count = len(skills["matched"])
        practical_text = _practical_section_text(resume)
        practical_evidence_count = sum(
            1
            for item in skills["job_description_detected"]
            if re.search(rf"(?<!\w){re.escape(item['skill'])}(?!\w)", practical_text, flags=re.IGNORECASE | re.UNICODE)
        )
        job_match_score = round(100 * matched_skill_count / required_skill_count) if required_skill_count else None
        skill_readiness_score = round(100 * practical_evidence_count / required_skill_count) if required_skill_count else None
        strengths = [
            {
                "type": "shared_explicit_skill_phrase",
                "skill": item["skill"],
                "statement": f"The phrase '{item['skill']}' appears in both supplied texts.",
                "resume_evidence": item["resume_evidence"],
                "job_description_evidence": item["job_description_evidence"],
            }
            for item in skills["matched"]
        ]
        suggestions = [
            {
                "type": "job_skill_phrase_not_detected_in_resume",
                "skill": item["skill"],
                "job_description_evidence": item["job_description_evidence"],
                "suggestion": f"The phrase '{item['skill']}' appears in the job description but was not detected in the resume. If accurate, add a truthful example; otherwise, do not claim it.",
            }
            for item in skills["missing_from_resume"]
        ]

        availability = {
            "ats_score_proxy": self.ats_model is not None and ats_value is not None,
            "resume_category": self.category_model is not None and category is not None,
            "semantic_similarity": self.semantic_enabled and self.semantic_model is not None and semantic_value is not None,
            "skill_dictionary": bool(self.skill_extractor.terms),
        }
        status = "ok" if ats_value is not None and (not self.semantic_enabled or semantic_value is not None) else "partial"
        return {
            "status": status,
            "scores": {
                "resume_quality": resume_quality,
                "job_match": {
                    "value": job_match_score,
                    "method": "Matched explicit skill phrases divided by skill phrases detected in the job description; literal dictionary matching.",
                    "matched_skill_count": matched_skill_count,
                    "required_skill_count": required_skill_count,
                },
                "skill_readiness": {
                    "value": skill_readiness_score,
                    "method": "Job-description skill phrases also mentioned under Projects or Experience, divided by detected job-description skill phrases; text evidence only.",
                    "practical_evidence_count": practical_evidence_count,
                    "required_skill_count": required_skill_count,
                },
                "compatibility_score": None,
                "compatibility_score_reason": "No supervised pairwise compatibility model is available. The Ridge model was trained on resume text alone; semantic cosine is not calibrated as compatibility or hiring probability.",
                "ats_score_proxy": {
                    "value": ats_value,
                    "scale": "Source dataset ats_score scale; see the training report for its observed range.",
                    "input_basis": "Resume text only.",
                    "interpretation": "A proxy prediction of the dataset-provided ATS score, not a resume-job compatibility score or probability of hiring.",
                },
                "semantic_similarity": {
                    "value": semantic_value,
                    "measure": "Cosine similarity between normalized Sentence-BERT embeddings; long inputs are chunked and mean-pooled.",
                    "interpretation": "Uncalibrated semantic similarity, not a hiring probability or decision threshold.",
                },
            },
            "resume_category": {
                "value": category,
                "model": "TF-IDF + Linear SVM",
                "interpretation": "A source-dataset resume category prediction; not a qualification or job-fit judgment.",
            },
            "skills": skills,
            "career_guidance": career_guidance,
            "evidence": {"strengths": strengths, "improvement_suggestions": suggestions},
            "model_availability": availability,
            "warnings": list(dict.fromkeys(warnings)),
            "input_summary": {
                "resume_characters": len(resume),
                "job_description_characters": len(job),
            },
        }
