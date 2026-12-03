"""Inspect the four source CSVs and write JSON and Markdown reports.

The input CSVs are read only. Sample text is shortened and contact details are
redacted before it is copied into either report.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from itertools import combinations
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from pandas.errors import EmptyDataError, ParserError


PROJECT_ROOT = Path(__file__).resolve().parents[2]
RAW_DATA_DIR = PROJECT_ROOT / "data" / "raw"
REPORTS_DIR = PROJECT_ROOT / "reports"
JSON_REPORT = REPORTS_DIR / "dataset_inspection.json"
MARKDOWN_REPORT = REPORTS_DIR / "dataset_inspection.md"
DATASET_FILES = (
    "train.csv",
    "validation.csv",
    "job_resume_fit.csv",
    "UpdatedResumeDataSet.csv",
)

TEXT_NAME_HINTS = (
    "resume",
    "cvtext",
    "description",
    "content",
    "summary",
    "experience",
    "skills",
    "qualification",
    "jobposting",
)
TARGET_NAME_HINTS = ("label", "target", "class", "category", "outcome", "fitlabel", "matchlabel")
SCORE_NAME_HINTS = ("score", "rating", "percent", "pct", "similarity", "probability", "confidence")
EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
PHONE_RE = re.compile(r"(?<!\w)(?:\+?\d[\d().\-\s]{7,}\d)(?!\w)")
CONTACT_LINE_RE = re.compile(r"(?im)^.{0,100}\b(?:email|e-mail|phone|mobile|contact|address)\b[^\n]*")


def json_value(value: Any) -> Any:
    """Convert pandas/numpy values to strict JSON-compatible values."""
    if value is None or value is pd.NA:
        return None
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        number = float(value)
        return round(number, 6) if math.isfinite(number) else None
    if isinstance(value, (np.ndarray,)):
        return [json_value(item) for item in value.tolist()]
    if isinstance(value, (pd.Timestamp, datetime)):
        return value.isoformat()
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, str):
        return value
    try:
        missing = pd.isna(value)
        if isinstance(missing, (bool, np.bool_)) and missing:
            return None
    except (TypeError, ValueError):
        pass
    return str(value)


def normalized_name(name: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(name).casefold())


def is_id_column(name: str) -> bool:
    normalized = normalized_name(name)
    return normalized == "id" or normalized.endswith("id") or normalized.endswith("key")


def normalize_resume_text(value: Any) -> str:
    if value is None or pd.isna(value):
        return ""
    text = unicodedata.normalize("NFKC", str(value)).casefold()
    return " ".join(re.findall(r"[a-z0-9]+", text))


def digest_text(value: Any) -> str | None:
    normalized = normalize_resume_text(value)
    if not normalized:
        return None
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def read_csv_safely(path: Path) -> tuple[pd.DataFrame, str]:
    """Try common text encodings, but never skip malformed rows."""
    last_decode_error: UnicodeDecodeError | None = None
    for encoding in ("utf-8-sig", "utf-8", "cp1252"):
        try:
            return (
                pd.read_csv(path, encoding=encoding, low_memory=False, on_bad_lines="error"),
                encoding,
            )
        except UnicodeDecodeError as exc:
            last_decode_error = exc
        except (ParserError, EmptyDataError):
            raise
    if last_decode_error is not None:
        raise last_decode_error
    raise ValueError("Could not read CSV with supported encodings")


def missing_mask(series: pd.Series) -> pd.Series:
    mask = series.isna()
    if pd.api.types.is_object_dtype(series.dtype) or pd.api.types.is_string_dtype(series.dtype):
        text = series.astype("string")
        mask = mask | text.str.strip().eq("").fillna(False)
    return mask


def string_series(series: pd.Series) -> pd.Series:
    return series[~missing_mask(series)].astype(str)


def text_columns_for(df: pd.DataFrame) -> list[str]:
    columns: list[str] = []
    for column in df.columns:
        series = df[column]
        if not (pd.api.types.is_object_dtype(series.dtype) or pd.api.types.is_string_dtype(series.dtype)):
            continue
        name = normalized_name(column)
        values = string_series(series)
        if values.empty:
            continue
        lengths = values.str.len()
        if any(hint in name for hint in TEXT_NAME_HINTS) or float(lengths.mean()) >= 100:
            columns.append(str(column))
    return columns


def categorical_columns_for(df: pd.DataFrame, text_columns: set[str]) -> list[str]:
    categories: list[str] = []
    row_count = len(df)
    unique_limit = min(200, max(20, int(math.sqrt(max(row_count, 1)) * 2)))
    for column in df.columns:
        name = str(column)
        series = df[column]
        if name in text_columns or is_id_column(name):
            continue
        is_cat_type = (
            pd.api.types.is_object_dtype(series.dtype)
            or pd.api.types.is_string_dtype(series.dtype)
            or isinstance(series.dtype, pd.CategoricalDtype)
            or pd.api.types.is_bool_dtype(series.dtype)
        )
        if not is_cat_type:
            continue
        values = series[~missing_mask(series)]
        unique_count = int(values.nunique(dropna=True))
        if unique_count <= unique_limit:
            categories.append(name)
    return categories


def describe_text_columns(df: pd.DataFrame, columns: list[str]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for column in columns:
        values = string_series(df[column])
        char_lengths = values.str.len().astype("int64")
        word_lengths = values.str.split().str.len().astype("int64")
        result[column] = {
            "non_missing_text_count": int(len(values)),
            "characters": {
                "min": int(char_lengths.min()),
                "mean": round(float(char_lengths.mean()), 3),
                "median": round(float(char_lengths.median()), 3),
                "p90": round(float(char_lengths.quantile(0.90)), 3),
                "p95": round(float(char_lengths.quantile(0.95)), 3),
                "max": int(char_lengths.max()),
            },
            "words": {
                "min": int(word_lengths.min()),
                "mean": round(float(word_lengths.mean()), 3),
                "median": round(float(word_lengths.median()), 3),
                "p90": round(float(word_lengths.quantile(0.90)), 3),
                "p95": round(float(word_lengths.quantile(0.95)), 3),
                "max": int(word_lengths.max()),
            },
        }
    return result


def categorical_summary(df: pd.DataFrame, columns: list[str]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for column in columns:
        values = df[column][~missing_mask(df[column])]
        counts = values.astype(str).value_counts(dropna=True)
        name = normalized_name(column)
        result[column] = {
            "unique_count": int(values.nunique(dropna=True)),
            "unique_values": [json_value(value) for value in counts.index.tolist()],
            "value_counts": {str(key): int(value) for key, value in counts.items()},
            "is_target_candidate": any(hint in name for hint in TARGET_NAME_HINTS),
        }
    return result


def class_imbalance_summary(categorical: dict[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for column, info in categorical.items():
        counts = info["value_counts"]
        positives = [count for count in counts.values() if count > 0]
        if not positives:
            continue
        high, low = max(positives), min(positives)
        ratio = round(high / low, 4) if low else None
        if len(positives) == 1:
            balance = "single_class"
        elif ratio is not None and ratio > 3:
            balance = "severe_imbalance"
        elif ratio is not None and ratio > 1.5:
            balance = "moderate_imbalance"
        else:
            balance = "approximately_balanced"
        result[column] = {
            "class_count": len(positives),
            "majority_to_minority_ratio": ratio,
            "assessment": balance,
            "is_target_candidate": info["is_target_candidate"],
            "counts": counts,
        }
    return result


def numeric_summary(df: pd.DataFrame) -> dict[str, Any]:
    result: dict[str, Any] = {}
    numeric = df.select_dtypes(include=[np.number])
    for column in numeric.columns:
        stats = numeric[column].describe(percentiles=[0.25, 0.5, 0.75])
        result[str(column)] = {str(key): json_value(value) for key, value in stats.items()}
    return result


def suspicious_scores(df: pd.DataFrame) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for column in df.columns:
        name = normalized_name(column)
        if not any(hint in name for hint in SCORE_NAME_HINTS):
            continue

        original = df[column]
        source = original.astype("string").str.strip().str.replace("%", "", regex=False)
        converted = pd.to_numeric(source, errors="coerce")
        nonempty = ~missing_mask(original)
        parse_failures = int((nonempty & converted.isna()).sum())
        numeric_values = converted.dropna().astype(float)
        if numeric_values.empty:
            findings.append(
                {
                    "column": str(column),
                    "numeric_values": 0,
                    "non_numeric_non_missing_values": parse_failures,
                    "assessment": "not_numeric_or_no_values",
                    "flags": [],
                }
            )
            continue

        finite = numeric_values[np.isfinite(numeric_values)]
        flags: list[str] = []
        minimum = float(finite.min()) if not finite.empty else None
        maximum = float(finite.max()) if not finite.empty else None
        if parse_failures:
            flags.append("non_numeric_values_in_score_like_column")
        if len(finite) != len(numeric_values):
            flags.append("non_finite_values")
        if minimum is not None and minimum < 0:
            flags.append("negative_score_values")
        if maximum is not None and maximum > 100:
            flags.append("values_above_100")
        if any(hint in name for hint in ("similarity", "probability", "confidence")):
            if maximum is not None and maximum > 1 and maximum <= 100:
                flags.append("above_1_check_if_percentage_scale_is_intended")
        if len(finite) and finite.nunique() <= 1:
            flags.append("constant_score_column")

        findings.append(
            {
                "column": str(column),
                "numeric_values": int(len(numeric_values)),
                "non_numeric_non_missing_values": parse_failures,
                "min": json_value(minimum),
                "max": json_value(maximum),
                "mean": json_value(finite.mean()) if not finite.empty else None,
                "assessment": "suspicious" if flags else "within_common_score_ranges",
                "flags": flags,
            }
        )
    return findings


def redact_text(value: str) -> str:
    text = EMAIL_RE.sub("[REDACTED_EMAIL]", value)
    text = PHONE_RE.sub("[REDACTED_PHONE]", text)
    text = CONTACT_LINE_RE.sub("[REDACTED_CONTACT_LINE]", text)
    return text


def sample_cell(column: str, value: Any, text_columns: set[str]) -> Any:
    if json_value(value) is None:
        return None
    name = normalized_name(column)
    if any(term in name for term in ("email", "phone", "mobile", "contact", "address")):
        return "[REDACTED]"
    if isinstance(value, str):
        text = redact_text(value)
        if column in text_columns or len(text) > 240:
            text = text[:240]
            if len(value) > 240:
                text += "…[truncated]"
        return text
    return json_value(value)


def sample_records(df: pd.DataFrame, text_columns: set[str]) -> list[dict[str, Any]]:
    samples: list[dict[str, Any]] = []
    for position, (_, row) in enumerate(df.head(3).iterrows(), start=2):
        samples.append(
            {
                "csv_record_number_including_header": position,
                "values": {
                    str(column): sample_cell(str(column), row[column], text_columns)
                    for column in df.columns
                },
            }
        )
    return samples


def find_resume_text_columns(df: pd.DataFrame, text_columns: set[str]) -> list[str]:
    matches = []
    for column in df.columns:
        name = normalized_name(column)
        if ("resume" in name or name.startswith("cvtext") or name == "cv") and not is_id_column(str(column)):
            if column in text_columns or pd.api.types.is_object_dtype(df[column].dtype):
                matches.append(str(column))
    if matches:
        return matches

    # Some resume-fit exports label the resume body only as `text`. When a
    # dataset has no explicit resume column, use its non-job long-text field(s)
    # as resume candidates so train/validation splits can be compared too.
    job_columns = set(find_job_text_columns(df, text_columns))
    candidates = [column for column in text_columns if column not in job_columns]
    generic_text = [column for column in candidates if normalized_name(column) in {"text", "document", "documenttext"}]
    if generic_text:
        return generic_text
    return candidates if len(candidates) == 1 else []


def find_job_text_columns(df: pd.DataFrame, text_columns: set[str]) -> list[str]:
    matches = []
    for column in df.columns:
        name = normalized_name(column)
        if any(term in name for term in ("jobdescription", "jobtext", "jobposting", "jobtitle", "jobrole", "job")):
            if not is_id_column(str(column)) and (
                column in text_columns or pd.api.types.is_object_dtype(df[column].dtype)
            ):
                matches.append(str(column))
    return matches


def find_id_column(df: pd.DataFrame, subject: str) -> str | None:
    terms = ("resume", "cv", "candidate") if subject == "resume" else ("job", "posting", "vacancy")
    for column in df.columns:
        name = normalized_name(column)
        if any(term in name for term in terms) and (name.endswith("id") or name.endswith("key")):
            return str(column)
    return None


def row_number(index: Any, position: int) -> int:
    try:
        return int(index) + 2
    except (TypeError, ValueError):
        return position + 2


def analyze_resume_and_pair_keys(
    dataset_name: str,
    df: pd.DataFrame,
    text_columns: set[str],
) -> tuple[dict[str, list[int]], dict[str, list[int]], dict[str, Any]]:
    resume_columns = find_resume_text_columns(df, text_columns)
    job_columns = find_job_text_columns(df, text_columns)
    resume_hash_rows: dict[str, list[int]] = defaultdict(list)
    pair_hash_rows: dict[str, list[int]] = defaultdict(list)
    resume_id_col = find_id_column(df, "resume")
    job_id_col = find_id_column(df, "job")
    pair_method: str | None = None

    for position, (index, row) in enumerate(df.iterrows()):
        csv_row = row_number(index, position)
        resume_digest: str | None = None
        if resume_columns:
            resume_digest = digest_text(row[resume_columns[0]])
            if resume_digest:
                resume_hash_rows[resume_digest].append(csv_row)

        pair_key: str | None = None
        if resume_id_col and job_id_col:
            resume_id = normalize_resume_text(row[resume_id_col])
            job_id = normalize_resume_text(row[job_id_col])
            if resume_id and job_id:
                pair_key = f"id:{resume_id}|{job_id}"
                pair_method = "normalized resume/job identifier pair"
        elif resume_columns and job_columns:
            resume_digest = resume_digest or digest_text(row[resume_columns[0]])
            job_digest = digest_text(row[job_columns[0]])
            if resume_digest and job_digest:
                pair_key = f"text:{resume_digest}|{job_digest}"
                pair_method = "normalized resume/job text pair"
        if pair_key:
            pair_hash_rows[pair_key].append(csv_row)

    metadata = {
        "resume_text_columns_used": resume_columns,
        "job_text_columns_used": job_columns,
        "resume_id_column_used": resume_id_col,
        "job_id_column_used": job_id_col,
        "pair_key_method": pair_method,
        "resume_rows_hashed": sum(len(rows) for rows in resume_hash_rows.values()),
        "pair_rows_hashed": sum(len(rows) for rows in pair_hash_rows.values()),
    }
    return dict(resume_hash_rows), dict(pair_hash_rows), metadata


def cross_dataset_overlaps(index: dict[str, dict[str, list[int]]]) -> list[dict[str, Any]]:
    overlaps: list[dict[str, Any]] = []
    for left, right in combinations(sorted(index), 2):
        shared = sorted(set(index[left]).intersection(index[right]))
        if not shared:
            continue
        row_pair_count = sum(len(index[left][key]) * len(index[right][key]) for key in shared)
        examples: list[dict[str, Any]] = []
        for key in shared:
            for left_row in index[left][key]:
                for right_row in index[right][key]:
                    examples.append({left: left_row, right: right_row})
                    if len(examples) >= 20:
                        break
                if len(examples) >= 20:
                    break
            if len(examples) >= 20:
                break
        overlaps.append(
            {
                "dataset_a": left,
                "dataset_b": right,
                "unique_matching_keys": len(shared),
                "matching_row_pair_count": row_pair_count,
                "examples_csv_record_numbers_including_header": examples,
            }
        )
    return overlaps


def within_dataset_pair_duplicates(index: dict[str, dict[str, list[int]]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for dataset, keys in index.items():
        duplicated = [(key, rows) for key, rows in keys.items() if len(rows) > 1]
        result[dataset] = {
            "duplicate_pair_keys": len(duplicated),
            "extra_duplicate_rows": sum(len(rows) - 1 for _, rows in duplicated),
            "examples_csv_record_numbers_including_header": [rows for _, rows in duplicated[:20]],
        }
    return result


def analyze_dataset(path: Path) -> tuple[dict[str, Any], dict[str, list[int]], dict[str, list[int]]]:
    if not path.is_file():
        raise FileNotFoundError(f"Required dataset not found: {path}")
    df, encoding = read_csv_safely(path)
    if df.empty and len(df.columns) == 0:
        raise EmptyDataError("CSV has no header or records")

    text_columns = text_columns_for(df)
    categorical_columns = categorical_columns_for(df, set(text_columns))
    missing: dict[str, Any] = {}
    for column in df.columns:
        count = int(missing_mask(df[column]).sum())
        missing[str(column)] = {
            "count": count,
            "percentage": round((count / len(df) * 100), 4) if len(df) else 0.0,
        }

    categorical = categorical_summary(df, categorical_columns)
    resume_index, pair_index, overlap_metadata = analyze_resume_and_pair_keys(
        path.name, df, set(text_columns)
    )

    report = {
        "status": "ok",
        "file": path.name,
        "encoding": encoding,
        "actual_rows": int(df.shape[0]),
        "actual_columns": int(df.shape[1]),
        "column_names": [str(column) for column in df.columns],
        "data_types": {str(column): str(dtype) for column, dtype in df.dtypes.items()},
        "missing_values_by_column": missing,
        "exact_duplicate_rows": int(df.duplicated(keep="first").sum()),
        "categorical_columns": categorical,
        "numeric_descriptive_statistics": numeric_summary(df),
        "text_column_length_statistics": describe_text_columns(df, text_columns),
        "class_imbalance": class_imbalance_summary(categorical),
        "suspicious_or_invalid_scores": suspicious_scores(df),
        "sample_records_redacted_and_truncated": sample_records(df, set(text_columns)),
        "overlap_detection_columns": overlap_metadata,
    }
    return report, resume_index, pair_index


def markdown_escape(value: Any) -> str:
    return str(value).replace("|", "\\|").replace("\n", " ")


def make_markdown(report: dict[str, Any]) -> str:
    lines = [
        "# Resume Analyzer — Dataset Inspection",
        "",
        f"Generated: {report['generated_at_utc']}",
        "",
        "> Sample records are deterministic first-three-row previews. Contact details are redacted and long text is truncated.",
        "> All CSVs were read only; this report does not modify source files.",
        "",
        "## Dataset overview",
        "",
        "| File | Status | Actual rows | Actual columns | Exact duplicate rows |",
        "|---|---:|---:|---:|---:|",
    ]
    for name, dataset in report["datasets"].items():
        if dataset["status"] == "ok":
            lines.append(
                f"| {name} | ok | {dataset['actual_rows']} | {dataset['actual_columns']} | {dataset['exact_duplicate_rows']} |"
            )
        else:
            lines.append(f"| {name} | ERROR | — | — | — |")

    for name, dataset in report["datasets"].items():
        lines += ["", f"## {name}", ""]
        if dataset["status"] != "ok":
            lines += [f"**Problem:** `{markdown_escape(dataset['error'])}`", ""]
            continue
        lines += [
            f"- Actual dimensions: **{dataset['actual_rows']} rows × {dataset['actual_columns']} columns**",
            f"- Encoding used: `{dataset['encoding']}`",
            f"- Exact duplicate rows after the first copy: **{dataset['exact_duplicate_rows']}**",
            f"- Columns: {', '.join(f'`{markdown_escape(col)}`' for col in dataset['column_names'])}",
            "",
            "### Data types and missing values",
            "",
            "| Column | dtype | Missing | Missing % |",
            "|---|---|---:|---:|",
        ]
        for column in dataset["column_names"]:
            missing = dataset["missing_values_by_column"][column]
            dtype = dataset["data_types"][column]
            lines.append(
                f"| {markdown_escape(column)} | `{dtype}` | {missing['count']} | {missing['percentage']}% |"
            )

        lines += ["", "### Categorical columns and values", ""]
        if dataset["categorical_columns"]:
            for column, info in dataset["categorical_columns"].items():
                values = json.dumps(info["unique_values"], ensure_ascii=False)
                lines.append(f"- **{markdown_escape(column)}** ({info['unique_count']} unique): `{values}`")
        else:
            lines.append("No low-cardinality categorical columns were detected by the heuristic.")

        lines += ["", "### Numeric descriptive statistics", ""]
        numeric = dataset["numeric_descriptive_statistics"]
        if numeric:
            lines += ["| Column | count | mean | std | min | 25% | 50% | 75% | max |", "|---|---:|---:|---:|---:|---:|---:|---:|---:|"]
            for column, stats in numeric.items():
                lines.append(
                    "| " + markdown_escape(column) + " | "
                    + " | ".join(str(stats.get(key)) for key in ("count", "mean", "std", "min", "25%", "50%", "75%", "max"))
                    + " |"
                )
        else:
            lines.append("No numeric columns detected.")

        lines += ["", "### Text column length statistics", ""]
        text_stats = dataset["text_column_length_statistics"]
        if text_stats:
            lines += ["| Column | Texts | Chars median / p95 / max | Words median / p95 / max |", "|---|---:|---:|---:|"]
            for column, stats in text_stats.items():
                chars, words = stats["characters"], stats["words"]
                lines.append(
                    f"| {markdown_escape(column)} | {stats['non_missing_text_count']} | "
                    f"{chars['median']} / {chars['p95']} / {chars['max']} | "
                    f"{words['median']} / {words['p95']} / {words['max']} |"
                )
        else:
            lines.append("No text columns detected by the heuristic.")

        lines += ["", "### Class balance", ""]
        balance = dataset["class_imbalance"]
        if balance:
            for column, info in balance.items():
                tag = "target-like" if info["is_target_candidate"] else "categorical"
                lines.append(
                    f"- **{markdown_escape(column)}** ({tag}): {info['assessment']}; "
                    f"majority/minority ratio={info['majority_to_minority_ratio']}; counts={json.dumps(info['counts'], ensure_ascii=False)}"
                )
        else:
            lines.append("No categorical class distributions detected.")

        lines += ["", "### Suspicious or invalid score-like columns", ""]
        score_findings = dataset["suspicious_or_invalid_scores"]
        if score_findings:
            for item in score_findings:
                lines.append(
                    f"- **{markdown_escape(item['column'])}**: {item['assessment']}; "
                    f"range={item.get('min')}..{item.get('max')}; flags={', '.join(item['flags']) or 'none'}"
                )
        else:
            lines.append("No score-like columns detected.")

        lines += ["", "### Three sample records (redacted/truncated)", "", "```json", json.dumps(dataset["sample_records_redacted_and_truncated"], ensure_ascii=False, indent=2), "```", ""]

    lines += ["", "## Cross-dataset resume duplicates", ""]
    resume_overlaps = report["cross_dataset_resume_overlaps"]
    if resume_overlaps:
        for item in resume_overlaps:
            lines.append(
                f"- **{item['dataset_a']} ↔ {item['dataset_b']}**: "
                f"{item['unique_matching_keys']} unique normalized resume texts match "
                f"({item['matching_row_pair_count']} row-pair matches)."
            )
    else:
        lines.append("No exact normalized resume-text overlaps were detected across readable datasets.")

    lines += ["", "## Resume/job pair overlaps", ""]
    pair_overlaps = report["cross_dataset_resume_job_pair_overlaps"]
    if pair_overlaps:
        for item in pair_overlaps:
            lines.append(
                f"- **{item['dataset_a']} ↔ {item['dataset_b']}**: "
                f"{item['unique_matching_keys']} unique pair keys match "
                f"({item['matching_row_pair_count']} row-pair matches; {item['method']})."
            )
    else:
        lines.append("No exact normalized resume/job pair overlaps were detected across readable datasets.")
    for name, detail in report["within_dataset_resume_job_pair_duplicates"].items():
        if detail["duplicate_pair_keys"]:
            lines.append(
                f"- Within **{name}**: {detail['duplicate_pair_keys']} pair keys repeat "
                f"({detail['extra_duplicate_rows']} extra rows)."
            )

    lines += ["", "## Read errors", ""]
    if report["errors"]:
        for error in report["errors"]:
            lines.append(f"- **{error['file']}**: `{markdown_escape(error['error'])}`")
    else:
        lines.append("None. All four required CSV files were read successfully.")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    datasets: dict[str, Any] = {}
    errors: list[dict[str, str]] = []
    resume_indexes: dict[str, dict[str, list[int]]] = {}
    pair_indexes: dict[str, dict[str, list[int]]] = {}
    pair_methods: dict[str, str] = {}

    for file_name in DATASET_FILES:
        path = RAW_DATA_DIR / file_name
        try:
            dataset, resume_index, pair_index = analyze_dataset(path)
            datasets[file_name] = dataset
            resume_indexes[file_name] = resume_index
            pair_indexes[file_name] = pair_index
            method = dataset["overlap_detection_columns"].get("pair_key_method")
            if method:
                pair_methods[file_name] = method
            print(
                f"{file_name}: {dataset['actual_rows']} rows x {dataset['actual_columns']} columns; "
                f"exact duplicate rows={dataset['exact_duplicate_rows']}"
            )
        except Exception as exc:  # Record each failed file and continue inspecting the others.
            error = f"{type(exc).__name__}: {exc}"
            datasets[file_name] = {"status": "error", "file": file_name, "error": error}
            errors.append({"file": file_name, "error": error})
            print(f"ERROR {file_name}: {error}")

    resume_overlaps = cross_dataset_overlaps(resume_indexes)
    pair_overlaps = cross_dataset_overlaps(pair_indexes)
    for item in pair_overlaps:
        item["method"] = pair_methods.get(item["dataset_a"], pair_methods.get(item["dataset_b"], "normalized pair key"))

    report: dict[str, Any] = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "raw_data_directory": str(RAW_DATA_DIR),
        "reports_are_redacted": True,
        "raw_csvs_modified": False,
        "required_files": list(DATASET_FILES),
        "datasets": datasets,
        "cross_dataset_resume_overlaps": resume_overlaps,
        "cross_dataset_resume_job_pair_overlaps": pair_overlaps,
        "within_dataset_resume_job_pair_duplicates": within_dataset_pair_duplicates(pair_indexes),
        "errors": errors,
    }

    JSON_REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    MARKDOWN_REPORT.write_text(make_markdown(report), encoding="utf-8")
    print(f"\nJSON report: {JSON_REPORT}")
    print(f"Markdown report: {MARKDOWN_REPORT}")
    print(f"Read errors: {len(errors)}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
