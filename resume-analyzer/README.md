# InterviewVerse AI — Resume Analyzer

Python Resume Analyzer service for InterviewVerse AI, including dataset inspection, preprocessing, reproducible model training/evaluation, and private FastAPI inference for the Node.js backend.

## Requirements

- Python 3.11 or newer
- VS Code with the Python extension
- Git (optional for local work; raw CSV data and generated model files are ignored)

The checked workspace has Python 3.11.9 available. The dependency ranges in `requirements.txt` target Python 3.11+ and leave compatible patch/minor releases to pip.

## Project layout

```text
resume-analyzer/
├── data/
│   ├── raw/                 # Put the four source CSVs here; Git-ignored
│   └── processed/           # Generated/cleaned data; Git-ignored
├── notebooks/               # Exploration notebooks
├── src/
│   ├── data/                 # Dataset checks and loading
│   ├── preprocessing/        # Text cleaning and normalization
│   ├── features/              # TF-IDF and embedding features
│   ├── models/                # Training and inference code
│   └── evaluation/            # Metrics and validation
├── models/                   # Saved model artifacts; Git-ignored
├── reports/                  # Evaluation reports and plots
├── api/                      # FastAPI app
├── tests/
├── requirements.txt
└── README.md
```

## Set up in VS Code (Windows PowerShell)

Open `Interview_Verse_AI/resume-analyzer` as the VS Code folder, then run in its terminal:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

In VS Code, press `Ctrl+Shift+P`, choose **Python: Select Interpreter**, and select `resume-analyzer\.venv\Scripts\python.exe`. Reopen the terminal after selecting it if the environment is not activated automatically.

## Dataset placement

Place the original files, without renaming, in `data/raw/`:

```text
data/raw/train.csv
data/raw/validation.csv
data/raw/job_resume_fit.csv
data/raw/UpdatedResumeDataSet.csv
```

Run the file check from the project folder:

```powershell
python -m src.data.check_datasets
```

## Inspect all four datasets

With the virtual environment active and requirements installed, run:

```powershell
python -m src.data.inspect_all_datasets
```

The command writes `reports/dataset_inspection.json` and `reports/dataset_inspection.md`. Sample text is shortened and contact details are redacted. These generated reports are Git-ignored because they contain excerpts from local resume data.

## Clean all four datasets

Run the reproducible cleaning pipeline from this project folder:

```powershell
python -m src.data.clean_all_datasets
```

It writes one cleaned CSV per source file under `data/processed/` and a summary to `reports/cleaning_report.json` and `reports/cleaning_report.md`. The pipeline does not edit `data/raw/`, does not merge datasets, and removes train/validation resume overlaps from validation to prevent leakage. Conflicting duplicate resumes or resume/job pairs are retained and reported rather than resolved by dropping potentially different labels or scores.

The setup process does not download datasets. Raw CSVs, processed data, model artifacts, `.env` files, and virtual environments are excluded from Git. Keep a separate backup of the downloaded datasets.

## Train and evaluate the resume models

Install the requirements, then run the three scripts from the project root:

```powershell
python -m src.models.train_model_a_ats_score
python -m src.models.train_model_b_resume_category
python -m src.models.train_model_c_semantic_matching
```

Model A fits word and character TF-IDF features with Ridge regression on `train_cleaned.csv` and evaluates only on the supplied, cleaned `validation_cleaned.csv`. Those files have resume text and numeric `ats_score` but no job-description column, so this estimates the supplied ATS score rather than resume/job compatibility. Model B compares Logistic Regression, Linear SVM, and Multinomial Naive Bayes using three-fold stratified, duplicate-aware out-of-fold predictions on `UpdatedResumeDataSet_cleaned.csv`. Model C uses pretrained `sentence-transformers/all-MiniLM-L6-v2` on resume/job pairs in `job_resume_fit_cleaned.csv`, plus a separate exact skill-list overlap calculation; the pretrained weights are downloaded on first use.

All metrics and dataset/schema notes are written to `reports/model_metrics.json`; parameters are in `reports/model_training_configs.json`. Model files are saved under the Git-ignored `models/` directory. Category confusion matrices are saved under `reports/figures/`. The row-level semantic score export is `reports/semantic_match_results.csv` and is Git-ignored. These data labels/scores have no established human-verification provenance; treat them as dataset-provided targets, not verified hiring outcomes. Semantic cosine similarity is not a hiring probability.

## Run prediction

With the saved model artifacts present, run the marked synthetic example:

```powershell
python -m src.predict --sample
```

It prints structured JSON and writes `reports/sample_prediction_test_example.json`. For your own inputs, save the resume and job description as UTF-8 text files, then run:

```powershell
python -m src.predict --resume-file path\to\resume.txt --job-description-file path\to\job.txt
```

The Ridge artifact predicts the dataset's ATS score from resume text alone, so the response labels it `ats_score_proxy` and leaves `compatibility_score` null. Sentence-BERT cosine similarity and literal skill phrase matches are separate signals. The skill dictionary is sourced from explicit skill-list fields in the supplied job/resume dataset, is not independently human-verified, and only establishes that a phrase appears in the input text.

## Run the private inference API

Copy `.env.example` to `.env` and set `RESUME_ANALYZER_SERVICE_TOKEN` to the same long random value used in `backend/.env`. Keep the Python service bound to loopback for a single-machine development setup:

```powershell
Copy-Item .env.example .env
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

The Node.js backend calls `POST /analyze` with a PDF/DOCX `file` and a `job_description` multipart field plus the shared service token. FastAPI validates the archive/file, extracts text in memory, and returns inference output; it never writes the resume or extracted text to disk or MongoDB. Scanned PDFs requiring OCR are currently unsupported. The first request loads the local model artifacts, so it can take longer than subsequent calls. `/health` reports only service availability.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `RESUME_ANALYZER_SERVICE_TOKEN` | Must match the private token in `backend/.env`; protects `/analyze` from direct unauthenticated calls |
| `RESUME_MAX_UPLOAD_BYTES` | Maximum upload size; defaults to 5 MiB |

Never commit `.env` or credentials. MongoDB configuration belongs to the Node.js backend; this Python service does not connect to MongoDB.
