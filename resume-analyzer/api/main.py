"""Internal FastAPI service for secure Resume Analyzer inference."""

from __future__ import annotations

import hmac
import io
import json
import os
import re
import stat
import threading
import zipfile
from pathlib import Path, PurePosixPath

from docx import Document
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from pypdf import PdfReader
from starlette.concurrency import run_in_threadpool

from src.inference_pipeline import InferencePipeline, PredictionInputError
from src.report_generator import build_resume_report_pdf

PROJECT_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(PROJECT_ROOT / ".env")

app = FastAPI(title="InterviewVerse AI Resume Analyzer", version="0.2.0")
MAX_UPLOAD_BYTES = int(os.getenv("RESUME_MAX_UPLOAD_BYTES", str(5 * 1024 * 1024)))
MAX_EXTRACTED_CHARACTERS = 100_000
MAX_PDF_PAGES = 100
MAX_DOCX_ENTRIES = 1_000
MAX_DOCX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024
_pipeline = None
_pipeline_lock = threading.Lock()


@app.middleware("http")
async def require_internal_service_auth(request: Request, call_next):
    if request.url.path in {"/analyze", "/report"} and request.method == "POST":
        expected = os.getenv("RESUME_ANALYZER_SERVICE_TOKEN", "")
        supplied = request.headers.get("x-resume-service-token", "")
        if not expected:
            return JSONResponse(status_code=503, content={"detail": "Internal service authentication is not configured."})
        if not hmac.compare_digest(supplied, expected):
            return JSONResponse(status_code=401, content={"detail": "Internal service authentication failed."})
    return await call_next(request)


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Return service status without reading or exposing application data."""
    return {"status": "ok"}


def _extract_pdf(data: bytes) -> str:
    if not data.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="The uploaded file is not a valid PDF document.")
    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted:
            raise HTTPException(status_code=422, detail="Password-protected PDFs are not supported.")
        if not reader.pages or len(reader.pages) > MAX_PDF_PAGES:
            raise HTTPException(status_code=422, detail=f"PDF must contain between 1 and {MAX_PDF_PAGES} pages.")
        text_parts = [page.extract_text() or "" for page in reader.pages]
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail="The PDF could not be parsed.") from exc
    text = "\n".join(text_parts).strip()
    if not text:
        raise HTTPException(status_code=422, detail="No selectable text was found; scanned PDFs requiring OCR are not supported.")
    return text


def _extract_docx(data: bytes) -> str:
    if not data.startswith(b"PK\x03\x04"):
        raise HTTPException(status_code=415, detail="The uploaded file is not a valid DOCX document.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_DOCX_ENTRIES:
                raise HTTPException(status_code=413, detail="The DOCX archive contains too many entries.")
            total_uncompressed = sum(entry.file_size for entry in entries)
            if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise HTTPException(status_code=413, detail="The expanded DOCX content exceeds the allowed size.")
            names = {entry.filename for entry in entries}
            if "word/document.xml" not in names:
                raise HTTPException(status_code=415, detail="The ZIP file is not a Word DOCX document.")
            for entry in entries:
                normalized_name = entry.filename.replace("\\", "/")
                path = PurePosixPath(normalized_name)
                if path.is_absolute() or ".." in path.parts or stat.S_ISLNK(entry.external_attr >> 16):
                    raise HTTPException(status_code=415, detail="The DOCX archive contains an unsafe path.")
    except HTTPException:
        raise
    except (zipfile.BadZipFile, OSError) as exc:
        raise HTTPException(status_code=422, detail="The DOCX archive could not be parsed.") from exc

    try:
        document = Document(io.BytesIO(data))
        content = [paragraph.text for paragraph in document.paragraphs if paragraph.text]
        for table in document.tables:
            for row in table.rows:
                for cell in row.cells:
                    content.extend(paragraph.text for paragraph in cell.paragraphs if paragraph.text)
        text = "\n".join(content).strip()
    except Exception as exc:
        raise HTTPException(status_code=422, detail="The DOCX document could not be read.") from exc
    if not text:
        raise HTTPException(status_code=422, detail="No text was found in the DOCX document.")
    return text


def _get_pipeline() -> InferencePipeline:
    global _pipeline
    if _pipeline is None:
        with _pipeline_lock:
            if _pipeline is None:
                _pipeline = InferencePipeline.from_artifacts(semantic_enabled=True, category_enabled=True)
    return _pipeline


@app.post("/analyze", tags=["resume analysis"])
async def analyze_resume(
    file: UploadFile = File(...),
    job_description: str = Form(..., max_length=MAX_EXTRACTED_CHARACTERS),
) -> dict:
    """Extract a private upload in memory and return inference results without retaining document text."""
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    extension = PurePosixPath(filename).suffix.lower()
    allowed_types = {
        ".pdf": {"application/pdf", "application/octet-stream"},
        ".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream"},
    }
    if extension not in allowed_types:
        raise HTTPException(status_code=415, detail="Upload a PDF or DOCX resume.")
    if file.content_type not in allowed_types[extension]:
        raise HTTPException(status_code=415, detail="The file extension and declared file type do not match.")
    if not isinstance(job_description, str) or not job_description.strip():
        raise HTTPException(status_code=422, detail="Job description is required.")

    try:
        data = await file.read(MAX_UPLOAD_BYTES + 1)
        if not data:
            raise HTTPException(status_code=422, detail="The uploaded file is empty.")
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Resume file exceeds the upload size limit.")
        if extension == ".pdf":
            resume_text = await run_in_threadpool(_extract_pdf, data)
        else:
            resume_text = await run_in_threadpool(_extract_docx, data)
        if len(resume_text) > MAX_EXTRACTED_CHARACTERS:
            raise HTTPException(status_code=413, detail="Extracted resume text exceeds the analysis limit.")

        pipeline = await run_in_threadpool(_get_pipeline)
        result = await run_in_threadpool(pipeline.predict, resume_text, job_description)
        return result
    except PredictionInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    finally:
        await file.close()


@app.post("/report", tags=["resume reports"])
async def create_resume_report(request: Request) -> Response:
    """Render the student's saved, bounded guidance as an actual PDF in memory."""
    body = await request.body()
    if len(body) > 1_000_000:
        raise HTTPException(status_code=413, detail="The report data exceeds the allowed size.")
    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=422, detail="Report data must be valid JSON.") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("careerGuidance"), dict):
        raise HTTPException(status_code=422, detail="Career guidance is required to generate the report.")

    file_name = str(payload.get("fileName") or "resume")
    safe_base = PurePosixPath(file_name.replace("\\", "/")).stem
    safe_base = re.sub(r"[^A-Za-z0-9._-]+", "-", safe_base).strip(".-_") or "resume"
    analyzed_at = payload.get("analyzedAt")
    scores = payload.get("scores") if isinstance(payload.get("scores"), dict) else None
    pdf = await run_in_threadpool(
        build_resume_report_pdf,
        safe_base,
        payload["careerGuidance"],
        str(analyzed_at) if analyzed_at else None,
        scores,
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_base}-analysis.pdf"'},
    )
