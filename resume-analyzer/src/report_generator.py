"""Generate a real, readable PDF from the same saved career guidance as the UI."""

from __future__ import annotations

import io
import os
import re
import unicodedata
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer


def _font_name() -> str:
    candidates = [
        os.getenv("RESUME_REPORT_FONT"),
        r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
    ]
    for candidate in candidates:
        if not candidate or not Path(candidate).is_file():
            continue
        try:
            if "InterviewVerseSans" not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont("InterviewVerseSans", candidate))
            return "InterviewVerseSans"
        except Exception:
            continue
    return "Helvetica"


def _display(value: Any) -> str:
    if value is None:
        return "Not detected"
    text = unicodedata.normalize("NFKC", str(value))
    text = "".join(ch if ch in "\n\t\r" or unicodedata.category(ch) not in {"Cc", "Cf"} else " " for ch in text)
    text = text.replace("\u2022", "-").replace("\u2013", "-").replace("\u2014", "-")
    text = text.replace("\u2018", "'").replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    if "InterviewVerseSans" not in pdfmetrics.getRegisteredFontNames():
        text = text.encode("cp1252", errors="replace").decode("cp1252")
    return text.strip() or "Not detected"


def _paragraph(text: Any, style: ParagraphStyle) -> Paragraph:
    safe = escape(_display(text)).replace("\n", "<br/>")
    return Paragraph(safe, style)


def _list_items(items: Any, style: ParagraphStyle, empty: str = "No evidence was detected.") -> list[Paragraph]:
    if not isinstance(items, list) or not items:
        return [_paragraph(empty, style)]
    return [_paragraph("- " + str(item), style) for item in items]


def build_resume_report_pdf(file_name: str, career_guidance: dict[str, Any], analyzed_at: str | None = None) -> bytes:
    """Return a valid PDF containing the report sections displayed to students."""
    if not isinstance(career_guidance, dict):
        raise ValueError("Career guidance must be an object.")

    font = _font_name()
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "IVTitle", parent=styles["Title"], fontName=font, fontSize=20, leading=25,
        textColor=colors.HexColor("#17324d"), alignment=TA_CENTER, spaceAfter=10,
    )
    section_style = ParagraphStyle(
        "IVSection", parent=styles["Heading2"], fontName=font, fontSize=13, leading=17,
        textColor=colors.HexColor("#1e5aa8"), spaceBefore=12, spaceAfter=5, keepWithNext=True,
    )
    subheading_style = ParagraphStyle(
        "IVSubheading", parent=styles["Heading3"], fontName=font, fontSize=10.5, leading=14,
        textColor=colors.HexColor("#23364d"), spaceBefore=6, spaceAfter=3, keepWithNext=True,
    )
    body_style = ParagraphStyle(
        "IVBody", parent=styles["BodyText"], fontName=font, fontSize=9, leading=13,
        textColor=colors.HexColor("#27364b"), spaceAfter=4,
    )
    small_style = ParagraphStyle("IVSmall", parent=body_style, fontSize=8, leading=11, textColor=colors.HexColor("#58677a"))

    story: list[Any] = [
        _paragraph("Resume Job Suitability Report", title_style),
        _paragraph(f"Resume: {_display(file_name)}", small_style),
    ]
    if analyzed_at:
        story.append(_paragraph(f"Analyzed: {_display(analyzed_at)}", small_style))
    story.append(Spacer(1, 8))

    suitability = career_guidance.get("jobSuitability") or {}
    story.append(_paragraph("1. Job Suitability", section_style))
    score = suitability.get("score")
    score_text = f"{score}%" if isinstance(score, (int, float)) else "Not enough evidence to calculate a match"
    story.append(_paragraph(f"{score_text} - {_display(suitability.get('status'))}", subheading_style))
    story.append(_paragraph(suitability.get("explanation"), body_style))
    story.append(_paragraph("Method: " + _display(suitability.get("method")), small_style))
    story.append(_paragraph("Important requirements not detected", subheading_style))
    missing_requirements = suitability.get("missingRequirements") or []
    if missing_requirements:
        for item in missing_requirements:
            story.append(_paragraph(
                f"{item.get('priority', 'Required').title()} {item.get('kind', 'requirement')}: {item.get('text', '')} "
                f"(JD evidence: {item.get('jobDescriptionEvidence', '')}; resume evidence: {item.get('resumeEvidence') or 'Not detected in resume'})",
                body_style,
            ))
    else:
        story.append(_paragraph("No important missing requirements were detected.", body_style))

    skill_match = career_guidance.get("skillMatch") or {}
    story.append(_paragraph("2. Skills Match", section_style))
    for title, key, empty in (
        ("Skills found in the resume and JD", "inResume", "No shared JD skills were detected."),
        ("JD skills not detected in the resume", "missingFromResume", "No JD skills were marked missing."),
        ("Resume skills not requested by this JD", "resumeOnly", "No resume-only skills were detected."),
    ):
        story.append(_paragraph(title, subheading_style))
        entries = skill_match.get(key) or []
        if entries:
            for item in entries:
                detail = f"{item.get('skill', '')} ({item.get('category', 'Skill')})"
                if item.get("resumeEvidence"):
                    detail += f" - resume evidence: {item['resumeEvidence']}"
                if item.get("jobDescriptionEvidence"):
                    detail += f" - JD evidence: {item['jobDescriptionEvidence']}"
                story.append(_paragraph("- " + detail, body_style))
        else:
            story.append(_paragraph(empty, body_style))
    story.append(_paragraph(skill_match.get("interpretation"), small_style))

    story.append(_paragraph("3. Resume Improvements", section_style))
    improvements = career_guidance.get("resumeImprovements") or []
    if improvements:
        for item in improvements:
            story.append(KeepTogether([
                _paragraph(item.get("section", "Resume section"), subheading_style),
                _paragraph("Current content: " + (item.get("currentContent") or "Section not detected."), body_style),
                _paragraph("Weakness: " + (item.get("weakness") or "Not detected."), body_style),
                _paragraph("Recommendation: " + (item.get("recommendation") or "Review this section against the JD."), body_style),
                _paragraph("Example template: " + (item.get("example") or "[Add only accurate details.]"), body_style),
            ]))
    else:
        story.append(_paragraph("No specific resume edits were identified from the supplied text.", body_style))

    preparation = career_guidance.get("preparation") or {}
    story.append(_paragraph("4. What to Prepare", section_style))
    topics = preparation.get("technicalTopics") or []
    if topics:
        for item in topics:
            story.append(_paragraph(
                f"{item.get('topic', 'Topic')} - {item.get('priority', 'Medium')} priority; {item.get('status', 'Review')}. {item.get('reason', '')}",
                body_style,
            ))
    else:
        story.append(_paragraph("The job description did not identify specific technical skill topics.", body_style))

    story.append(_paragraph("5. Interview Practice", section_style))
    questions = preparation.get("interviewQuestions") or []
    if questions:
        for item in questions:
            story.append(KeepTogether([
                _paragraph(f"{item.get('type', 'Interview')} question: {item.get('question', '')}", subheading_style),
                _paragraph("Answer guidance: " + (item.get("answerGuidance") or "Use accurate examples from your background."), body_style),
                _paragraph("Evidence: " + (item.get("evidence") or "Based on the supplied job description."), small_style),
            ]))
    else:
        story.append(_paragraph("No role-specific questions could be generated from the supplied evidence.", body_style))

    story.append(_paragraph("6. Coding Practice", section_style))
    coding = preparation.get("codingPractice") or []
    if coding:
        for item in coding:
            story.append(_paragraph(
                f"{item.get('topic', 'Topic')} - {item.get('problem', '')} ({item.get('difficulty', 'Practice')}). {item.get('why', '')}",
                body_style,
            ))
    else:
        story.append(_paragraph("No coding practice was suggested because the JD did not identify a coding or data-query requirement.", body_style))

    story.append(_paragraph("7. Seven-Day Preparation Roadmap", section_style))
    roadmap = preparation.get("roadmap") or []
    if roadmap:
        for item in roadmap:
            tasks = item.get("tasks") or []
            story.append(_paragraph(f"Day {item.get('day', '')}: {item.get('title', 'Preparation task')}", subheading_style))
            story.extend(_list_items(tasks, body_style))
    else:
        story.append(_paragraph("No roadmap could be generated from the available requirements.", body_style))

    story.append(Spacer(1, 10))
    story.append(_paragraph("Use only improvements and examples that reflect your real experience. A text match is not proof of proficiency or a hiring decision.", small_style))

    output = io.BytesIO()
    document = SimpleDocTemplate(
        output, pagesize=letter, rightMargin=0.62 * inch, leftMargin=0.62 * inch,
        topMargin=0.62 * inch, bottomMargin=0.62 * inch,
        title="Resume Job Suitability Report", author="InterviewVerse AI",
    )
    document.build(story)
    result = output.getvalue()
    if not result.startswith(b"%PDF-"):
        raise RuntimeError("PDF generation did not produce a valid PDF header.")
    return result
