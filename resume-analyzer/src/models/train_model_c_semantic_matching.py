"""Compute Sentence-BERT semantic similarity and explicit skill overlap."""

from __future__ import annotations

import json
import re
import unicodedata
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from scipy.stats import pearsonr, spearmanr
from sentence_transformers import SentenceTransformer

from src.models.model_utils import (
    MODELS_DIR,
    ROOT,
    file_sha256,
    load_csv,
    normalize_text_key,
    parse_string_list,
    require_columns,
    runtime_versions,
    update_report,
)

DATA_FILE = "job_resume_fit_cleaned.csv"
MODEL_ID = "sentence-transformers/all-MiniLM-L6-v2"
MODEL_REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
ENCODE_BATCH_SIZE = 64


def canonical_skill(value: str) -> str:
    value = unicodedata.normalize("NFKC", value)
    return re.sub(r"\s+", " ", value).strip().casefold()


def chunk_document(text: str, tokenizer, token_limit: int) -> list[str]:
    token_ids = tokenizer.encode(str(text), add_special_tokens=False, truncation=False)
    if not token_ids:
        return [""]
    return [
        tokenizer.decode(token_ids[start : start + token_limit], skip_special_tokens=True, clean_up_tokenization_spaces=True)
        for start in range(0, len(token_ids), token_limit)
    ]


def encode_documents(texts: list[str], model: SentenceTransformer) -> np.ndarray:
    """Encode every input token using chunks, then mean-pool normalized chunk vectors."""
    transformer = model._first_module()
    tokenizer = transformer.tokenizer
    max_length = int(model.max_seq_length)
    token_limit = max(1, max_length - tokenizer.num_special_tokens_to_add(pair=False))
    chunks: list[str] = []
    boundaries: list[tuple[int, int]] = []
    for text in texts:
        start = len(chunks)
        chunks.extend(chunk_document(text, tokenizer, token_limit))
        boundaries.append((start, len(chunks)))

    chunk_embeddings = model.encode(
        chunks,
        batch_size=ENCODE_BATCH_SIZE,
        convert_to_numpy=True,
        normalize_embeddings=True,
        show_progress_bar=True,
    )
    document_embeddings = []
    for start, stop in boundaries:
        vector = np.asarray(chunk_embeddings[start:stop], dtype=np.float32).mean(axis=0)
        norm = np.linalg.norm(vector)
        if norm:
            vector = vector / norm
        document_embeddings.append(vector)
    return np.vstack(document_embeddings)


def skill_overlap(job_skills_raw, resume_skills_raw) -> dict:
    required_values = parse_string_list(job_skills_raw)
    resume_values = parse_string_list(resume_skills_raw)
    required = {canonical_skill(item): item for item in required_values}
    resume = {canonical_skill(item): item for item in resume_values}
    matched_keys = sorted(set(required).intersection(resume))
    missing_keys = sorted(set(required).difference(resume))
    union_count = len(set(required).union(resume))
    return {
        "matched_skills": [required[key] for key in matched_keys],
        "unmatched_required_skills": [required[key] for key in missing_keys],
        "matched_skill_count": len(matched_keys),
        "job_required_skill_count": len(required),
        "resume_listed_skill_count": len(resume),
        "skill_precision": len(matched_keys) / len(resume) if resume else 0.0,
        "skill_recall": len(matched_keys) / len(required) if required else 0.0,
        "skill_jaccard": len(matched_keys) / union_count if union_count else 0.0,
    }


def correlation(values: pd.Series, target: pd.Series, method: str) -> dict:
    if method == "pearson":
        stat, p_value = pearsonr(values, target)
    else:
        result = spearmanr(values, target)
        stat, p_value = result.statistic, result.pvalue
    return {"correlation": float(stat), "p_value": float(p_value), "n": int(len(values))}


def main() -> dict:
    frame = load_csv(DATA_FILE)
    require_columns(
        frame,
        DATA_FILE,
        {"ID", "resume_text", "job_text", "job_required_skills", "resume_skill_list", "ai_match_score", "skill_string_match_score", "fuzzy_match_score"},
    )
    resumes = frame["resume_text"].fillna("").astype(str)
    jobs = frame["job_text"].fillna("").astype(str)
    if resumes.str.strip().eq("").any() or jobs.str.strip().eq("").any():
        raise ValueError("Semantic matching requires non-empty resume_text and job_text; no text is imputed.")

    # Deduplicate for embedding efficiency, but preserve every pair row in the result.
    resume_keys = resumes.map(normalize_text_key)
    job_keys = jobs.map(normalize_text_key)
    unique_resume_keys = list(dict.fromkeys(resume_keys))
    unique_job_keys = list(dict.fromkeys(job_keys))
    resume_text_by_key = dict(zip(resume_keys, resumes))
    job_text_by_key = dict(zip(job_keys, jobs))

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    cache_dir = MODELS_DIR / ".huggingface-cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    model = SentenceTransformer(MODEL_ID, revision=MODEL_REVISION, cache_folder=str(cache_dir), device="cpu")
    model.max_seq_length = 256
    resume_vectors = encode_documents([resume_text_by_key[key] for key in unique_resume_keys], model)
    job_vectors = encode_documents([job_text_by_key[key] for key in unique_job_keys], model)
    resume_vector_by_key = dict(zip(unique_resume_keys, resume_vectors))
    job_vector_by_key = dict(zip(unique_job_keys, job_vectors))
    pair_similarities = np.asarray(
        [float(np.dot(resume_vector_by_key[rkey], job_vector_by_key[jkey])) for rkey, jkey in zip(resume_keys, job_keys)],
        dtype=float,
    )

    skill_rows = [skill_overlap(job_skills, resume_skills) for job_skills, resume_skills in zip(frame["job_required_skills"], frame["resume_skill_list"])]
    skill_frame = pd.DataFrame(skill_rows)
    results = pd.DataFrame(
        {
            "ID": frame["ID"],
            "semantic_cosine_similarity": pair_similarities,
        }
    )
    results = pd.concat([results, skill_frame], axis=1)
    result_path = ROOT / "reports" / "semantic_match_results.csv"
    result_path.parent.mkdir(parents=True, exist_ok=True)
    results.to_csv(result_path, index=False, encoding="utf-8")

    score_correlations = {}
    for score_column in ("ai_match_score", "skill_string_match_score", "fuzzy_match_score"):
        target = pd.to_numeric(frame[score_column], errors="raise")
        score_correlations[score_column] = {
            "pearson": correlation(pd.Series(pair_similarities), target, "pearson"),
            "spearman": correlation(pd.Series(pair_similarities), target, "spearman"),
        }

    model_artifact = MODELS_DIR / "semantic_matcher_all_minilm_l6_v2"
    model.save(str(model_artifact))
    model_revision = getattr(model._first_module().auto_model.config, "_commit_hash", None) or MODEL_REVISION
    model_weights_sha256 = file_sha256(model_artifact / "model.safetensors")
    metrics = {
        "task": "pretrained semantic resume/job matching with separate explicit skill overlap",
        "dataset": {
            "file": DATA_FILE,
            "rows": len(frame),
            "columns": list(frame.columns),
            "resume_job_pair_rows": len(frame),
            "unique_resumes_encoded": len(unique_resume_keys),
            "unique_jobs_encoded": len(unique_job_keys),
            "file_sha256": file_sha256(ROOT / "data" / "processed" / DATA_FILE),
        },
        "semantic_similarity": {
            "metric": "cosine similarity of mean-pooled normalized chunk embeddings",
            "mean": float(np.mean(pair_similarities)),
            "std": float(np.std(pair_similarities, ddof=1)),
            "min": float(np.min(pair_similarities)),
            "median": float(np.median(pair_similarities)),
            "max": float(np.max(pair_similarities)),
            "p05": float(np.quantile(pair_similarities, 0.05)),
            "p95": float(np.quantile(pair_similarities, 0.95)),
        },
        "explicit_skill_overlap": {
            "mean_matched_skill_count": float(skill_frame["matched_skill_count"].mean()),
            "median_skill_jaccard": float(skill_frame["skill_jaccard"].median()),
            "mean_skill_jaccard": float(skill_frame["skill_jaccard"].mean()),
        },
        "descriptive_correlations_with_dataset_scores": score_correlations,
        "interpretation": "Cosine similarity is a semantic similarity measure, not a hiring probability, qualification decision, or calibrated compatibility probability. Correlations compare against dataset-provided matching scores of unverified provenance; they are descriptive, not ground-truth validation.",
        "pretrained_model": {"model_id": MODEL_ID, "revision": model_revision, "weights_sha256": model_weights_sha256},
        "artifact": str(model_artifact.relative_to(ROOT)),
        "results_file": str(result_path.relative_to(ROOT)),
    }
    config = {
        "pretrained_model": MODEL_ID,
        "pretrained_model_revision": MODEL_REVISION,
        "model_weights_sha256": model_weights_sha256,
        "max_sequence_length": int(model.max_seq_length),
        "long_text_strategy": "Tokenize full document without truncation; encode consecutive tokenizer-sized chunks and mean-pool normalized chunk embeddings.",
        "device": "cpu",
        "embedding_batch_size": ENCODE_BATCH_SIZE,
        "software_versions": runtime_versions(["numpy", "pandas", "scipy", "sentence-transformers", "torch", "transformers"]),
        "skill_matching": "Exact case-insensitive Unicode-normalized set overlap from job_required_skills and resume_skill_list; metrics include precision, recall, and Jaccard.",
        "comparison_scores": ["ai_match_score", "skill_string_match_score", "fuzzy_match_score"],
        "comparison_caveat": "Source/provenance and human verification are not established; score correlations are descriptive only.",
        "randomness": "Deterministic CPU inference; no model fitting or stochastic split is performed.",
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "artifact": str(model_artifact.relative_to(ROOT)),
    }
    update_report("model_metrics.json", "models", "model_c_semantic_matching", metrics)
    update_report("model_training_configs.json", "models", "model_c_semantic_matching", config)
    print(json.dumps({"semantic_similarity": metrics["semantic_similarity"], "skill_overlap": metrics["explicit_skill_overlap"], "correlations": score_correlations, "artifact": metrics["artifact"], "results_file": metrics["results_file"]}, indent=2))
    return metrics


if __name__ == "__main__":
    main()
