"""Shared, privacy-conscious helpers for model training scripts."""

from __future__ import annotations

import ast
import hashlib
import importlib.metadata
import json
import platform
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
PROCESSED_DIR = ROOT / "data" / "processed"
MODELS_DIR = ROOT / "models"
REPORTS_DIR = ROOT / "reports"


def dataset_path(filename: str) -> Path:
    path = PROCESSED_DIR / filename
    if not path.is_file():
        raise FileNotFoundError(f"Required cleaned dataset not found: {path}")
    return path


def load_csv(filename: str) -> pd.DataFrame:
    path = dataset_path(filename)
    frame = pd.read_csv(path, low_memory=False)
    if frame.empty:
        raise ValueError(f"Dataset is empty: {path}")
    return frame


def require_columns(frame: pd.DataFrame, dataset: str, columns: set[str]) -> None:
    missing = sorted(columns.difference(frame.columns))
    if missing:
        raise ValueError(f"{dataset} is missing required columns: {missing}")


def normalize_text_key(value: Any) -> str:
    if pd.isna(value):
        return ""
    text = unicodedata.normalize("NFKC", str(value))
    return re.sub(r"\s+", " ", text).strip().casefold()


def text_group_ids(values: pd.Series) -> pd.Series:
    return values.map(lambda value: hashlib.sha256(normalize_text_key(value).encode("utf-8")).hexdigest())


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def runtime_versions(packages: list[str]) -> dict[str, str | None]:
    versions: dict[str, str | None] = {"python": platform.python_version()}
    for package in packages:
        try:
            versions[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            versions[package] = None
    return versions


def parse_string_list(value: Any) -> list[str]:
    """Parse a serialized list column without turning malformed values into skills."""
    if isinstance(value, (list, tuple, set)):
        parsed = value
    elif not isinstance(value, str) or not value.strip():
        return []
    else:
        try:
            parsed = ast.literal_eval(value)
        except (SyntaxError, ValueError):
            return []
    if not isinstance(parsed, (list, tuple, set)):
        return []
    return [str(item).strip() for item in parsed if isinstance(item, str) and item.strip()]


def json_safe(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(key): json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(item) for item in value]
    if hasattr(value, "item"):
        return json_safe(value.item())
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, float) and (pd.isna(value) or value in (float("inf"), float("-inf"))):
        return None
    return value


def update_report(filename: str, section: str, key: str, payload: dict[str, Any]) -> Path:
    """Update one model entry while preserving metrics from the other scripts."""
    path = REPORTS_DIR / filename
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"Cannot safely update malformed report {path}: {exc}") from exc
    else:
        document = {}
    document.setdefault(section, {})[key] = json_safe(payload)
    document["updated_at_utc"] = datetime.now(timezone.utc).isoformat()
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(document, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(path)
    return path
