"""Compare resume-category classifiers using duplicate-aware stratified folds."""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd

from src.models.model_utils import MODELS_DIR, REPORTS_DIR, ROOT, file_sha256, load_csv, require_columns, runtime_versions, text_group_ids, update_report

os.environ.setdefault("MPLCONFIGDIR", str(ROOT / ".matplotlib"))

import matplotlib
matplotlib.use("Agg")
import seaborn as sns
from matplotlib import pyplot as plt
from sklearn.base import clone
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC

SEED = 42
DATA_FILE = "UpdatedResumeDataSet_cleaned.csv"


def make_pipeline(classifier) -> Pipeline:
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    analyzer="word",
                    token_pattern=r"(?u)\b\w+\b",
                    ngram_range=(1, 2),
                    min_df=1,
                    max_features=300_000,
                    sublinear_tf=True,
                ),
            ),
            ("classifier", classifier),
        ]
    )


def classifiers() -> dict:
    return {
        "logistic_regression": LogisticRegression(C=4.0, class_weight="balanced", max_iter=3000, random_state=SEED),
        "linear_svm": LinearSVC(C=1.0, class_weight="balanced", random_state=SEED),
        "multinomial_naive_bayes": MultinomialNB(alpha=0.2),
    }


def main() -> dict:
    frame = load_csv(DATA_FILE)
    require_columns(frame, DATA_FILE, {"Resume", "Category"})
    texts = frame["Resume"].fillna("").astype(str)
    labels = frame["Category"].astype(str)
    if texts.str.strip().eq("").any() or labels.str.strip().eq("").any():
        raise ValueError("Resume/category model has empty text or labels; missing labels will not be invented.")

    groups = text_group_ids(texts)
    group_label_counts = pd.DataFrame({"group": groups, "label": labels}).groupby("group")["label"].nunique()
    if (group_label_counts > 1).any():
        raise ValueError("An identical normalized resume has conflicting Category labels; resolve this before modeling.")
    class_counts = labels.value_counts()
    n_splits = min(3, int(class_counts.min()))
    if n_splits < 2:
        raise ValueError("At least two examples per category are required for stratified cross-validation.")

    splitter = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=SEED)
    splits = list(splitter.split(texts, labels, groups=groups))
    class_names = sorted(labels.unique())
    result = {}

    # Keep Matplotlib's cache local to the workspace on Windows.
    (ROOT / ".matplotlib").mkdir(exist_ok=True)
    matplotlib.use("Agg")
    figures_dir = REPORTS_DIR / "figures"
    figures_dir.mkdir(parents=True, exist_ok=True)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    for name, classifier in classifiers().items():
        base = make_pipeline(classifier)
        oof_predictions = np.empty(len(frame), dtype=object)
        fold_details = []
        for fold_number, (train_idx, test_idx) in enumerate(splits, start=1):
            train_groups = set(groups.iloc[train_idx])
            test_groups = set(groups.iloc[test_idx])
            if train_groups.intersection(test_groups):
                raise RuntimeError(f"Duplicate resume group leaked across fold {fold_number}.")
            fold_model = clone(base)
            fold_model.fit(texts.iloc[train_idx], labels.iloc[train_idx])
            oof_predictions[test_idx] = fold_model.predict(texts.iloc[test_idx])
            fold_details.append({"fold": fold_number, "train_rows": len(train_idx), "validation_rows": len(test_idx), "overlapping_resume_groups": 0})

        precision_macro, recall_macro, f1_macro, _ = precision_recall_fscore_support(labels, oof_predictions, average="macro", zero_division=0)
        precision_weighted, recall_weighted, f1_weighted, _ = precision_recall_fscore_support(labels, oof_predictions, average="weighted", zero_division=0)
        matrix = confusion_matrix(labels, oof_predictions, labels=class_names)
        report = classification_report(labels, oof_predictions, labels=class_names, output_dict=True, zero_division=0)

        matrix_csv = REPORTS_DIR / f"model_b_{name}_confusion_matrix.csv"
        pd.DataFrame(matrix, index=class_names, columns=class_names).to_csv(matrix_csv, encoding="utf-8")
        matplotlib.rcParams["font.family"] = "DejaVu Sans"
        fig, ax = plt.subplots(figsize=(16, 14))
        sns.heatmap(matrix, cmap="Blues", annot=False, xticklabels=class_names, yticklabels=class_names, ax=ax)
        ax.set_title(f"Resume category confusion matrix — {name.replace('_', ' ').title()} (OOF, {n_splits}-fold)")
        ax.set_xlabel("Predicted category")
        ax.set_ylabel("True category")
        ax.tick_params(axis="x", labelrotation=70, labelsize=7)
        ax.tick_params(axis="y", labelrotation=0, labelsize=7)
        fig.tight_layout()
        matrix_png = figures_dir / f"model_b_{name}_confusion_matrix.png"
        fig.savefig(matrix_png, dpi=160, bbox_inches="tight")
        plt.close(fig)

        final_model = clone(base).fit(texts, labels)
        artifact = MODELS_DIR / f"resume_category_{name}.joblib"
        joblib.dump(final_model, artifact, compress=3)
        result[name] = {
            "evaluation": "Out-of-fold predictions from duplicate-aware stratified grouped cross-validation; the entire small dataset is evaluated once across folds.",
            "folds": fold_details,
            "metrics": {
                "accuracy": float(accuracy_score(labels, oof_predictions)),
                "precision_macro": float(precision_macro),
                "recall_macro": float(recall_macro),
                "f1_macro": float(f1_macro),
                "precision_weighted": float(precision_weighted),
                "recall_weighted": float(recall_weighted),
                "f1_weighted": float(f1_weighted),
            },
            "classification_report": report,
            "confusion_matrix": {"labels_order": class_names, "values": matrix.tolist(), "csv": str(matrix_csv.relative_to(ROOT)), "figure": str(matrix_png.relative_to(ROOT))},
            "artifact": str(artifact.relative_to(ROOT)),
        }

    metrics = {
        "task": "resume text to Category classification",
        "dataset": {
            "file": DATA_FILE,
            "rows": len(frame),
            "columns": list(frame.columns),
            "text_column": "Resume",
            "target_column": "Category",
            "file_sha256": file_sha256(ROOT / "data" / "processed" / DATA_FILE),
            "category_count": int(labels.nunique()),
            "class_counts": {str(k): int(v) for k, v in class_counts.sort_index().items()},
            "minimum_examples_per_category": int(class_counts.min()),
            "normalized_duplicate_resume_rows": int(len(frame) - groups.nunique()),
            "duplicate_groups_cross_fold": 0,
            "target_provenance": "Category labels are provided in the dataset; human verification is not established by the schema.",
        },
        "models": result,
        "limitations": [
            "Only 166 cleaned resumes cover 25 categories; the smallest class has three examples, so metrics and per-class estimates are highly uncertain.",
            "All rows contribute out-of-fold predictions; there is no independent external test dataset.",
            "Labels are dataset categories, not proof of candidate qualification or human-verified ground truth.",
        ],
    }
    config = {
        "algorithms": {
            "logistic_regression": {"C": 4.0, "class_weight": "balanced", "max_iter": 3000},
            "linear_svm": {"C": 1.0, "class_weight": "balanced"},
            "multinomial_naive_bayes": {"alpha": 0.2},
        },
        "features": {"vectorizer": "TfidfVectorizer", "analyzer": "word", "ngram_range": [1, 2], "min_df": 1, "max_features": 300000, "sublinear_tf": True},
        "validation": {"method": "StratifiedGroupKFold", "n_splits": n_splits, "shuffle": True, "random_state": SEED, "group_key": "SHA-256 of Unicode-normalized, case-folded, whitespace-normalized resume text"},
        "software_versions": runtime_versions(["numpy", "pandas", "scipy", "scikit-learn", "joblib", "matplotlib", "seaborn"]),
        "final_artifacts_fit_on": "All 166 cleaned rows after out-of-fold evaluation.",
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
    }
    update_report("model_metrics.json", "models", "model_b_resume_category", metrics)
    update_report("model_training_configs.json", "models", "model_b_resume_category", config)
    print(json.dumps({name: info["metrics"] for name, info in result.items()}, indent=2))
    return metrics


if __name__ == "__main__":
    main()
