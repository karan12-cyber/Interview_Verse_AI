"""Train the ATS-score regression pipeline on the official train split."""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import FeatureUnion, Pipeline

from src.models.model_utils import (
    MODELS_DIR,
    ROOT,
    file_sha256,
    load_csv,
    normalize_text_key,
    require_columns,
    runtime_versions,
    text_group_ids,
    update_report,
)

SEED = 42
TRAIN_FILE = "train_cleaned.csv"
VALIDATION_FILE = "validation_cleaned.csv"


def build_pipeline() -> Pipeline:
    features = FeatureUnion(
        [
            (
                "word_tfidf",
                TfidfVectorizer(
                    analyzer="word",
                    token_pattern=r"(?u)\b\w+\b",
                    ngram_range=(1, 2),
                    min_df=2,
                    max_features=120_000,
                    sublinear_tf=True,
                ),
            ),
            (
                "char_tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    min_df=2,
                    max_features=250_000,
                    sublinear_tf=True,
                ),
            ),
        ],
        transformer_weights={"word_tfidf": 1.0, "char_tfidf": 0.8},
        n_jobs=1,
    )
    return Pipeline([("features", features), ("regressor", Ridge(alpha=10.0, solver="lsqr"))])


def main() -> dict:
    train = load_csv(TRAIN_FILE)
    validation = load_csv(VALIDATION_FILE)
    require_columns(train, TRAIN_FILE, {"text", "ats_score"})
    require_columns(validation, VALIDATION_FILE, {"text", "ats_score"})

    train_text = train["text"].fillna("").astype(str)
    validation_text = validation["text"].fillna("").astype(str)
    y_train = pd.to_numeric(train["ats_score"], errors="raise").astype(float)
    y_validation = pd.to_numeric(validation["ats_score"], errors="raise").astype(float)
    if y_train.isna().any() or y_validation.isna().any():
        raise ValueError("ATS target contains missing values; training is stopped rather than imputing labels.")

    train_keys = train_text.map(normalize_text_key)
    validation_keys = validation_text.map(normalize_text_key)
    overlap = set(train_keys).intersection(validation_keys)
    if overlap:
        raise ValueError(f"Detected {len(overlap)} exact normalized resumes across train and validation; refusing a leaky evaluation.")

    model = build_pipeline()
    model.fit(train_text, y_train)
    predictions = model.predict(validation_text)
    spearman = spearmanr(y_validation, predictions)
    metrics = {
        "task": "numeric ATS score regression from resume text",
        "dataset": {
            "train_file": TRAIN_FILE,
            "validation_file": VALIDATION_FILE,
            "train_rows": len(train),
            "validation_rows": len(validation),
            "train_columns": list(train.columns),
            "validation_columns": list(validation.columns),
            "train_file_sha256": file_sha256(ROOT / "data" / "processed" / TRAIN_FILE),
            "validation_file_sha256": file_sha256(ROOT / "data" / "processed" / VALIDATION_FILE),
            "train_exact_resume_groups": int(text_group_ids(train_text).nunique()),
            "train_repeated_resume_rows": int(train_text.size - text_group_ids(train_text).nunique()),
            "validation_exact_resume_groups": int(text_group_ids(validation_text).nunique()),
            "train_validation_exact_resume_overlap_groups": 0,
            "target": "ats_score",
            "target_train_min": float(y_train.min()),
            "target_train_max": float(y_train.max()),
            "target_validation_min": float(y_validation.min()),
            "target_validation_max": float(y_validation.max()),
        },
        "metrics": {
            "mae": float(mean_absolute_error(y_validation, predictions)),
            "rmse": float(np.sqrt(mean_squared_error(y_validation, predictions))),
            "r2": float(r2_score(y_validation, predictions)),
            "spearman_correlation": float(spearman.statistic),
            "spearman_p_value": float(spearman.pvalue),
        },
        "target_provenance": "The data provides a numeric ats_score, but its human verification/provenance is not established by the schema.",
        "interpretation_limit": "The ATS train/validation schemas contain resume text but no job description; this estimates the supplied ATS score and is not a resume-job compatibility model.",
    }

    config = {
        "algorithm": "Ridge Regression",
        "features": {
            "word_tfidf": {"analyzer": "word", "ngram_range": [1, 2], "min_df": 2, "max_features": 120000, "sublinear_tf": True, "weight": 1.0},
            "character_tfidf": {"analyzer": "char_wb", "ngram_range": [3, 5], "min_df": 2, "max_features": 250000, "sublinear_tf": True, "weight": 0.8},
        },
        "ridge": {"alpha": 10.0, "solver": "lsqr"},
        "software_versions": runtime_versions(["numpy", "pandas", "scipy", "scikit-learn", "joblib"]),
        "random_seed": SEED,
        "evaluation": "Official cleaned validation split; never fit on validation data.",
        "resume_duplicate_policy": "Retain training records; abort if any exact normalized resume overlaps train and validation.",
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    artifact = MODELS_DIR / "ats_score_ridge.joblib"
    joblib.dump(model, artifact, compress=3)
    config["artifact"] = str(artifact.relative_to(ROOT))
    update_report("model_metrics.json", "models", "model_a_ats_score", metrics)
    update_report("model_training_configs.json", "models", "model_a_ats_score", config)
    print(json.dumps({"metrics": metrics["metrics"], "rows": metrics["dataset"], "artifact": str(artifact)}, indent=2))
    return metrics


if __name__ == "__main__":
    main()
