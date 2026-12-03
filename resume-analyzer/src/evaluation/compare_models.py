"""Evaluate trained Resume Analyzer models without mixing task metrics."""

from __future__ import annotations

import json
import os
from collections import Counter
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from scipy.stats import spearmanr

from src.models.model_utils import MODELS_DIR, REPORTS_DIR, ROOT, json_safe, load_csv, require_columns, text_group_ids
from src.models.train_model_b_resume_category import SEED, classifiers, make_pipeline

os.environ.setdefault("MPLCONFIGDIR", str(ROOT / ".matplotlib"))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import seaborn as sns
from sklearn.base import clone
from sklearn.metrics import classification_report, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import StratifiedGroupKFold

ATS_TRAIN = "train_cleaned.csv"
ATS_VALIDATION = "validation_cleaned.csv"
CATEGORY_DATA = "UpdatedResumeDataSet_cleaned.csv"
PAIR_DATA = "job_resume_fit_cleaned.csv"


def pretty_model_name(name: str) -> str:
    return {
        "logistic_regression": "Logistic Regression",
        "linear_svm": "Linear SVM",
        "multinomial_naive_bayes": "Multinomial Naive Bayes",
    }.get(name, name.replace("_", " ").title())


def score_regression(actual: pd.Series, predicted: np.ndarray) -> dict:
    actual_values = actual.to_numpy(dtype=float)
    predicted_values = np.asarray(predicted, dtype=float)
    spearman = spearmanr(actual_values, predicted_values)
    return {
        "mae": float(np.mean(np.abs(actual_values - predicted_values))),
        "rmse": float(np.sqrt(np.mean((actual_values - predicted_values) ** 2))),
        "r2": float(1.0 - np.sum((actual_values - predicted_values) ** 2) / np.sum((actual_values - actual_values.mean()) ** 2)),
        "spearman_correlation": float(spearman.statistic),
        "spearman_p_value": float(spearman.pvalue),
        "rows": int(len(actual_values)),
    }


def score_classification(actual: pd.Series, predicted: np.ndarray) -> dict:
    precision_macro, recall_macro, f1_macro, _ = precision_recall_fscore_support(actual, predicted, average="macro", zero_division=0)
    precision_weighted, recall_weighted, f1_weighted, _ = precision_recall_fscore_support(actual, predicted, average="weighted", zero_division=0)
    return {
        "accuracy": float(np.mean(actual.to_numpy() == predicted)),
        "precision_macro": float(precision_macro),
        "recall_macro": float(recall_macro),
        "macro_f1": float(f1_macro),
        "precision_weighted": float(precision_weighted),
        "recall_weighted": float(recall_weighted),
        "weighted_f1": float(f1_weighted),
    }


def predict_in_batches(model, texts: pd.Series, batch_size: int = 256) -> np.ndarray:
    predictions = []
    for start in range(0, len(texts), batch_size):
        predictions.append(model.predict(texts.iloc[start : start + batch_size]))
    return np.concatenate(predictions)


def evaluate_categories(frame: pd.DataFrame) -> tuple[dict, pd.DataFrame, list[str]]:
    texts = frame["Resume"].fillna("").astype(str)
    actual = frame["Category"].astype(str)
    groups = text_group_ids(texts)
    minimum_class_size = int(actual.value_counts().min())
    n_splits = min(3, minimum_class_size)
    if n_splits < 2:
        raise ValueError("Cannot stratify the resume-category data: a class has fewer than two records.")

    splitter = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=SEED)
    splits = list(splitter.split(texts, actual, groups=groups))
    class_names = sorted(actual.unique())
    oof = {name: np.empty(len(frame), dtype=object) for name in classifiers()}
    fold_records = []

    for fold, (train_idx, test_idx) in enumerate(splits, start=1):
        train_groups = set(groups.iloc[train_idx])
        test_groups = set(groups.iloc[test_idx])
        if train_groups.intersection(test_groups):
            raise RuntimeError(f"A normalized duplicate resume appears on both sides of category fold {fold}.")
        for name, classifier in classifiers().items():
            model = clone(make_pipeline(classifier))
            model.fit(texts.iloc[train_idx], actual.iloc[train_idx])
            oof[name][test_idx] = model.predict(texts.iloc[test_idx])
        fold_records.append({"fold": fold, "train_rows": len(train_idx), "validation_rows": len(test_idx), "overlapping_resume_groups": 0})
        print(f"Category OOF fold {fold}/{n_splits} complete", flush=True)

    result = {}
    confusion_rows = []
    for name, predictions in oof.items():
        matrix = confusion_matrix(actual, predictions, labels=class_names)
        report = classification_report(actual, predictions, labels=class_names, output_dict=True, zero_division=0)
        result[name] = {
            "metrics": score_classification(actual, predictions),
            "classification_report": report,
            "confusion_matrix": {"labels": class_names, "values": matrix.tolist()},
            "folds": fold_records,
        }
        for row_index, (truth, pred) in enumerate(zip(actual, predictions)):
            if truth != pred:
                confusion_rows.append({"model": name, "source_row_index": row_index, "actual_category": truth, "predicted_category": str(pred)})
    error_frame = pd.DataFrame(confusion_rows)

    # Compare this deterministic re-evaluation against the saved original CV metrics.
    prior_report_path = REPORTS_DIR / "model_metrics.json"
    if prior_report_path.exists():
        prior = json.loads(prior_report_path.read_text(encoding="utf-8"))
        prior_models = prior.get("models", {}).get("model_b_resume_category", {}).get("models", {})
        saved_key_map = {
            "accuracy": "accuracy",
            "precision_macro": "precision_macro",
            "recall_macro": "recall_macro",
            "macro_f1": "f1_macro",
            "precision_weighted": "precision_weighted",
            "recall_weighted": "recall_weighted",
            "weighted_f1": "f1_weighted",
        }
        for name in result:
            if name in prior_models:
                saved = prior_models[name].get("metrics", {})
                result[name]["matches_saved_training_metrics"] = all(
                    np.isclose(result[name]["metrics"].get(key, np.nan), saved.get(saved_key_map[key], np.nan), atol=1e-12, rtol=1e-12)
                    for key in saved_key_map
                )

    # Apparent resubstitution scores are shown only as a rough overfit diagnostic.
    for name in result:
        fitted = joblib.load(MODELS_DIR / f"resume_category_{name}.joblib")
        result[name]["apparent_full_data_training_metrics"] = score_classification(actual, predict_in_batches(fitted, texts))

    return result, error_frame, class_names


def render_regression_figures(train: pd.DataFrame, validation: pd.DataFrame, model, predictions: np.ndarray) -> tuple[dict, dict]:
    if "label_clean" in train:
        train_check = train.groupby("label_clean", group_keys=False).sample(frac=0.20, random_state=SEED).sort_index()
    else:
        train_check = train.sample(frac=0.20, random_state=SEED).sort_index()
    train_x = train_check["text"].fillna("").astype(str)
    y_train = pd.to_numeric(train_check["ats_score"], errors="raise")
    y_validation = pd.to_numeric(validation["ats_score"], errors="raise")
    train_predictions = model.predict(train_x)
    train_metrics = score_regression(y_train, train_predictions)
    validation_metrics = score_regression(y_validation, predictions)

    residual = y_validation.to_numpy(dtype=float) - predictions
    errors = pd.DataFrame(
        {
            "source_row_index": np.arange(len(validation)),
            "actual_ats_score": y_validation.to_numpy(dtype=float),
            "predicted_ats_score": predictions,
            "residual_actual_minus_predicted": residual,
            "absolute_error": np.abs(residual),
            "label_clean": validation.get("label_clean", pd.Series([""] * len(validation))).astype(str).to_numpy(),
        }
    )
    by_label = {}
    if "label_clean" in validation:
        for label, indices in validation.groupby("label_clean").groups.items():
            positions = list(indices)
            by_label[str(label)] = score_regression(y_validation.iloc[positions], predictions[positions])

    error_examples = errors.nlargest(8, "absolute_error").drop(columns=[]).to_dict(orient="records")
    residual_summary = {
        "mean_residual_actual_minus_predicted": float(np.mean(residual)),
        "median_absolute_error": float(np.median(np.abs(residual))),
        "p90_absolute_error": float(np.quantile(np.abs(residual), 0.90)),
        "p95_absolute_error": float(np.quantile(np.abs(residual), 0.95)),
        "max_absolute_error": float(np.max(np.abs(residual))),
        "by_label_clean": by_label,
        "largest_error_validation_rows": error_examples,
    }

    figures_dir = REPORTS_DIR / "figures"
    actual = y_validation.to_numpy(dtype=float)
    low = float(min(actual.min(), predictions.min()))
    high = float(max(actual.max(), predictions.max()))
    fig, axes = plt.subplots(1, 2, figsize=(13, 5))
    axes[0].scatter(actual, predictions, alpha=0.35, s=18, color="#2563eb", edgecolors="none")
    axes[0].plot([low, high], [low, high], linestyle="--", color="#dc2626", linewidth=1.5)
    axes[0].set(title="ATS score: validation actual vs predicted", xlabel="Actual ats_score", ylabel="Predicted ats_score")
    axes[0].grid(alpha=0.2)
    axes[1].scatter(predictions, residual, alpha=0.35, s=18, color="#7c3aed", edgecolors="none")
    axes[1].axhline(0, linestyle="--", color="#dc2626", linewidth=1.5)
    axes[1].set(title="Validation residuals", xlabel="Predicted ats_score", ylabel="Actual − predicted")
    axes[1].grid(alpha=0.2)
    fig.tight_layout()
    regression_plot = figures_dir / "model_comparison_ats_regression_errors.png"
    fig.savefig(regression_plot, dpi=170, bbox_inches="tight")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 4.5))
    labels = ["MAE", "RMSE", "R²", "Spearman"]
    train_values = [train_metrics["mae"], train_metrics["rmse"], train_metrics["r2"], train_metrics["spearman_correlation"]]
    validation_values = [validation_metrics["mae"], validation_metrics["rmse"], validation_metrics["r2"], validation_metrics["spearman_correlation"]]
    x = np.arange(len(labels))
    width = 0.36
    ax.bar(x - width / 2, train_values, width, label="Train sample (resubstitution)", color="#93c5fd")
    ax.bar(x + width / 2, validation_values, width, label="Official validation", color="#2563eb")
    ax.set_xticks(x, labels)
    ax.set_title("ATS regression: train and held-out validation metrics")
    ax.legend(frameon=False)
    ax.grid(axis="y", alpha=0.2)
    fig.tight_layout()
    train_validation_plot = figures_dir / "model_comparison_ats_train_validation.png"
    fig.savefig(train_validation_plot, dpi=170, bbox_inches="tight")
    plt.close(fig)

    overfit = {
        "comparison": "A reproducible 20% label-stratified in-sample training sample versus the full official validation set; training numbers are optimistic resubstitution estimates.",
        "train_resubstitution_metrics": train_metrics,
        "official_validation_metrics": validation_metrics,
        "validation_minus_train": {
            key: float(validation_metrics[key] - train_metrics[key])
            for key in ("mae", "rmse", "r2", "spearman_correlation")
        },
    }
    return overfit, residual_summary


def render_classification_figures(category_results: dict, class_names: list[str]) -> dict[str, str]:
    figures_dir = REPORTS_DIR / "figures"
    model_names = list(category_results)
    metric_names = ["accuracy", "precision_macro", "recall_macro", "macro_f1", "weighted_f1"]
    nice_names = ["Accuracy", "Macro precision", "Macro recall", "Macro F1", "Weighted F1"]
    values = np.asarray([[category_results[name]["metrics"][metric] for metric in metric_names] for name in model_names])
    fig, ax = plt.subplots(figsize=(12, 5.5))
    x = np.arange(len(metric_names))
    width = 0.24
    palette = ["#2563eb", "#059669", "#d97706"]
    for index, name in enumerate(model_names):
        ax.bar(x + (index - 1) * width, values[index], width, label=pretty_model_name(name), color=palette[index])
    ax.set_xticks(x, nice_names)
    ax.set_ylim(0, 1.05)
    ax.set_ylabel("Out-of-fold score")
    ax.set_title("Resume category models (3-fold grouped out-of-fold evaluation)")
    ax.legend(frameon=False, ncol=3)
    ax.grid(axis="y", alpha=0.2)
    fig.tight_layout()
    metric_path = figures_dir / "model_comparison_category_metrics.png"
    fig.savefig(metric_path, dpi=170, bbox_inches="tight")
    plt.close(fig)

    fig, axes = plt.subplots(1, len(model_names), figsize=(21, 7.5))
    for ax, name in zip(axes, model_names):
        matrix = np.asarray(category_results[name]["confusion_matrix"]["values"])
        sns.heatmap(matrix, cmap="Blues", annot=False, xticklabels=class_names, yticklabels=class_names, ax=ax, cbar=False)
        ax.set_title(pretty_model_name(name))
        ax.set_xlabel("Predicted")
        ax.set_ylabel("Actual")
        ax.tick_params(axis="x", labelrotation=90, labelsize=5)
        ax.tick_params(axis="y", labelrotation=0, labelsize=5)
    fig.suptitle("Out-of-fold confusion matrices — category task only", y=1.02)
    fig.tight_layout()
    confusion_path = figures_dir / "model_comparison_category_confusions.png"
    fig.savefig(confusion_path, dpi=180, bbox_inches="tight")
    plt.close(fig)
    return {"classification_metrics": metric_path.relative_to(ROOT).as_posix(), "classification_confusion_matrices": confusion_path.relative_to(ROOT).as_posix()}


def render_semantic_figures(pair_results: pd.DataFrame, pair_data: pd.DataFrame) -> tuple[dict, str]:
    merged = pair_results.merge(
        pair_data[["ID", "ai_match_score", "skill_string_match_score", "fuzzy_match_score"]],
        on="ID",
        how="inner",
        validate="one_to_one",
    )
    similarity = pd.to_numeric(merged["semantic_cosine_similarity"], errors="raise")
    comparison = {}
    score_names = ["ai_match_score", "skill_string_match_score", "fuzzy_match_score"]
    for column in score_names:
        score = pd.to_numeric(merged[column], errors="raise")
        comparison[column] = {
            "pearson": float(similarity.corr(score, method="pearson")),
            "spearman": float(similarity.corr(score, method="spearman")),
            "rows": int(len(merged)),
            "score_provenance": "Dataset-provided matching score; human verification is not established.",
        }

    fig, axes = plt.subplots(1, 3, figsize=(16, 4.5))
    for ax, column in zip(axes, score_names):
        ax.scatter(merged[column], similarity, alpha=0.22, s=12, color="#0891b2", edgecolors="none")
        ax.set_xlabel(column.replace("_", " "))
        ax.set_ylabel("Sentence-BERT cosine similarity")
        ax.set_title(f"Spearman ρ = {comparison[column]['spearman']:.3f}")
        ax.grid(alpha=0.2)
    fig.suptitle("Semantic similarity vs dataset-provided scores (descriptive only)")
    fig.tight_layout()
    path = REPORTS_DIR / "figures" / "model_comparison_semantic_score_proxies.png"
    fig.savefig(path, dpi=170, bbox_inches="tight")
    plt.close(fig)
    return comparison, path.relative_to(ROOT).as_posix()


def markdown_report(document: dict) -> str:
    regression = document["tasks"]["ats_score_regression"]
    classification = document["tasks"]["resume_category_classification"]
    semantic = document["tasks"]["semantic_similarity"]
    lines = [
        "# Resume Analyzer model comparison",
        "",
        f"Generated: {document['generated_at_utc']}",
        "",
        "> Metrics below belong to different tasks and are intentionally reported in separate sections. They are not directly comparable across tasks.",
        "",
        "## Dataset and task suitability",
        "",
        "| Task | Dataset | Observed schema used | Evaluation protocol |",
        "|---|---|---|---|",
        "| ATS score regression | `train_cleaned.csv`, `validation_cleaned.csv` | `text`, numeric `ats_score`; no job-description field | Fit on train; official validation held out; exact normalized resume overlap checked |",
        "| Resume category | `UpdatedResumeDataSet_cleaned.csv` | `Resume`, `Category` | Three-fold stratified grouped out-of-fold predictions |",
        "| Semantic matching | `job_resume_fit_cleaned.csv` | `resume_text`, `job_text`, explicit skills, proxy scores | Pretrained embedding inference; no verified relevance labels |",
        "",
        "The schema contains dataset-provided targets and scores, but does not establish that they were human-verified.",
        "",
        "## ATS score regression — TF-IDF + Ridge",
        "",
        "This is the only regression model in the comparison. It predicts the numeric ATS score from resume text; without job descriptions in the ATS train/validation files, it is not a compatibility model.",
        "",
            "| Metric | Train sample (resubstitution) | Official validation | Validation − train sample |",
        "|---|---:|---:|---:|",
    ]
    train_metrics = regression["overfitting_check"]["train_resubstitution_metrics"]
    validation_metrics = regression["overfitting_check"]["official_validation_metrics"]
    gaps = regression["overfitting_check"]["validation_minus_train"]
    for key, label in [("mae", "MAE"), ("rmse", "RMSE"), ("r2", "R²"), ("spearman_correlation", "Spearman correlation")]:
        lines.append(f"| {label} | {train_metrics[key]:.4f} | {validation_metrics[key]:.4f} | {gaps[key]:+.4f} |")
    lines.extend(
        [
            "",
            f"Train contains {regression['train_rows']} rows; validation contains {regression['validation_rows']}. There were {regression['train_validation_overlap_groups']} exact normalized resume groups shared across the split.",
            f"The overfit check uses a deterministic, label-stratified 20% sample of train ({train_metrics['rows']} rows) to keep this diagnostic responsive; its in-sample scores are optimistic.",
            f"The validation median absolute error is {regression['error_analysis']['median_absolute_error']:.3f}; the 90th percentile absolute error is {regression['error_analysis']['p90_absolute_error']:.3f}. Positive residual means the model underpredicted the supplied score.",
            "",
            f"![ATS validation errors](../{regression['figures']['regression_errors']})",
            "",
            f"![ATS train and validation metrics](../{regression['figures']['regression_train_validation']})",
            "",
            "### Largest validation errors",
            "",
            "These examples use source row indices and labels only; resume text is not copied into the report.",
            "",
            "| Validation row index | `label_clean` | Actual score | Predicted score | Absolute error |",
            "|---:|---|---:|---:|---:|",
        ]
    )
    for row in regression["error_analysis"]["largest_error_validation_rows"]:
        lines.append(f"| {row['source_row_index']} | {row['label_clean']} | {row['actual_ats_score']:.2f} | {row['predicted_ats_score']:.2f} | {row['absolute_error']:.2f} |")

    lines.extend(
        [
            "",
            "## Resume category classification",
            "",
            "The classifiers use the same word TF-IDF setup and stratified, duplicate-aware folds. Each row receives an out-of-fold prediction; the metrics below are based on those predictions.",
            "",
            "| Model | Accuracy | Macro precision | Macro recall | Macro F1 | Weighted F1 |",
            "|---|---:|---:|---:|---:|---:|",
        ]
    )
    for name, result in classification["models"].items():
        m = result["metrics"]
        lines.append(f"| {pretty_model_name(name)} | {m['accuracy']:.4f} | {m['precision_macro']:.4f} | {m['recall_macro']:.4f} | {m['macro_f1']:.4f} | {m['weighted_f1']:.4f} |")
    lines.extend(
        [
            "",
            f"The data has {classification['rows']} resumes and {classification['category_count']} categories; the smallest category has {classification['minimum_category_count']} records. Exact normalized resume groups were kept within folds.",
            f"![Category model metrics](../{classification['figures']['classification_metrics']})",
            "",
            f"![Category model confusion matrices](../{classification['figures']['classification_confusion_matrices']})",
            "",
            "### Apparent training performance versus out-of-fold performance",
            "",
            "The apparent score is measured on the same rows used to fit each final saved pipeline and is optimistic; it is shown only as an overfitting diagnostic.",
            "",
            "| Model | OOF macro F1 | Apparent train macro F1 | Apparent − OOF |",
            "|---|---:|---:|---:|",
        ]
    )
    for name, result in classification["models"].items():
        oof_f1 = result["metrics"]["macro_f1"]
        train_f1 = result["apparent_full_data_training_metrics"]["macro_f1"]
        lines.append(f"| {pretty_model_name(name)} | {oof_f1:.4f} | {train_f1:.4f} | {train_f1 - oof_f1:+.4f} |")

    lines.extend(["", "### Misclassified out-of-fold examples", "", "Row indices refer to zero-based data rows in `UpdatedResumeDataSet_cleaned.csv`. No resume text or personal information is included."])
    for name, result in classification["models"].items():
        examples = result["misclassified_examples"]
        lines.extend(["", f"#### {pretty_model_name(name)}", "", "| Source row index | Actual category | Predicted category |", "|---:|---|---|"])
        if examples:
            for item in examples:
                lines.append(f"| {item['source_row_index']} | {item['actual_category']} | {item['predicted_category']} |")
        else:
            lines.append("| — | No misclassifications | — |")
        pairs = result["most_common_confusion_pairs"]
        if pairs:
            pair_text = "; ".join(f"{p['actual']} → {p['predicted']} ({p['count']})" for p in pairs[:5])
            lines.append("")
            lines.append(f"Most frequent confusion pairs: {pair_text}.")

    lines.extend(
        [
            "",
            "## Sentence-BERT semantic similarity",
            "",
            f"Model: `{semantic['pretrained_model_id']}` at revision `{semantic['pretrained_model_revision']}`. It encoded {semantic['pairs']} resume/job pairs using long-document chunks.",
            "",
            f"Cosine similarity mean: **{semantic['similarity_summary']['mean']:.4f}**; median: **{semantic['similarity_summary']['median']:.4f}**; range: {semantic['similarity_summary']['min']:.4f}–{semantic['similarity_summary']['max']:.4f}.",
            "",
            "There are no verified relevance labels, so precision/recall/NDCG/MRR or other ranking metrics are not justified. Correlations below compare cosine similarity against unverified, dataset-provided score columns only; they are not accuracy estimates.",
            "",
            "| Dataset-provided score | Pearson r | Spearman ρ |",
            "|---|---:|---:|",
        ]
    )
    for column, value in semantic["score_correlations"].items():
        lines.append(f"| `{column}` | {value['pearson']:.4f} | {value['spearman']:.4f} |")
    lines.extend(
        [
            "",
            f"![Semantic similarity and dataset score proxies](../{semantic['figure']})",
            "",
            f"The separate exact skill-list overlap has mean **{semantic['mean_matched_skill_count']:.2f} matched skills** and mean Jaccard **{semantic['mean_skill_jaccard']:.4f}**. This is a lexical skill-list measure, not a hiring probability.",
            "",
            "## Limitations and bias analysis",
            "",
            "- Dataset labels and scores have unknown human-verification and collection provenance. Model performance against them does not establish real-world hiring quality.",
            "- Model A's ATS inputs contain resume text but no job descriptions. Its modest held-out R² means it explains only a limited portion of target score variation; do not present it as pair compatibility.",
            "- Repeated resumes remain within ATS train and validation when their records differ. Train/validation overlap is zero, but repeated rows may overweight those resumes and repeated validation rows may overweight some cases.",
            "- Model B has 166 resumes for 25 categories, with three examples in the smallest category. Its out-of-fold estimate has high variance and no independent external test set.",
            "- Category labels may encode source-specific taxonomy and resume-writing conventions. Sparse categories and class imbalance can make minority-class errors less reliable.",
            "- Sentence-BERT is a general English semantic model; it may underrepresent non-English, regional, or domain-specific wording. No demographic columns or subgroup labels were available for fairness testing.",
            "- Resume length, formatting, explicit keywords, and language style can drive model outputs. These models must not be used as the sole basis for candidate decisions.",
            "- Sentence-BERT similarity is not calibrated and must not be described as a hiring probability. Existing matching scores are only proxies, not relevance ground truth.",
            "",
            "## Recommendation",
            "",
            f"For the **resume-category task**, Linear SVM is the strongest current candidate: it has the best out-of-fold accuracy ({classification['models']['linear_svm']['metrics']['accuracy']:.3f}) and macro F1 ({classification['models']['linear_svm']['metrics']['macro_f1']:.3f}) among the three tested classifiers. Treat it as a prototype because the data is small and lacks an independent test set.",
            "",
            "For the **ATS-score task**, Ridge is the only tested model and is a baseline rather than a strong compatibility solution. For resume/job matching, Sentence-BERT is the appropriate architecture among these candidates, but the current data has no verified relevance labels; collect human-reviewed or outcome-based pairs before claiming ranking or hiring performance.",
            "",
            "## Reproducibility",
            "",
            "Run `python -m src.evaluation.compare_models` from the `resume-analyzer` folder. This loads the saved Ridge pipeline, recomputes the deterministic grouped category folds for error analysis, and regenerates the tables and figures.",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> dict:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    figures_dir = REPORTS_DIR / "figures"
    figures_dir.mkdir(parents=True, exist_ok=True)
    (ROOT / ".matplotlib").mkdir(exist_ok=True)

    train = load_csv(ATS_TRAIN)
    validation = load_csv(ATS_VALIDATION)
    require_columns(train, ATS_TRAIN, {"text", "ats_score"})
    require_columns(validation, ATS_VALIDATION, {"text", "ats_score"})
    print("Loaded and schema-checked ATS train/validation data.", flush=True)
    model_a = joblib.load(MODELS_DIR / "ats_score_ridge.joblib")
    validation_predictions = model_a.predict(validation["text"].fillna("").astype(str))
    print("Loaded Ridge artifact and predicted official validation scores.", flush=True)
    train_keys = text_group_ids(train["text"].fillna("").astype(str))
    validation_keys = text_group_ids(validation["text"].fillna("").astype(str))
    train_validation_overlap = len(set(train_keys).intersection(validation_keys))
    if train_validation_overlap:
        raise ValueError(f"Found {train_validation_overlap} exact normalized resumes across ATS train/validation; aborting comparison.")
    regression_overfit, regression_errors = render_regression_figures(train, validation, model_a, validation_predictions)
    print("Computed regression diagnostics and plots.", flush=True)

    categories = load_csv(CATEGORY_DATA)
    require_columns(categories, CATEGORY_DATA, {"Resume", "Category"})
    category_results, category_error_rows, class_names = evaluate_categories(categories)
    print("Computed category out-of-fold metrics and error examples.", flush=True)
    category_figures = render_classification_figures(category_results, class_names)
    print("Saved category comparison plots.", flush=True)
    for name, result in category_results.items():
        errors_for_model = category_error_rows[category_error_rows["model"] == name]
        if len(errors_for_model):
            result["misclassified_examples"] = errors_for_model.head(12).drop(columns="model").to_dict(orient="records")
        else:
            result["misclassified_examples"] = []
        pair_counts = Counter(zip(errors_for_model.get("actual_category", []), errors_for_model.get("predicted_category", [])))
        result["most_common_confusion_pairs"] = [
            {"actual": actual, "predicted": predicted, "count": count}
            for (actual, predicted), count in pair_counts.most_common(10)
        ]

    pair_data = load_csv(PAIR_DATA)
    require_columns(pair_data, PAIR_DATA, {"ID", "ai_match_score", "skill_string_match_score", "fuzzy_match_score"})
    semantic_path = REPORTS_DIR / "semantic_match_results.csv"
    if not semantic_path.exists():
        raise FileNotFoundError("Run src.models.train_model_c_semantic_matching first; semantic score results are missing.")
    semantic_rows = pd.read_csv(semantic_path)
    semantic_correlations, semantic_figure = render_semantic_figures(semantic_rows, pair_data)
    print("Saved semantic proxy analysis.", flush=True)
    semantic_stored = json.loads((REPORTS_DIR / "model_metrics.json").read_text(encoding="utf-8"))["models"]["model_c_semantic_matching"]

    regression = {
        "model": "TF-IDF word + character n-grams + Ridge Regression",
        "train_rows": int(len(train)),
        "validation_rows": int(len(validation)),
        "train_validation_overlap_groups": int(train_validation_overlap),
        "overfitting_check": regression_overfit,
        "error_analysis": regression_errors,
        "figures": {
            "regression_errors": "reports/figures/model_comparison_ats_regression_errors.png",
            "regression_train_validation": "reports/figures/model_comparison_ats_train_validation.png",
        },
    }
    classification = {
        "rows": int(len(categories)),
        "category_count": int(categories["Category"].nunique()),
        "minimum_category_count": int(categories["Category"].value_counts().min()),
        "duplicate_aware_split": "StratifiedGroupKFold; group key is normalized resume text SHA-256.",
        "models": category_results,
        "figures": category_figures,
    }
    semantic = {
        "pretrained_model_id": semantic_stored["pretrained_model"]["model_id"],
        "pretrained_model_revision": semantic_stored["pretrained_model"]["revision"],
        "pairs": int(len(semantic_rows)),
        "similarity_summary": semantic_stored["semantic_similarity"],
        "mean_matched_skill_count": semantic_stored["explicit_skill_overlap"]["mean_matched_skill_count"],
        "mean_skill_jaccard": semantic_stored["explicit_skill_overlap"]["mean_skill_jaccard"],
        "score_correlations": semantic_correlations,
        "ranking_metrics": None,
        "ranking_metric_reason": "No human-verified relevance labels or pairwise ranking judgments are available.",
        "interpretation": semantic_stored["interpretation"],
        "figure": semantic_figure,
    }
    document = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "comparison_scope": "Metrics from regression, multiclass classification, and unlabeled semantic matching are separated and not compared directly.",
        "tasks": {
            "ats_score_regression": regression,
            "resume_category_classification": classification,
            "semantic_similarity": semantic,
        },
        "recommendation": {
            "best_resume_category_model": "linear_svm",
            "basis": "Highest grouped out-of-fold accuracy and macro F1 among the three category classifiers.",
            "caveat": "Small, imbalanced dataset with no independent external test set; prototype recommendation only.",
            "ats_score_model": "ridge_regression_baseline_only",
            "semantic_matching": "Architecture is suitable for candidate resume/job matching, but performance cannot be validated until relevance labels are collected.",
        },
    }
    json_path = REPORTS_DIR / "model_comparison.json"
    json_path.write_text(json.dumps(json_safe(document), indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    md_path = REPORTS_DIR / "model_comparison.md"
    md_path.write_text(markdown_report(document), encoding="utf-8")
    print(json.dumps({
        "markdown_report": str(md_path),
        "json_report": str(json_path),
        "ats_validation_metrics": regression_overfit["official_validation_metrics"],
        "category_metrics": {name: value["metrics"] for name, value in category_results.items()},
        "semantic_score_correlations": semantic_correlations,
        "figures": {**category_figures, "regression_errors": regression["figures"]["regression_errors"], "regression_train_validation": regression["figures"]["regression_train_validation"], "semantic_proxy_correlations": semantic_figure},
    }, indent=2))
    return document


if __name__ == "__main__":
    main()
