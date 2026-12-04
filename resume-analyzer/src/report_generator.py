"""Generate a real, readable PDF from the same saved career guidance as the UI."""

from __future__ import annotations

import io
import math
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


def _score_number(scores: dict[str, Any], key: str, minimum: float, maximum: float) -> float | None:
    value = scores.get(key)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    if value < minimum or value > maximum:
        return None
    return float(value)


def _score_count(scores: dict[str, Any], key: str) -> int:
    value = _score_number(scores, key, 0, 1000)
    return int(value) if value is not None else 0


def _add_score_summary(story: list[Any], scores: dict[str, Any], section_style, subheading_style, body_style, small_style) -> None:
    quality = _score_number(scores, "resumeQualityScore", 0, 100)
    job_match = _score_number(scores, "jobMatchScore", 0, 100)
    readiness = _score_number(scores, "skillReadinessScore", 0, 100)
    ats_proxy = _score_number(scores, "atsScoreProxy", -math.inf, math.inf)
    checks = scores.get("resumeQualityChecks") if isinstance(scores.get("resumeQualityChecks"), list) else []
    checks = [item for item in checks[:12] if isinstance(item, dict)]
    if all(value is None for value in (quality, job_match, readiness, ats_proxy)) and not checks:
        return

    story.append(_paragraph("Separate Student Scores", section_style))
    story.append(_paragraph(
        "These measures are reported separately. Resume Quality, Job Match, and Skill Readiness are not combined with the ATS proxy.",
        small_style,
    ))
    story.append(_paragraph(
        f"Resume Quality: {quality:.0f}%" if quality is not None else "Resume Quality: Not available in this saved analysis",
        body_style,
    ))
    story.append(_paragraph(
        f"Job Match: {job_match:.0f}% ({_score_count(scores, 'jobMatchMatchedSkillCount')} of {_score_count(scores, 'targetSkillCount')} detected job skills)"
        if job_match is not None else "Job Match: Not enough job-description skills were detected to calculate a percentage",
        body_style,
    ))
    story.append(_paragraph(
        f"Skill Readiness: {readiness:.0f}% ({_score_count(scores, 'practicalEvidenceSkillCount')} of {_score_count(scores, 'targetSkillCount')} detected job skills have Projects / Experience evidence)"
        if readiness is not None else "Skill Readiness: Not enough job-description skills were detected to calculate a percentage",
        body_style,
    ))
    story.append(_paragraph(
        f"ATS score proxy: {ats_proxy:.1f} source-scale points. Estimated from resume text alone; it is not a job-fit score or hiring probability."
        if ats_proxy is not None else "ATS score proxy: Not available for this analysis.",
        body_style,
    ))
    if checks:
        story.append(_paragraph("Resume Quality section checks", subheading_style))
        for item in checks:
            label = _display(item.get("label", "Resume section"))
            state = "Present" if item.get("found") is True else "Not detected"
            weight = _score_number(item, "weight", 0, 100)
            points = f" ({weight:.0f} points)" if weight is not None and item.get("found") is True else ""
            story.append(_paragraph(f"- {label}: {state}{points}", body_style))
    if ats_proxy is not None:
        story.append(_paragraph(
            "The ATS proxy is a rough research estimate. Its saved validation MAE is about 19.6 points; review the resume and job-specific evidence separately.",
            small_style,
        ))


def build_resume_report_pdf(
    file_name: str,
    career_guidance: dict[str, Any],
    analyzed_at: str | None = None,
    scores: dict[str, Any] | None = None,
) -> bytes:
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

    if isinstance(scores, dict):
        _add_score_summary(story, scores, section_style, subheading_style, body_style, small_style)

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
