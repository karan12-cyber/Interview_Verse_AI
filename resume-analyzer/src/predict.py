"""Public prediction entry point and synthetic CLI example."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from src.inference_pipeline import InferencePipeline

ROOT = Path(__file__).resolve().parents[1]
_DEFAULT_PIPELINES: dict[bool, InferencePipeline] = {}


def get_pipeline(*, semantic_enabled: bool = True) -> InferencePipeline:
    """Lazily load artifacts once per process."""
    if semantic_enabled not in _DEFAULT_PIPELINES:
        _DEFAULT_PIPELINES[semantic_enabled] = InferencePipeline.from_artifacts(semantic_enabled=semantic_enabled)
    return _DEFAULT_PIPELINES[semantic_enabled]


def predict_resume(
    resume_text: str,
    job_description: str,
    *,
    pipeline: InferencePipeline | None = None,
    semantic_enabled: bool = True,
) -> dict[str, Any]:
    """Predict using local trained artifacts; pass a pipeline for API reuse/testing."""
    active_pipeline = pipeline or get_pipeline(semantic_enabled=semantic_enabled)
    return active_pipeline.predict(resume_text, job_description)


def sample_test_example() -> dict[str, Any]:
    """Run a clearly synthetic example using phrases present in the shipped lexicon."""
    resume_text = "TEST EXAMPLE ONLY. Skills mentioned: communication, project management, SQL."
    job_description = "TEST EXAMPLE ONLY. Required skills: communication, SQL, Excel, problem solving."
    result = predict_resume(resume_text, job_description)
    result["example"] = {
        "is_test_example": True,
        "notice": "Synthetic test text only; not a real candidate or job posting.",
        "resume_text": resume_text,
        "job_description": job_description,
    }
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Resume Analyzer inference with local model artifacts.")
    parser.add_argument("--sample", action="store_true", help="Run a clearly marked synthetic test example and save its JSON output.")
    parser.add_argument("--resume-file", type=Path, help="UTF-8 text file containing the resume.")
    parser.add_argument("--job-description-file", type=Path, help="UTF-8 text file containing the job description.")
    args = parser.parse_args()

    if args.sample:
        if args.resume_file or args.job_description_file:
            parser.error("--sample cannot be combined with input files.")
        result = sample_test_example()
        output_path = ROOT / "reports" / "sample_prediction_test_example.json"
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
        print(f"Synthetic test example output saved to {output_path}")
        print(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False))
        return

    if not args.resume_file or not args.job_description_file:
        parser.error("Provide both --resume-file and --job-description-file, or use --sample.")
    try:
        resume_text = args.resume_file.read_text(encoding="utf-8")
        job_description = args.job_description_file.read_text(encoding="utf-8")
    except OSError as exc:
        parser.error(f"Could not read input file: {exc}")
    result = predict_resume(resume_text, job_description)
    print(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    main()
