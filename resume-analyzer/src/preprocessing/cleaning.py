"""Reusable, conservative cleaning utilities for resume-analysis datasets."""

from __future__ import annotations

import hashlib
import math
import re
import unicodedata
from collections import defaultdict
from typing import Any, Iterable

import numpy as np
import pandas as pd


_CONTROL_TRANSLATION: dict[int, str | None] = {
    codepoint: None for codepoint in (*range(0x00, 0x20), *range(0x7F, 0xA0), *range(0xD800, 0xE000))
}
for _whitespace_control in "\t\n\r\v\f":
    _CONTROL_TRANSLATION[ord(_whitespace_control)] = " "
for _format_artifact in ("\u200b", "\ufeff", "\u00ad"):
    _CONTROL_TRANSLATION[ord(_format_artifact)] = None


def is_missing_value(value: Any) -> bool:
    """Treat nulls and whitespace-only strings as missing without coercing values."""
    if value is None or value is pd.NA:
        return True
    try:
        missing = pd.isna(value)
        if isinstance(missing, (bool, np.bool_)) and bool(missing):
            return True
    except (TypeError, ValueError):
        pass
    return isinstance(value, str) and not value.strip()


def normalize_text(value: Any) -> Any:
    """Normalize Unicode and whitespace while preserving case, punctuation and terms."""
    if is_missing_value(value):
        return pd.NA

    text = unicodedata.normalize("NFC", str(value)).translate(_CONTROL_TRANSLATION)
    normalized = re.sub(r"\s+", " ", text).strip()
    return normalized if normalized else pd.NA


def normalized_text_key(value: Any) -> str | None:
    """Return a conservative duplicate key: Unicode/whitespace/case normalized.

    Punctuation is preserved so technical terms such as C++, C#, and .NET are not
    collapsed into the same key.
    """
    cleaned = normalize_text(value)
    if is_missing_value(cleaned):
        return None
    canonical = unicodedata.normalize("NFKC", str(cleaned)).casefold()
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def punctuation_insensitive_text_key(value: Any) -> str | None:
    """Return a loose candidate-duplicate key for review only, never auto-dropping.

    Punctuation is removed only in this secondary fingerprint, so it can find
    possible variants while the conservative key remains responsible for safe
    deduplication and train/validation leakage filtering.
    """
    cleaned = normalize_text(value)
    if is_missing_value(cleaned):
        return None
    canonical = unicodedata.normalize("NFKC", str(cleaned)).casefold()
    tokens = re.findall(r"[^\W_]+", canonical, flags=re.UNICODE)
    if not tokens:
        return None
    return hashlib.sha256(" ".join(tokens).encode("utf-8")).hexdigest()


def missing_mask(series: pd.Series) -> pd.Series:
    return series.map(is_missing_value).astype(bool)


def missing_counts(frame: pd.DataFrame) -> dict[str, int]:
    return {str(column): int(missing_mask(frame[column]).sum()) for column in frame.columns}


def normalize_string_columns(
    frame: pd.DataFrame,
    *,
    preserve_columns: Iterable[str] = (),
) -> tuple[pd.DataFrame, dict[str, int]]:
    """Normalize string-like columns, leaving specified source columns untouched."""
    result = frame.copy()
    preserve = set(preserve_columns)
    changes: dict[str, int] = {}
    for column in result.columns:
        if str(column) in preserve:
            continue
        series = result[column]
        if not (
            pd.api.types.is_object_dtype(series.dtype)
            or pd.api.types.is_string_dtype(series.dtype)
            or isinstance(series.dtype, pd.CategoricalDtype)
        ):
            continue

        normalized = series.map(
            lambda value: normalize_text(value) if isinstance(value, str) or is_missing_value(value) else value
        )
        changed = 0
        for old, new in zip(series.tolist(), normalized.tolist()):
            if is_missing_value(old) and is_missing_value(new):
                continue
            if old != new:
                changed += 1
        result[column] = normalized
        changes[str(column)] = changed
    return result, changes


def add_preserved_label_columns(
    frame: pd.DataFrame,
    label_source_column: str,
) -> tuple[pd.DataFrame, dict[str, str]]:
    """Keep the source label byte-for-value and create a whitespace-clean label."""
    if label_source_column not in frame.columns:
        raise KeyError(f"Required label column {label_source_column!r} is missing")
    result = frame.copy()
    raw_labels = result[label_source_column].copy()
    if label_source_column != "original_label":
        if "original_label" in result.columns:
            raise ValueError("Cannot add original_label because that column already exists")
        result["original_label"] = raw_labels
    else:
        result["original_label"] = raw_labels
    result["label_clean"] = raw_labels.map(normalize_text)
    return result, {
        "source_column": label_source_column,
        "preserved_column": "original_label",
        "clean_column": "label_clean",
    }


def text_key_series(series: pd.Series) -> pd.Series:
    return series.map(normalized_text_key)


def duplicate_key_groups(keys: pd.Series) -> dict[str, list[Any]]:
    groups: dict[str, list[Any]] = defaultdict(list)
    for row_index, key in keys.items():
        if not is_missing_value(key):
            groups[str(key)].append(row_index)
    return {key: rows for key, rows in groups.items() if len(rows) > 1}


def _varying_columns(frame: pd.DataFrame, indexes: list[Any], columns: list[str]) -> list[str]:
    varied = []
    for column in columns:
        if frame.loc[indexes, column].nunique(dropna=False) > 1:
            varied.append(column)
    return varied


def safe_deduplicate_by_key(
    frame: pd.DataFrame,
    keys: pd.Series,
    *,
    compare_columns: list[str],
    label_column: str = "label_clean",
    score_columns: Iterable[str] = (),
    example_limit: int = 20,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Drop repeated keys only when all non-key comparison fields are identical.

    Conflicting labels, scores, or metadata remain in the cleaned data and are
    reported for review instead of being resolved arbitrarily.
    """
    duplicate_groups = duplicate_key_groups(keys.reindex(frame.index))
    to_drop: set[Any] = set()
    examples: list[dict[str, Any]] = []
    conflicting_groups = 0
    label_conflicts = 0
    score_conflicts = 0
    score_columns = [column for column in score_columns if column in frame.columns]

    for indexes in duplicate_groups.values():
        group = frame.loc[indexes]
        varying = _varying_columns(frame, indexes, compare_columns)
        if label_column in frame.columns and frame.loc[indexes, label_column].nunique(dropna=False) > 1:
            label_conflicts += 1
        if any(column in varying for column in score_columns):
            score_conflicts += 1
        if varying:
            conflicting_groups += 1

        subset = compare_columns
        if subset:
            duplicates_in_group = group.duplicated(subset=subset, keep="first")
        else:
            duplicates_in_group = pd.Series([False] + [True] * (len(group) - 1), index=group.index)
        duplicate_indexes = group.index[duplicates_in_group].tolist()
        to_drop.update(duplicate_indexes)

        if len(examples) < example_limit:
            examples.append(
                {
                    "csv_record_numbers_including_header": [int(index) + 2 for index in indexes[:10]],
                    "varying_fields_retained": varying,
                    "rows_removed_as_safe_duplicates": len(duplicate_indexes),
                }
            )

    result = frame.drop(index=list(to_drop)).copy()
    extra_rows = sum(len(indexes) - 1 for indexes in duplicate_groups.values())
    summary = {
        "duplicate_groups_detected": len(duplicate_groups),
        "extra_rows_detected": int(extra_rows),
        "rows_removed_as_safe_duplicates": len(to_drop),
        "conflicting_groups_retained": conflicting_groups,
        "label_conflict_groups_retained": label_conflicts,
        "score_conflict_groups_retained": score_conflicts,
        "examples": examples,
    }
    return result, summary


def validate_score_columns(frame: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Coerce score-like fields to numeric and null invalid values outside [0, 100]."""
    result = frame.copy()
    report: dict[str, Any] = {}
    score_hints = ("score", "rating", "percent", "pct", "similarity", "probability", "confidence")
    for column in result.columns:
        normalized_name = re.sub(r"[^a-z0-9]+", "", str(column).casefold())
        if not any(hint in normalized_name for hint in score_hints):
            continue

        source = result[column]
        source_missing = missing_mask(source)
        numeric = pd.to_numeric(source, errors="coerce")
        finite = numeric.map(lambda value: not is_missing_value(value) and math.isfinite(float(value)))
        non_numeric = (~source_missing) & numeric.isna()
        non_finite = (~source_missing) & numeric.notna() & (~finite)
        out_of_range = (~source_missing) & numeric.notna() & finite & (~numeric.between(0, 100))
        invalid = non_numeric | non_finite | out_of_range
        cleaned = numeric.where(~invalid, np.nan).astype("float64")
        result[column] = cleaned

        valid_values = cleaned.dropna()
        report[str(column)] = {
            "missing_before": int(source_missing.sum()),
            "non_numeric_invalidated": int(non_numeric.sum()),
            "non_finite_invalidated": int(non_finite.sum()),
            "outside_0_to_100_invalidated": int(out_of_range.sum()),
            "invalidated_to_missing_total": int(invalid.sum()),
            "valid_count": int(len(valid_values)),
            "valid_min": float(valid_values.min()) if len(valid_values) else None,
            "valid_max": float(valid_values.max()) if len(valid_values) else None,
            "rule": "score-like values must be finite numeric values in [0, 100]; invalid values become missing",
        }
    return result, report


def csv_record_numbers(indexes: Iterable[Any], limit: int = 100) -> list[int]:
    result = []
    for index in indexes:
        try:
            result.append(int(index) + 2)
        except (TypeError, ValueError):
            continue
        if len(result) >= limit:
            break
    return result
