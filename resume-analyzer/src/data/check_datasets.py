"""Check that the four expected CSV datasets are present in data/raw/."""

from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
RAW_DATA_DIR = PROJECT_ROOT / "data" / "raw"
REQUIRED_DATASETS = (
    "train.csv",
    "validation.csv",
    "job_resume_fit.csv",
    "UpdatedResumeDataSet.csv",
)


def main() -> int:
    missing = [name for name in REQUIRED_DATASETS if not (RAW_DATA_DIR / name).is_file()]
    if missing:
        print(f"Missing {len(missing)} required dataset(s) in {RAW_DATA_DIR}:")
        for name in missing:
            print(f"  - {name}")
        print("Copy your existing CSV files into data/raw/; this checker does not download files.")
        return 1

    print(f"All {len(REQUIRED_DATASETS)} required datasets are present in {RAW_DATA_DIR}:")
    for name in REQUIRED_DATASETS:
        print(f"  - {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
