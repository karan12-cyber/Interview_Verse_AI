"""Clean all four resume-analysis CSVs into separate processed outputs."""

from __future__ import annotations

import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from itertools import combinations
from pathlib import Path
from typing import Any

import pandas as pd
from pandas.errors import EmptyDataError, ParserError

from src.preprocessing.cleaning import (
    add_preserved_label_columns,
    csv_record_numbers,
    duplicate_key_groups,
    missing_counts,
    missing_mask,
    normalize_string_columns,
    normalized_text_key,
    punctuation_insensitive_text_key,
    safe_deduplicate_by_key,
    text_key_series,
    validate_score_columns,
)


PROJECT_ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = PROJECT_ROOT / "data" / "raw"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
REPORTS_DIR = PROJECT_ROOT / "reports"
JSON_REPORT = REPORTS_DIR / "cleaning_report.json"
MARKDOWN_REPORT = REPORTS_DIR / "cleaning_report.md"

DATASET_CONFIGS: dict[str, dict[str, Any]] = {
    "train.csv": {
        "label_column": "original_label",
        "required_columns": ["text", "original_label"],
        "resume_column": "text",
        "expected_labels": ["No Fit", "Potential Fit", "Good Fit"],
        "split": "train",
    },
    "validation.csv": {
        "label_column": "original_label",
        "required_columns": ["text", "original_label"],
        "resume_column": "text",
        "expected_labels": ["No Fit", "Potential Fit", "Good Fit"],
        "split": "validation",
    },
    "job_resume_fit.csv": {
        "label_column": "category",
        "required_columns": ["resume_text", "job_text", "category"],
        "resume_column": "resume_text",
        "job_column": "job_text",
        "expected_labels": None,
        "split": None,
    },
    "UpdatedResumeDataSet.csv": {
        "label_column": "Category",
        "required_columns": ["Resume", "Category"],
        "resume_column": "Resume",
        "expected_labels": None,
        "split": None,
    },
}


def read_csv_safely(path: Path) -> tuple[pd.DataFrame, str]:
    """Try common encodings; parser errors are surfaced, never skipped."""
    decode_error: UnicodeDecodeError | None = None
    for encoding in ("utf-8-sig", "utf-8", "cp1252"):
        try:
            return pd.read_csv(path, encoding=encoding, low_memory=False, on_bad_lines="error"), encoding
        except UnicodeDecodeError as exc:
            decode_error = exc
        except (ParserError, EmptyDataError):
            raise
    if decode_error is not None:
        raise decode_error
    raise ValueError("Unable to decode CSV with utf-8-sig, utf-8, or cp1252")


def index_text_keys(series: pd.Series) -> dict[str, list[int]]:
    result: dict[str, list[int]] = defaultdict(list)
    keys = text_key_series(series)
    for index, key in keys.items():
        if key:
            result[str(key)].append(int(index) + 2)
    return dict(result)


def index_possible_text_keys(series: pd.Series) -> dict[str, list[int]]:
    result: dict[str, list[int]] = defaultdict(list)
    for index, value in series.items():
        key = punctuation_insensitive_text_key(value)
        if key:
            result[key].append(int(index) + 2)
    return dict(result)


def duplicate_group_summary(keys: pd.Series, example_limit: int = 20) -> dict[str, Any]:
    groups = duplicate_key_groups(keys)
    return {
        "groups_detected": len(groups),
        "extra_rows_detected": sum(len(indexes) - 1 for indexes in groups.values()),
        "examples_csv_record_numbers_including_header": [
            [int(index) + 2 for index in indexes[:10]] for indexes in list(groups.values())[:example_limit]
        ],
        "used_for_automatic_removal": False,
    }


def pair_key_series(frame: pd.DataFrame, resume_column: str, job_column: str | None) -> pd.Series | None:
    if not job_column or resume_column not in frame.columns or job_column not in frame.columns:
        return None

    resume_keys = frame[resume_column].map(normalized_text_key)
    job_keys = frame[job_column].map(normalized_text_key)
    valid = resume_keys.notna() & job_keys.notna()
    result = pd.Series(pd.NA, index=frame.index, dtype="object")
    result.loc[valid] = resume_keys.loc[valid] + ":" + job_keys.loc[valid]
    return result


def cross_dataset_overlap_report(indexes: dict[str, dict[str, list[int]]]) -> list[dict[str, Any]]:
    overlaps: list[dict[str, Any]] = []
    for left, right in combinations(sorted(indexes), 2):
        shared = sorted(set(indexes[left]).intersection(indexes[right]))
        if not shared:
            continue
        row_pair_count = sum(len(indexes[left][key]) * len(indexes[right][key]) for key in shared)
        examples = []
        for key in shared:
            for left_row in indexes[left][key]:
                for right_row in indexes[right][key]:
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
                "unique_matching_resume_keys": len(shared),
                "matching_row_pair_count": row_pair_count,
                "example_csv_record_numbers_including_header": examples,
            }
        )
    return overlaps


def score_like_columns(frame: pd.DataFrame) -> list[str]:
    hints = ("score", "rating", "percent", "pct", "similarity", "probability", "confidence")
    columns = []
    for column in frame.columns:
        name = re.sub(r"[^a-z0-9]+", "", str(column).casefold())
        if any(hint in name for hint in hints):
            columns.append(str(column))
    return columns


def label_validation(frame: pd.DataFrame, config: dict[str, Any]) -> dict[str, Any]:
    values = frame["label_clean"].dropna().astype(str)
    counts = {str(key): int(value) for key, value in values.value_counts().items()}
    expected = config.get("expected_labels")
    if expected is None:
        return {
            "source_column": config["label_column"],
            "preserved_source_column": "original_label",
            "clean_column": "label_clean",
            "validation_mode": "non-empty labels retained; source vocabulary recorded because no external whitelist is defined",
            "observed_label_count": len(counts),
            "observed_counts": counts,
            "unrecognized_values_retained": {},
            "missing_labels_in_final_rows": int(missing_mask(frame["label_clean"]).sum()),
        }

    expected_set = set(expected)
    unknown = {key: value for key, value in counts.items() if key not in expected_set}
    return {
        "source_column": config["label_column"],
        "preserved_source_column": "original_label",
        "clean_column": "label_clean",
        "validation_mode": "checked against observed ATS classes; unknown values are preserved and reported",
        "expected_values": expected,
        "observed_label_count": len(counts),
        "observed_counts": counts,
        "unrecognized_values_retained": unknown,
        "missing_labels_in_final_rows": int(missing_mask(frame["label_clean"]).sum()),
    }


def prepare_dataset(
    file_name: str,
    config: dict[str, Any],
) -> tuple[pd.DataFrame, dict[str, Any], dict[str, list[int]], dict[str, list[int]], dict[str, list[int]]]:
    path = RAW_DIR / file_name
    if not path.is_file():
        raise FileNotFoundError(f"Required raw dataset does not exist: {path}")

    raw, encoding = read_csv_safely(path)
    original_rows = len(raw)
    required = config["required_columns"]
    missing_schema = [column for column in required if column not in raw.columns]
    if missing_schema:
        raise ValueError(f"Required columns missing: {missing_schema}; found {list(raw.columns)}")

    missing_before = missing_counts(raw)
    frame, label_columns = add_preserved_label_columns(raw, config["label_column"])
    frame, normalization_changes = normalize_string_columns(frame, preserve_columns={"original_label"})

    resume_column = config["resume_column"]
    raw_resume_index = index_text_keys(frame[resume_column])
    raw_possible_resume_index = index_possible_text_keys(frame[resume_column])
    raw_pair_keys = pair_key_series(frame, resume_column, config.get("job_column"))
    raw_pair_index: dict[str, list[int]] = defaultdict(list)
    if raw_pair_keys is not None:
        for index, key in raw_pair_keys.items():
            if isinstance(key, str) and key:
                raw_pair_index[str(key)].append(int(index) + 2)

    required_missing_by_column = {
        column: int(missing_mask(frame[column]).sum()) for column in required
    }
    missing_required_mask = pd.Series(False, index=frame.index)
    for column in required:
        missing_required_mask |= missing_mask(frame[column])
    missing_required_indexes = frame.index[missing_required_mask].tolist()
    frame = frame.loc[~missing_required_mask].copy()

    frame, score_report = validate_score_columns(frame)

    exact_duplicate_mask = frame.duplicated(keep="first")
    exact_duplicate_indexes = frame.index[exact_duplicate_mask].tolist()
    frame = frame.loc[~exact_duplicate_mask].copy()

    score_columns = score_like_columns(frame)
    compare_resume_columns = [
        str(column)
        for column in frame.columns
        if str(column) != resume_column
        and not re.sub(r"[^a-z0-9]+", "", str(column).casefold()).endswith(("id", "key"))
    ]
    frame, resume_duplicates = safe_deduplicate_by_key(
        frame,
        text_key_series(frame[resume_column]),
        compare_columns=compare_resume_columns,
        score_columns=score_columns,
    )

    pair_duplicates: dict[str, Any] = {
        "duplicate_groups_detected": 0,
        "extra_rows_detected": 0,
        "rows_removed_as_safe_duplicates": 0,
        "conflicting_groups_retained": 0,
        "label_conflict_groups_retained": 0,
        "score_conflict_groups_retained": 0,
        "examples": [],
        "pair_columns": [resume_column, config.get("job_column")],
    }
    job_column = config.get("job_column")
    if job_column:
        pair_keys = pair_key_series(frame, resume_column, job_column)
        compare_pair_columns = [
            str(column)
            for column in frame.columns
            if str(column) not in {resume_column, job_column}
            and not re.sub(r"[^a-z0-9]+", "", str(column).casefold()).endswith(("id", "key"))
        ]
        frame, pair_duplicates = safe_deduplicate_by_key(
            frame,
            pair_keys,
            compare_columns=compare_pair_columns,
            score_columns=score_columns,
        )
        pair_duplicates["pair_columns"] = [resume_column, job_column]

    observed_labels = frame["label_clean"].dropna().astype(str)
    expected = config.get("expected_labels")
    label_counts = observed_labels.value_counts()
    unknown_labels = (
        {str(label): int(count) for label, count in label_counts.items() if label not in set(expected)}
        if expected is not None
        else {}
    )

    removed_before_split = original_rows - len(frame)
    report: dict[str, Any] = {
        "status": "prepared",
        "input_file": file_name,
        "output_file": f"{Path(file_name).stem}_cleaned.csv",
        "encoding_used": encoding,
        "original_rows": original_rows,
        "rows_removed": removed_before_split,
        "row_removal_breakdown": {
            "rows_with_missing_required_fields": len(missing_required_indexes),
            "exact_duplicate_records": len(exact_duplicate_indexes),
            "safe_duplicate_resume_records": resume_duplicates["rows_removed_as_safe_duplicates"],
            "safe_duplicate_resume_job_pairs": pair_duplicates["rows_removed_as_safe_duplicates"],
            "train_validation_leakage": 0,
        },
        "duplicate_analysis": {
            "exact_duplicate_rows_detected_and_removed": len(exact_duplicate_indexes),
            "resume_duplicates_after_exact_deduplication": resume_duplicates,
            "possible_resume_duplicates_punctuation_insensitive": duplicate_group_summary(
                frame[resume_column].map(punctuation_insensitive_text_key)
            ),
            "resume_job_pair_duplicates_after_exact_deduplication": pair_duplicates,
            "validation_rows_removed_for_train_overlap": 0,
        },
        "missing_values": {
            "before_cleaning": missing_before,
            "required_field_missing_counts": required_missing_by_column,
            "rows_removed_for_missing_required_fields": len(missing_required_indexes),
            "missing_values_after_cleaning": missing_counts(frame),
            "imputation_performed": False,
        },
        "text_normalization": {
            "normalized_values_changed_by_column": normalization_changes,
            "case_preserved": True,
            "punctuation_preserved": True,
            "technical_terms_and_skills_rewritten": False,
        },
        "resume_job_text_columns_kept_separate": {
            "resume_column": resume_column,
            "job_description_column": config.get("job_column"),
        },
        "label_validation": {
            **label_validation(frame, config),
            "unrecognized_values_retained": unknown_labels,
        },
        "score_validation": score_report,
        "original_columns": [str(column) for column in raw.columns],
        "final_rows_before_split_leakage_removal": len(frame),
        "final_rows": len(frame),
        "final_columns": [str(column) for column in frame.columns],
        "final_column_count": len(frame.columns),
        "cleaning_decisions": [
            "Inputs are read only; cleaned output is written to data/processed/.",
            "Unicode is normalized to NFC, control/zero-width artifacts are removed, and whitespace is collapsed.",
            "Case, punctuation, programming-language names, certifications, and skill text are preserved.",
            "Source labels are copied unchanged to original_label; label_clean is added without inventing or imputing labels.",
            "Rows missing required resume/job text or labels are dropped; optional missing values and missing scores are not imputed.",
            "Score-like columns are coerced to numeric; non-numeric, non-finite, or out-of-range [0, 100] values become missing and are reported.",
            "Exact duplicate rows are removed after safe text normalization.",
            "Repeated resume/pair keys are removed only when all non-key labels, scores, and metadata agree; conflicting records are retained and reported.",
            "Punctuation-insensitive resume fingerprints are reported as possible duplicates only; they are never used for automatic removal or leakage filtering.",
            "Datasets remain separate; no files are merged.",
        ],
    }
    return frame, report, raw_resume_index, raw_pair_index, raw_possible_resume_index


def report_overlap(indexes: dict[str, dict[str, list[int]]]) -> list[dict[str, Any]]:
    return cross_dataset_overlap_report(indexes)


def add_validation_leakage_filter(
    train: pd.DataFrame,
    validation: pd.DataFrame,
    *,
    resume_column: str,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    train_keys = set(text_key_series(train[resume_column]).dropna().tolist())
    validation_keys = text_key_series(validation[resume_column])
    overlapping = validation_keys.notna() & validation_keys.isin(train_keys)
    removed_indexes = validation.index[overlapping].tolist()
    shared_keys = set(validation_keys[overlapping].tolist())
    cleaned = validation.loc[~overlapping].copy()
    after_keys = set(text_key_series(cleaned[resume_column]).dropna().tolist())
    residual = train_keys.intersection(after_keys)
    if residual:
        raise RuntimeError(f"Train/validation leakage remains for {len(residual)} resume keys")
    return cleaned, {
        "unique_train_validation_resume_keys_detected": len(shared_keys),
        "validation_rows_removed": len(removed_indexes),
        "validation_csv_record_numbers_removed": csv_record_numbers(removed_indexes),
        "residual_shared_resume_keys": len(residual),
        "method": "NFC/whitespace cleaned, Unicode compatibility normalized, case-insensitive; punctuation preserved",
    }


def within_dataset_pair_index(frame: pd.DataFrame, resume_column: str, job_column: str | None) -> dict[str, list[int]]:
    keys = pair_key_series(frame, resume_column, job_column)
    if keys is None:
        return {}
    result: dict[str, list[int]] = defaultdict(list)
    for index, key in keys.items():
        if key:
            result[str(key)].append(int(index) + 2)
    return dict(result)


def build_markdown(report: dict[str, Any]) -> str:
    lines = [
        "# Resume Analyzer — Cleaning Report",
        "",
        f"Generated (UTC): {report['generated_at_utc']}",
        "",
        "Raw CSV files were read only. Each cleaned dataset is saved separately; no source datasets were merged.",
        "",
        "## Dataset row summary",
        "",
        "| Dataset | Original rows | Rows removed | Final rows | Final columns |",
        "|---|---:|---:|---:|---:|",
    ]
    for file_name, item in report["datasets"].items():
        if item.get("status") == "error":
            lines.append(f"| {file_name} | — | — | — | ERROR |")
        else:
            lines.append(
                f"| {file_name} | {item['original_rows']} | {item['rows_removed']} | "
                f"{item['final_rows']} | {item['final_column_count']} |"
            )

    for file_name, item in report["datasets"].items():
        lines += ["", f"## {file_name}", ""]
        if item.get("status") == "error":
            lines += [f"**Problem:** `{item['error']}`", ""]
            continue
        resume_duplicate_report = item["duplicate_analysis"].get(
            "resume_duplicates_after_train_validation_filter",
            item["duplicate_analysis"]["resume_duplicates_after_exact_deduplication"],
        )
        possible_resume_report = item["duplicate_analysis"].get(
            "possible_resume_duplicates_punctuation_insensitive_after_filter",
            item["duplicate_analysis"]["possible_resume_duplicates_punctuation_insensitive"],
        )
        lines += [
            f"- Output: `data/processed/{item['output_file']}`",
            f"- Rows: {item['original_rows']} original → {item['final_rows']} final; {item['rows_removed']} removed.",
            f"- Final columns ({item['final_column_count']}): {', '.join(f'`{c}`' for c in item['final_columns'])}",
            f"- Missing values before: `{json.dumps(item['missing_values']['before_cleaning'], ensure_ascii=False)}`",
            f"- Missing values after: `{json.dumps(item['missing_values']['missing_values_after_cleaning'], ensure_ascii=False)}`",
            f"- Missing required-field rows removed: {item['missing_values']['rows_removed_for_missing_required_fields']}; no values were imputed.",
            f"- Exact duplicate rows removed: {item['duplicate_analysis']['exact_duplicate_rows_detected_and_removed']}.",
            f"- Repeated resume groups detected: {resume_duplicate_report['duplicate_groups_detected']}; "
            f"safe rows removed: {resume_duplicate_report['rows_removed_as_safe_duplicates']}; "
            f"conflicting groups retained: {resume_duplicate_report['conflicting_groups_retained']}.",
            f"- Possible punctuation-insensitive resume duplicate groups (review only): {possible_resume_report['groups_detected']} "
            f"({possible_resume_report['extra_rows_detected']} extra rows; no automatic removal).",
            f"- Repeated resume/job pair groups: {item['duplicate_analysis']['resume_job_pair_duplicates_after_exact_deduplication']['duplicate_groups_detected']}; "
            f"safe rows removed: {item['duplicate_analysis']['resume_job_pair_duplicates_after_exact_deduplication']['rows_removed_as_safe_duplicates']}; "
            f"conflicting groups retained: {item['duplicate_analysis']['resume_job_pair_duplicates_after_exact_deduplication']['conflicting_groups_retained']}.",
            f"- Label validation: `{json.dumps(item['label_validation'], ensure_ascii=False)}`",
            f"- Score validation: `{json.dumps(item['score_validation'], ensure_ascii=False)}`",
            "- Decisions:",
        ]
        lines.extend(f"  - {decision}" for decision in item["cleaning_decisions"])

    lines += ["", "## Cross-dataset resume overlap before cleaning", ""]
    if report["cross_dataset_resume_overlaps_before_cleaning"]:
        for overlap in report["cross_dataset_resume_overlaps_before_cleaning"]:
            lines.append(
                f"- `{overlap['dataset_a']}` ↔ `{overlap['dataset_b']}`: "
                f"{overlap['unique_matching_resume_keys']} normalized resume keys across "
                f"{overlap['matching_row_pair_count']} row pairs."
            )
    else:
        lines.append("No matching normalized resume keys were found across the source datasets.")

    lines += ["", "## Possible cross-dataset resume overlaps (punctuation-insensitive review only)", ""]
    possible_overlaps = report["possible_cross_dataset_resume_overlaps_punctuation_insensitive_before_cleaning"]
    if possible_overlaps:
        for overlap in possible_overlaps:
            lines.append(
                f"- `{overlap['dataset_a']}` ↔ `{overlap['dataset_b']}`: "
                f"{overlap['unique_matching_resume_keys']} possible keys ({overlap['matching_row_pair_count']} row pairs); "
                "reported for review and not used for automatic removal."
            )
    else:
        lines.append("No punctuation-insensitive candidate overlaps were found.")

    lines += ["", "## ATS train/validation leakage control", ""]
    leakage = report.get("train_validation_leakage", {})
    if leakage:
        lines += [
            f"- Shared resume keys found before filtering: {leakage['unique_train_validation_resume_keys_detected']}.",
            f"- Validation rows removed: {leakage['validation_rows_removed']}.",
            f"- Shared keys remaining after cleaning: {leakage['residual_shared_resume_keys']}.",
            f"- Matching method: {leakage['method']}.",
        ]
    else:
        lines.append("The train and validation files were not both available for leakage analysis.")

    lines += ["", "## Read/validation errors", ""]
    if report["errors"]:
        for error in report["errors"]:
            lines.append(f"- **{error['file']}**: `{error['error']}`")
    else:
        lines.append("None. All four CSVs were read and processed successfully.")
    lines.append("")
    return "\n".join(lines)


def write_report(report: dict[str, Any]) -> None:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    json_tmp = JSON_REPORT.with_suffix(".json.tmp")
    md_tmp = MARKDOWN_REPORT.with_suffix(".md.tmp")
    json_tmp.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    md_tmp.write_text(build_markdown(report), encoding="utf-8")
    json_tmp.replace(JSON_REPORT)
    md_tmp.replace(MARKDOWN_REPORT)


def main() -> int:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    prepared: dict[str, pd.DataFrame] = {}
    dataset_reports: dict[str, dict[str, Any]] = {}
    raw_resume_indexes: dict[str, dict[str, list[int]]] = {}
    raw_possible_resume_indexes: dict[str, dict[str, list[int]]] = {}
    raw_pair_indexes: dict[str, dict[str, list[int]]] = {}
    errors: list[dict[str, str]] = []

    for file_name, config in DATASET_CONFIGS.items():
        try:
            frame, item_report, resume_index, pair_index, possible_resume_index = prepare_dataset(file_name, config)
            prepared[file_name] = frame
            dataset_reports[file_name] = item_report
            raw_resume_indexes[file_name] = resume_index
            raw_pair_indexes[file_name] = pair_index
            raw_possible_resume_indexes[file_name] = possible_resume_index
            print(
                f"Prepared {file_name}: {item_report['original_rows']} rows, "
                f"{item_report['rows_removed']} removed before split leakage filtering."
            )
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
            dataset_reports[file_name] = {"status": "error", "input_file": file_name, "error": error}
            errors.append({"file": file_name, "error": error})
            print(f"ERROR {file_name}: {error}")

    overlaps_before = report_overlap(raw_resume_indexes)
    pair_overlaps_before = report_overlap(raw_pair_indexes)
    leakage_report: dict[str, Any] = {}

    if not errors and "train.csv" in prepared and "validation.csv" in prepared:
        validation_config = DATASET_CONFIGS["validation.csv"]
        val_before = len(prepared["validation.csv"])
        cleaned_validation, leakage_report = add_validation_leakage_filter(
            prepared["train.csv"],
            prepared["validation.csv"],
            resume_column=validation_config["resume_column"],
        )
        prepared["validation.csv"] = cleaned_validation
        validation_item = dataset_reports["validation.csv"]
        leakage_removed = val_before - len(cleaned_validation)
        validation_item["row_removal_breakdown"]["train_validation_leakage"] = leakage_removed
        validation_item["duplicate_analysis"]["validation_rows_removed_for_train_overlap"] = leakage_removed
        validation_item["train_validation_leakage"] = leakage_report
        previous_labels = validation_item["label_validation"]["observed_counts"]
        final_label_report = label_validation(cleaned_validation, validation_config)
        final_label_report["observed_counts_before_train_validation_filter"] = previous_labels
        validation_item["label_validation"] = final_label_report

        previous_scores = validation_item["score_validation"]
        _, final_scores = validate_score_columns(cleaned_validation)
        for column, result in final_scores.items():
            if column in previous_scores:
                result["valid_count_before_train_validation_filter"] = previous_scores[column]["valid_count"]
        validation_item["score_validation"] = final_scores

        old_resume_duplicates = validation_item["duplicate_analysis"]["resume_duplicates_after_exact_deduplication"]
        validation_item["duplicate_analysis"]["resume_duplicates_before_train_validation_filter"] = old_resume_duplicates
        resume_column = validation_config["resume_column"]
        compare_columns = [
            str(column)
            for column in cleaned_validation.columns
            if str(column) != resume_column
            and not re.sub(r"[^a-z0-9]+", "", str(column).casefold()).endswith(("id", "key"))
        ]
        _, final_resume_duplicates = safe_deduplicate_by_key(
            cleaned_validation,
            text_key_series(cleaned_validation[resume_column]),
            compare_columns=compare_columns,
            score_columns=score_like_columns(cleaned_validation),
        )
        validation_item["duplicate_analysis"]["resume_duplicates_after_train_validation_filter"] = final_resume_duplicates
        validation_item["duplicate_analysis"]["possible_resume_duplicates_punctuation_insensitive_after_filter"] = duplicate_group_summary(
            cleaned_validation[resume_column].map(punctuation_insensitive_text_key)
        )
        validation_item["final_rows"] = len(cleaned_validation)
        validation_item["rows_removed"] = validation_item["original_rows"] - len(cleaned_validation)
        validation_item["missing_values"]["missing_values_after_cleaning"] = missing_counts(cleaned_validation)

    cleaned_resume_indexes: dict[str, dict[str, list[int]]] = {}
    cleaned_possible_resume_indexes: dict[str, dict[str, list[int]]] = {}
    cleaned_pair_indexes: dict[str, dict[str, list[int]]] = {}
    for file_name, frame in prepared.items():
        config = DATASET_CONFIGS[file_name]
        cleaned_resume_indexes[file_name] = index_text_keys(frame[config["resume_column"]])
        cleaned_possible_resume_indexes[file_name] = index_possible_text_keys(frame[config["resume_column"]])
        cleaned_pair_indexes[file_name] = within_dataset_pair_index(
            frame, config["resume_column"], config.get("job_column")
        )

    outputs_written: list[str] = []
    if not errors:
        for file_name, frame in prepared.items():
            output_path = PROCESSED_DIR / dataset_reports[file_name]["output_file"]
            temp_path = output_path.with_suffix(output_path.suffix + ".tmp")
            frame.to_csv(temp_path, index=False, encoding="utf-8")
            temp_path.replace(output_path)
            outputs_written.append(str(output_path.relative_to(PROJECT_ROOT)))

    report: dict[str, Any] = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "raw_directory": str(RAW_DIR),
        "processed_directory": str(PROCESSED_DIR),
        "raw_files_modified": False,
        "datasets_merged": False,
        "outputs_written": outputs_written,
        "datasets": dataset_reports,
        "cross_dataset_resume_overlaps_before_cleaning": overlaps_before,
        "possible_cross_dataset_resume_overlaps_punctuation_insensitive_before_cleaning": report_overlap(raw_possible_resume_indexes),
        "cross_dataset_resume_job_pair_overlaps_before_cleaning": pair_overlaps_before,
        "cross_dataset_resume_overlaps_after_cleaning": report_overlap(cleaned_resume_indexes),
        "possible_cross_dataset_resume_overlaps_punctuation_insensitive_after_cleaning": report_overlap(cleaned_possible_resume_indexes),
        "cross_dataset_resume_job_pair_overlaps_after_cleaning": report_overlap(cleaned_pair_indexes),
        "train_validation_leakage": leakage_report,
        "errors": errors,
    }
    write_report(report)
    print(f"\nCleaning JSON report: {JSON_REPORT}")
    print(f"Cleaning Markdown report: {MARKDOWN_REPORT}")
    print(f"Processed files written: {len(outputs_written)}; errors: {len(errors)}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
