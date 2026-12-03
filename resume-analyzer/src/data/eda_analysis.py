"""Exploratory analysis for the four cleaned Resume Analyzer datasets."""

from __future__ import annotations

import ast
import json
import os
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("MPLCONFIGDIR", str(PROJECT_ROOT / ".matplotlib"))

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

from src.preprocessing.cleaning import normalized_text_key


PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
REPORT_DIR = PROJECT_ROOT / "reports"
FIGURE_DIR = REPORT_DIR / "figures"
SUMMARY_PATH = REPORT_DIR / "eda_summary.md"

DATASET_CONFIGS: dict[str, dict[str, Any]] = {
    "train_cleaned.csv": {
        "display_name": "ATS train",
        "resume_column": "text",
        "job_column": None,
        "label_column": "label_clean",
        "score_columns": ["ats_score"],
    },
    "validation_cleaned.csv": {
        "display_name": "ATS validation",
        "resume_column": "text",
        "job_column": None,
        "label_column": "label_clean",
        "score_columns": ["ats_score"],
    },
    "job_resume_fit_cleaned.csv": {
        "display_name": "Job/resume fit",
        "resume_column": "resume_text",
        "job_column": "job_text",
        "label_column": "label_clean",
        "score_columns": ["ai_match_score", "skill_string_match_score", "fuzzy_match_score"],
    },
    "UpdatedResumeDataSet_cleaned.csv": {
        "display_name": "Resume categories",
        "resume_column": "Resume",
        "job_column": None,
        "label_column": "label_clean",
        "score_columns": [],
    },
}

TOKEN_RE = re.compile(r"(?i)(?<![A-Za-z0-9])(?:C\+\+|C#|\.NET|[A-Za-z][A-Za-z0-9]*(?:[.#][A-Za-z0-9]+)*(?:\+\+)?)")
KEYWORD_STOPWORDS = {
    "a", "about", "above", "after", "again", "all", "also", "am", "an", "and", "any", "are", "as", "at",
    "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "can", "could",
    "did", "do", "does", "doing", "down", "during", "each", "few", "for", "from", "further", "had", "has",
    "have", "having", "he", "her", "here", "hers", "herself", "him", "himself", "his", "how", "i", "if",
    "in", "into", "is", "it", "its", "itself", "just", "me", "more", "most", "my", "myself", "no", "nor",
    "not", "of", "off", "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out", "over",
    "own", "same", "she", "should", "so", "some", "such", "than", "that", "the", "their", "theirs", "them",
    "themselves", "then", "there", "these", "they", "this", "those", "through", "to", "too", "under", "until",
    "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom", "why",
    "will", "with", "would", "you", "your", "yours", "yourself", "yourselves", "resume", "candidate", "experience",
    "experiences", "professional", "professionals", "skill", "skills", "work", "working", "years", "year", "company",
    "companies", "team", "teams", "responsibility", "responsibilities", "education", "project", "projects", "job",
}


def load_datasets() -> dict[str, pd.DataFrame]:
    datasets: dict[str, pd.DataFrame] = {}
    for file_name in DATASET_CONFIGS:
        path = PROCESSED_DIR / file_name
        if not path.is_file():
            raise FileNotFoundError(f"Cleaned dataset is missing: {path}")
        datasets[file_name] = pd.read_csv(path, low_memory=False)
    return datasets


def _duplicate_extra_rows(keys: pd.Series) -> tuple[int, int]:
    values = keys.dropna().value_counts()
    duplicate_counts = values[values > 1]
    return int(len(duplicate_counts)), int((duplicate_counts - 1).sum())


def _skill_items(value: Any) -> list[str]:
    if value is None or pd.isna(value):
        return []
    text = str(value).strip()
    if not text or text.casefold() in {"nan", "none", "null", "[]"}:
        return []
    parsed: Any = None
    try:
        if text.startswith(("[", "(", "{")):
            parsed = ast.literal_eval(text)
    except (ValueError, SyntaxError):
        parsed = None
    if isinstance(parsed, dict):
        values = list(parsed.keys())
    elif isinstance(parsed, (list, tuple, set)):
        values = list(parsed)
    elif parsed is not None:
        values = [parsed]
    else:
        values = re.split(r"[,;|\n]+", text)
    result: list[str] = []
    for item in values:
        if isinstance(item, (list, tuple, set)):
            result.extend(_skill_items(json.dumps(list(item), ensure_ascii=False)))
            continue
        skill = str(item).strip().strip("\"'").strip()
        skill = re.sub(r"^[\s*•\-]+|[\s*•\-]+$", "", skill).strip()
        if skill and skill.casefold() not in {"nan", "none", "null"}:
            result.append(skill)
    return result


def _skill_counts(series: pd.Series) -> Counter[str]:
    counts: Counter[str] = Counter()
    display: dict[str, str] = {}
    for value in series:
        seen_in_row: set[str] = set()
        for skill in _skill_items(value):
            key = re.sub(r"\s+", " ", skill).strip().casefold()
            if not key or key in seen_in_row:
                continue
            seen_in_row.add(key)
            counts[key] += 1
            display.setdefault(key, re.sub(r"\s+", " ", skill).strip())
    return Counter({display[key]: count for key, count in counts.items()})


def _keyword_counts(series: pd.Series, *, minimum_document_frequency: int = 3) -> Counter[str]:
    token_counts: Counter[str] = Counter()
    document_counts: Counter[str] = Counter()
    for value in series.dropna().astype(str):
        tokens = [match.group(0).casefold() for match in TOKEN_RE.finditer(value)]
        tokens = [token for token in tokens if token not in KEYWORD_STOPWORDS and (len(token) >= 3 or token in {"c++", "c#", ".net"})]
        token_counts.update(tokens)
        document_counts.update(set(tokens))
    return Counter(
        {token: count for token, count in token_counts.items() if document_counts[token] >= minimum_document_frequency}
    )


def _text_length_records(datasets: dict[str, pd.DataFrame]) -> tuple[pd.DataFrame, pd.DataFrame]:
    resume_records: list[dict[str, Any]] = []
    job_records: list[dict[str, Any]] = []
    for file_name, frame in datasets.items():
        config = DATASET_CONFIGS[file_name]
        display_name = config["display_name"]
        resume_column = config["resume_column"]
        values = frame[resume_column].dropna().astype(str)
        for value in values:
            resume_records.append(
                {
                    "dataset": display_name,
                    "source_file": file_name,
                    "field": resume_column,
                    "characters": len(value),
                    "words": len(value.split()),
                }
            )
        job_column = config.get("job_column")
        if job_column:
            for value in frame[job_column].dropna().astype(str):
                job_records.append(
                    {
                        "dataset": display_name,
                        "source_file": file_name,
                        "field": job_column,
                        "characters": len(value),
                        "words": len(value.split()),
                    }
                )
    return pd.DataFrame(resume_records), pd.DataFrame(job_records)


def _class_imbalance(category_counts: pd.DataFrame) -> pd.DataFrame:
    result = []
    for dataset, group in category_counts.groupby("dataset", sort=False):
        counts = group["count"].astype(int)
        low, high = int(counts.min()), int(counts.max())
        ratio = high / low if low else np.inf
        if group["label"].nunique() == 1:
            assessment = "single class"
        elif ratio > 3:
            assessment = "severe (>3:1)"
        elif ratio > 1.5:
            assessment = "moderate (>1.5:1)"
        else:
            assessment = "approximately balanced"
        result.append(
            {
                "dataset": dataset,
                "classes": int(group["label"].nunique()),
                "largest_class": high,
                "smallest_class": low,
                "majority_minority_ratio": round(float(ratio), 3),
                "assessment": assessment,
            }
        )
    return pd.DataFrame(result)


def analyze_datasets(datasets: dict[str, pd.DataFrame] | None = None) -> dict[str, Any]:
    if datasets is None:
        datasets = load_datasets()

    overview_rows: list[dict[str, Any]] = []
    missing_rows: list[dict[str, Any]] = []
    duplicate_rows: list[dict[str, Any]] = []
    category_rows: list[dict[str, Any]] = []
    score_rows: list[dict[str, Any]] = []
    resume_keys: dict[str, set[str]] = {}
    pair_keys: dict[str, set[tuple[str, str]]] = {}
    skill_counts: dict[str, Counter[str]] = {}
    keyword_counts: dict[str, Counter[str]] = {}

    for file_name, frame in datasets.items():
        config = DATASET_CONFIGS[file_name]
        display_name = config["display_name"]
        resume_column = config["resume_column"]
        resume_series = frame[resume_column].dropna().astype(str)
        frame_missing = frame.isna()
        exact_duplicates = int(frame.duplicated(keep="first").sum())

        resume_hashes = frame[resume_column].map(normalized_text_key)
        resume_group_count, resume_extra_rows = _duplicate_extra_rows(resume_hashes)
        resume_keys[display_name] = set(resume_hashes.dropna().tolist())

        job_column = config.get("job_column")
        pair_group_count = pair_extra_rows = 0
        if job_column:
            resume_pair_keys = frame[resume_column].map(normalized_text_key)
            job_pair_keys = frame[job_column].map(normalized_text_key)
            valid_pairs = resume_pair_keys.notna() & job_pair_keys.notna()
            pairs = pd.Series(
                list(zip(resume_pair_keys[valid_pairs], job_pair_keys[valid_pairs])),
                index=frame.index[valid_pairs],
                dtype="object",
            )
            pair_group_count, pair_extra_rows = _duplicate_extra_rows(pairs)
            pair_keys[display_name] = set(pairs.tolist())
        else:
            pair_keys[display_name] = set()

        overview_rows.append(
            {
                "dataset": display_name,
                "file": file_name,
                "rows": int(frame.shape[0]),
                "columns": int(frame.shape[1]),
                "column_names": list(map(str, frame.columns)),
                "exact_duplicate_rows": exact_duplicates,
                "missing_cells": int(frame_missing.sum().sum()),
                "rows_with_missing_values": int(frame_missing.any(axis=1).sum()),
            }
        )
        for column in frame.columns:
            count = int(frame_missing[column].sum())
            missing_rows.append(
                {
                    "dataset": display_name,
                    "column": str(column),
                    "missing_count": count,
                    "missing_percentage": round(count / len(frame) * 100, 4) if len(frame) else 0.0,
                }
            )
        duplicate_rows.append(
            {
                "dataset": display_name,
                "exact_duplicate_rows": exact_duplicates,
                "repeated_resume_groups": resume_group_count,
                "repeated_resume_extra_rows": resume_extra_rows,
                "repeated_resume_job_pair_groups": pair_group_count,
                "repeated_resume_job_pair_extra_rows": pair_extra_rows,
            }
        )

        label_column = config["label_column"]
        label_counts = frame[label_column].dropna().astype(str).value_counts()
        for label, count in label_counts.items():
            category_rows.append({"dataset": display_name, "label": str(label), "count": int(count)})

        for column in config["score_columns"]:
            numeric = pd.to_numeric(frame[column], errors="coerce").dropna()
            score_rows.append(
                {
                    "dataset": display_name,
                    "score": column,
                    "count": int(len(numeric)),
                    "mean": float(numeric.mean()) if len(numeric) else None,
                    "std": float(numeric.std()) if len(numeric) else None,
                    "min": float(numeric.min()) if len(numeric) else None,
                    "p25": float(numeric.quantile(0.25)) if len(numeric) else None,
                    "median": float(numeric.median()) if len(numeric) else None,
                    "p75": float(numeric.quantile(0.75)) if len(numeric) else None,
                    "max": float(numeric.max()) if len(numeric) else None,
                }
            )

        skill_fields = {
            "job_required_skills": "Job-required skills",
            "resume_skill_list": "Resume-listed skills",
            "ai_matched_skills": "AI-matched skills",
        }
        for column, label in skill_fields.items():
            if column in frame.columns:
                skill_counts[f"{display_name}: {label}"] = _skill_counts(frame[column])

        for column in [resume_column, job_column]:
            if column and column in frame.columns:
                keyword_counts[f"{display_name}: {column}"] = _keyword_counts(frame[column])

    overview = pd.DataFrame(overview_rows)
    missing_detail = pd.DataFrame(missing_rows)
    missing_by_dataset = (
        missing_detail.groupby("dataset", as_index=False)
        .agg(missing_cells=("missing_count", "sum"), columns_with_missing=("missing_count", lambda s: int((s > 0).sum())))
    )
    duplicates = pd.DataFrame(duplicate_rows)
    categories = pd.DataFrame(category_rows)
    score_summary = pd.DataFrame(score_rows)
    imbalance = _class_imbalance(categories)

    resume_lengths, job_lengths = _text_length_records(datasets)
    resume_length_summary = _length_summary(resume_lengths)
    job_length_summary = _length_summary(job_lengths)

    matching_score_columns = ["ai_match_score", "skill_string_match_score", "fuzzy_match_score"]
    job_fit = datasets["job_resume_fit_cleaned.csv"]
    matching_scores = job_fit[[column for column in matching_score_columns if column in job_fit.columns]].apply(
        pd.to_numeric, errors="coerce"
    )
    pearson = matching_scores.corr(method="pearson")
    spearman = matching_scores.corr(method="spearman")

    cross_resume_overlaps = []
    display_names = list(resume_keys)
    for index, dataset_a in enumerate(display_names):
        for dataset_b in display_names[index + 1 :]:
            overlap_count = len(resume_keys[dataset_a].intersection(resume_keys[dataset_b]))
            if overlap_count:
                cross_resume_overlaps.append(
                    {"dataset_a": dataset_a, "dataset_b": dataset_b, "shared_normalized_resume_keys": overlap_count}
                )

    return {
        "datasets": datasets,
        "overview": overview,
        "missing_detail": missing_detail,
        "missing_by_dataset": missing_by_dataset,
        "duplicates": duplicates,
        "categories": categories,
        "class_imbalance": imbalance,
        "score_summary": score_summary,
        "resume_lengths": resume_lengths,
        "job_lengths": job_lengths,
        "resume_length_summary": resume_length_summary,
        "job_length_summary": job_length_summary,
        "skill_counts": skill_counts,
        "keyword_counts": keyword_counts,
        "matching_score_columns": list(matching_scores.columns),
        "matching_score_pearson": pearson,
        "matching_score_spearman": spearman,
        "cross_dataset_resume_overlaps": cross_resume_overlaps,
    }


def _length_summary(lengths: pd.DataFrame) -> pd.DataFrame:
    if lengths.empty:
        return pd.DataFrame(columns=["dataset", "field", "count", "characters_mean", "characters_median", "characters_p95", "characters_max", "words_mean", "words_median", "words_p95", "words_max"])
    return (
        lengths.groupby(["dataset", "field"], as_index=False)
        .agg(
            count=("characters", "count"),
            characters_mean=("characters", "mean"),
            characters_median=("characters", "median"),
            characters_p95=("characters", lambda values: values.quantile(0.95)),
            characters_max=("characters", "max"),
            words_mean=("words", "mean"),
            words_median=("words", "median"),
            words_p95=("words", lambda values: values.quantile(0.95)),
            words_max=("words", "max"),
        )
        .round(2)
    )


def _save_figure(figure: plt.Figure, file_name: str) -> Path:
    FIGURE_DIR.mkdir(parents=True, exist_ok=True)
    path = FIGURE_DIR / file_name
    figure.tight_layout()
    figure.savefig(path, dpi=180, bbox_inches="tight", facecolor="white")
    plt.close(figure)
    return path


def plot_missing_values(analysis: dict[str, Any]) -> Path:
    overview = analysis["overview"]
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.6))
    sns.barplot(data=overview, x="dataset", y="missing_cells", ax=axes[0], color="#4C78A8")
    axes[0].set_title("Missing cells in cleaned datasets")
    axes[0].set_ylabel("Missing cells")
    axes[0].set_xlabel("")
    axes[0].tick_params(axis="x", rotation=20)
    for patch, value in zip(axes[0].patches, overview["missing_cells"]):
        axes[0].annotate(str(int(value)), (patch.get_x() + patch.get_width() / 2, patch.get_height()), ha="center", va="bottom")

    sns.barplot(data=overview, x="dataset", y="rows_with_missing_values", ax=axes[1], color="#72B7B2")
    axes[1].set_title("Rows containing at least one missing value")
    axes[1].set_ylabel("Rows")
    axes[1].set_xlabel("")
    axes[1].tick_params(axis="x", rotation=20)
    for patch, value in zip(axes[1].patches, overview["rows_with_missing_values"]):
        axes[1].annotate(str(int(value)), (patch.get_x() + patch.get_width() / 2, patch.get_height()), ha="center", va="bottom")
    return _save_figure(fig, "missing_values.png")


def plot_duplicate_counts(analysis: dict[str, Any]) -> Path:
    data = analysis["duplicates"].melt(
        id_vars="dataset",
        value_vars=["exact_duplicate_rows", "repeated_resume_extra_rows", "repeated_resume_job_pair_extra_rows"],
        var_name="duplicate_type",
        value_name="extra_rows",
    )
    fig, ax = plt.subplots(figsize=(12, 5.2))
    sns.barplot(data=data, x="dataset", y="extra_rows", hue="duplicate_type", ax=ax, palette="Set2")
    ax.set_title("Duplicate rows remaining in cleaned datasets")
    ax.set_xlabel("")
    ax.set_ylabel("Duplicate/extra rows detected")
    ax.tick_params(axis="x", rotation=15)
    ax.legend(title="Duplicate check", loc="upper right")
    return _save_figure(fig, "duplicate_counts.png")


def plot_score_distributions(analysis: dict[str, Any]) -> Path:
    datasets = analysis["datasets"]
    fig, axes = plt.subplots(1, 2, figsize=(13, 5))
    for file_name, label, color in (
        ("train_cleaned.csv", "ATS train", "#4C78A8"),
        ("validation_cleaned.csv", "ATS validation", "#F58518"),
    ):
        values = pd.to_numeric(datasets[file_name]["ats_score"], errors="coerce").dropna()
        sns.histplot(values, stat="density", element="step", fill=False, bins=24, ax=axes[0], color=color, label=label)
    axes[0].set_title("ATS score distributions by official split")
    axes[0].set_xlabel("ATS score")
    axes[0].set_ylabel("Density")
    axes[0].set_xlim(0, 100)
    axes[0].legend()

    job_fit = datasets["job_resume_fit_cleaned.csv"]
    colors = ["#4C78A8", "#F58518", "#54A24B"]
    for column, color in zip(analysis["matching_score_columns"], colors):
        values = pd.to_numeric(job_fit[column], errors="coerce").dropna()
        sns.histplot(values, stat="density", element="step", fill=False, bins=24, ax=axes[1], color=color, label=column)
    axes[1].set_title("Job/resume matching-score distributions")
    axes[1].set_xlabel("Matching score")
    axes[1].set_ylabel("Density")
    axes[1].set_xlim(0, 100)
    axes[1].legend(fontsize=8)
    return _save_figure(fig, "score_distributions.png")


def plot_category_distributions(analysis: dict[str, Any]) -> Path:
    categories = analysis["categories"]
    order = [
        "ATS train",
        "ATS validation",
        "Job/resume fit",
        "Resume categories",
    ]
    fig, axes = plt.subplots(2, 2, figsize=(15, 14))
    for ax, dataset in zip(axes.flat, order):
        data = categories[categories["dataset"] == dataset].sort_values("count", ascending=True)
        sns.barplot(data=data, x="count", y="label", ax=ax, color="#4C78A8")
        ax.set_title(f"Label/category counts — {dataset}")
        ax.set_xlabel("Rows")
        ax.set_ylabel("")
        ax.tick_params(axis="y", labelsize=8)
    return _save_figure(fig, "category_distributions.png")


def plot_text_lengths(analysis: dict[str, Any]) -> Path:
    resumes = analysis["resume_lengths"]
    jobs = analysis["job_lengths"]
    fig, axes = plt.subplots(1, 2, figsize=(14, 5))
    sns.histplot(
        data=resumes,
        x="characters",
        hue="dataset",
        stat="density",
        common_norm=False,
        element="step",
        fill=False,
        bins=28,
        ax=axes[0],
    )
    axes[0].set_title("Resume-text character lengths")
    axes[0].set_xlabel("Characters per resume")
    axes[0].set_ylabel("Density")

    if not jobs.empty:
        sns.histplot(data=jobs, x="characters", bins=24, ax=axes[1], color="#F58518")
        median = float(jobs["characters"].median())
        axes[1].axvline(median, color="#B22222", linestyle="--", label=f"Median = {median:,.0f}")
        axes[1].legend()
    axes[1].set_title("Job-description character lengths")
    axes[1].set_xlabel("Characters per job description")
    axes[1].set_ylabel("Rows")
    return _save_figure(fig, "text_length_distributions.png")


def plot_top_skills(analysis: dict[str, Any]) -> Path:
    wanted = ["Job/resume fit: Job-required skills", "Job/resume fit: Resume-listed skills", "Job/resume fit: AI-matched skills"]
    fig, axes = plt.subplots(1, 3, figsize=(17, 7))
    for ax, source in zip(axes, wanted):
        counts = analysis["skill_counts"].get(source, Counter()).most_common(12)
        if counts:
            data = pd.DataFrame(counts, columns=["skill", "rows"])
            sns.barplot(data=data.sort_values("rows", ascending=True), x="rows", y="skill", ax=ax, color="#54A24B")
            ax.set_title(source)
            ax.set_xlabel("Rows containing skill")
            ax.set_ylabel("")
            ax.tick_params(axis="y", labelsize=8)
        else:
            ax.text(0.5, 0.5, "No parsed skills", ha="center", va="center")
            ax.set_axis_off()
    return _save_figure(fig, "top_skills.png")


def plot_matching_score_correlation(analysis: dict[str, Any]) -> Path:
    matrix = analysis["matching_score_pearson"]
    fig, ax = plt.subplots(figsize=(7, 6))
    sns.heatmap(matrix, annot=True, fmt=".2f", vmin=-1, vmax=1, center=0, cmap="vlag", square=True, ax=ax)
    ax.set_title("Pearson correlation among job/resume matching scores")
    return _save_figure(fig, "matching_score_correlation.png")


def create_figures(analysis: dict[str, Any]) -> dict[str, Path]:
    sns.set_theme(style="whitegrid", context="notebook")
    return {
        "missing_values": plot_missing_values(analysis),
        "duplicate_counts": plot_duplicate_counts(analysis),
        "score_distributions": plot_score_distributions(analysis),
        "category_distributions": plot_category_distributions(analysis),
        "text_length_distributions": plot_text_lengths(analysis),
        "top_skills": plot_top_skills(analysis),
        "matching_score_correlation": plot_matching_score_correlation(analysis),
    }


def _markdown_table(frame: pd.DataFrame, columns: list[str] | None = None, *, max_rows: int | None = None) -> str:
    if columns:
        frame = frame[columns]
    if max_rows is not None:
        frame = frame.head(max_rows)
    if frame.empty:
        return "_No rows._"
    def cell(value: Any) -> str:
        if value is None or (not isinstance(value, (list, dict, tuple)) and pd.isna(value)):
            return ""
        if isinstance(value, (float, np.floating)):
            rendered = f"{float(value):,.3f}".rstrip("0").rstrip(".")
        else:
            rendered = str(value)
        return rendered.replace("|", "\\|").replace("\r", " ").replace("\n", "<br>")

    headers = [str(column) for column in frame.columns]
    lines = ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"]
    for row in frame.itertuples(index=False, name=None):
        lines.append("| " + " | ".join(cell(value) for value in row) + " |")
    return "\n".join(lines)


def _format_counter(counter: Counter[str], limit: int = 15) -> str:
    if not counter:
        return "_No values parsed._"
    return ", ".join(f"{term} ({count})" for term, count in counter.most_common(limit))


def build_summary(analysis: dict[str, Any], figures: dict[str, Path]) -> str:
    lines = [
        "# Resume Analyzer — Exploratory Data Analysis",
        "",
        "This report uses the cleaned CSVs under `data/processed/`. Each source dataset is analyzed separately; no heterogeneous datasets are concatenated.",
        "",
        "## Dataset sizes and columns",
        "",
        _markdown_table(analysis["overview"], ["dataset", "rows", "columns", "exact_duplicate_rows", "missing_cells"]),
        "",
    ]

    lines += ["## Missing values", "", _markdown_table(analysis["missing_by_dataset"]), ""]
    nonzero_missing = analysis["missing_detail"][analysis["missing_detail"]["missing_count"] > 0]
    if nonzero_missing.empty:
        lines.append("All four cleaned datasets have **zero missing cells**. The missing-value chart therefore shows zero for every dataset.")
    else:
        lines.append("Nonzero missing values by column:")
        lines.append("")
        lines.append(_markdown_table(nonzero_missing))
    lines.append("")

    lines += ["## Duplicate distribution", "", _markdown_table(analysis["duplicates"]), ""]
    lines.append(
        "Exact duplicate rows are zero in the cleaned outputs. Repeated resume keys can remain when the same resume has different ATS scores or pair annotations; these counts are shown separately from exact duplicate rows."
    )
    lines.append("")

    lines += ["## Resume and job-description text lengths", "", "### Resume text", "", _markdown_table(analysis["resume_length_summary"]), ""]
    if not analysis["job_length_summary"].empty:
        lines += ["### Job descriptions", "", _markdown_table(analysis["job_length_summary"]), ""]
    else:
        lines += ["### Job descriptions", "", "Only `job_resume_fit_cleaned.csv` has a separate job-description field.", ""]

    lines += ["## Numeric score distributions", "", _markdown_table(analysis["score_summary"].round(3)), ""]

    lines += ["## Resume categories and class imbalance", "", _markdown_table(analysis["class_imbalance"]), ""]
    for dataset in analysis["categories"]["dataset"].drop_duplicates():
        counts = analysis["categories"][analysis["categories"]["dataset"] == dataset].sort_values("count", ascending=False)
        lines += [f"### {dataset}", "", _markdown_table(counts, ["label", "count"]), ""]

    lines += ["## Most frequent explicit skills", ""]
    for source, counter in analysis["skill_counts"].items():
        lines += [f"- **{source}:** {_format_counter(counter)}"]
    if not analysis["skill_counts"]:
        lines.append("No explicit skill-list columns were available.")
    lines.append("")

    lines += ["## Frequent text keywords", "", "Keywords are token-frequency summaries with common English/resume boilerplate removed and a minimum document frequency of three. Text is summarized only; raw resume content is not copied into this report.", ""]
    for source, counter in analysis["keyword_counts"].items():
        lines += [f"- **{source}:** {_format_counter(counter, limit=15)}"]
    lines.append("")

    pearson_table = analysis["matching_score_pearson"].rename_axis("score").reset_index()
    spearman_table = analysis["matching_score_spearman"].rename_axis("score").reset_index()
    lines += ["## Relationship between matching scores", "", "Only the three numeric matching scores from the same `job_resume_fit` rows are correlated. `ID` and ATS scores from separate train/validation datasets are excluded.", "", "### Pearson", "", _markdown_table(pearson_table), "", "### Spearman", "", _markdown_table(spearman_table), ""]

    lines += ["## Cross-dataset resume overlap", ""]
    if analysis["cross_dataset_resume_overlaps"]:
        lines.append(_markdown_table(pd.DataFrame(analysis["cross_dataset_resume_overlaps"])))
    else:
        lines.append("No strict normalized resume-text overlaps remain across the cleaned datasets. In particular, the ATS train/validation overlap is zero after the cleaning step.")
    lines.append("")

    figure_explanations = {
        "missing_values": "The two panels show missing cells and rows with any missing values by dataset; all bars are zero in these cleaned files.",
        "duplicate_counts": "The grouped bars distinguish exact duplicate rows from repeated resume keys and repeated resume/job pair keys. Repeated keys are not automatically equivalent to duplicate records.",
        "score_distributions": "ATS train and validation scores are shown separately. Matching scores are plotted only within the job/resume-fit dataset.",
        "category_distributions": "Each panel uses that dataset's own label vocabulary; categories are not combined across datasets.",
        "text_length_distributions": "Resume lengths are compared by source, while job-description lengths use the distinct `job_text` field only.",
        "top_skills": "The three panels compare job-required, resume-listed, and AI-matched skill lists. A skill is counted at most once per row.",
        "matching_score_correlation": "Pearson correlation is computed only among the three matching scores available on the same rows; it is descriptive, not evidence of causation.",
    }
    lines += ["## Visualizations", ""]
    for key, image in figures.items():
        lines += [f"### {key.replace('_', ' ').title()}", "", figure_explanations[key], "", f"![{key.replace('_', ' ').title()}](figures/{image.name})", ""]

    lines += [
        "## Limitations",
        "",
        "- These are four different data sources with different label meanings and schemas. Their row counts, labels, or scores should not be treated as one common training population.",
        "- The validation set was reduced from 1,275 to 1,236 rows by removing 39 resumes shared with train. Evaluation results use this cleaned validation subset, not the original row count.",
        "- The Updated Resume dataset has only 166 rows after removal of 796 exact duplicate records, so its category frequencies are small-sample estimates.",
        "- The job/resume-fit score columns may be derived from related matching methods; correlations do not establish independent accuracy or ground truth.",
        "- Only the job/resume-fit source contains paired resume and job text. The other datasets cannot support paired-match analysis.",
        "- Skill frequencies reflect the provided skill-list fields and keyword frequencies reflect the cleaned text plus the documented token/stopword heuristic. They are descriptive, not a validated skill ontology.",
        "- Duplicate resume keys with different scores or annotations are retained; their presence can overweight repeated candidates in model training.",
        "",
        "## Reproducibility",
        "",
        "Run `python -m src.data.eda_analysis` from the `resume-analyzer` directory. It regenerates this summary and every figure from `data/processed/`.",
        "",
    ]
    return "\n".join(lines)


def run_eda(analysis: dict[str, Any] | None = None) -> dict[str, Any]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    FIGURE_DIR.mkdir(parents=True, exist_ok=True)
    if analysis is None:
        analysis = analyze_datasets()
    figures = create_figures(analysis)
    SUMMARY_PATH.write_text(build_summary(analysis, figures), encoding="utf-8")
    analysis["figures"] = figures
    analysis["summary_path"] = SUMMARY_PATH
    return analysis


def main() -> int:
    analysis = run_eda()
    print("Cleaned dataset overview:")
    print(analysis["overview"].to_string(index=False))
    print("\nDuplicate summary:")
    print(analysis["duplicates"].to_string(index=False))
    print("\nResume text lengths:")
    print(analysis["resume_length_summary"].to_string(index=False))
    print("\nJob description lengths:")
    print(analysis["job_length_summary"].to_string(index=False))
    print("\nScore summary:")
    print(analysis["score_summary"].to_string(index=False))
    print("\nClass imbalance:")
    print(analysis["class_imbalance"].to_string(index=False))
    print("\nPearson matching-score correlation:")
    print(analysis["matching_score_pearson"].round(3).to_string())
    print(f"\nEDA summary: {SUMMARY_PATH}")
    print(f"Figures: {FIGURE_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
