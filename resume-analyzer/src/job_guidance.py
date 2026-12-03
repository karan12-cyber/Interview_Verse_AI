"""Evidence-linked job matching and preparation guidance built from resume/JD text."""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from src.skills_extractor import SkillExtractor


MAX_INPUT_CHARACTERS = 100_000
MAX_REQUIREMENTS = 12
MAX_SKILLS_PER_GROUP = 24
MAX_IMPROVEMENTS = 6

_BULLET_PREFIX = re.compile(r"^\s*(?:[-*•▪◦‣]+|\d+[.)])\s*")
_EMAIL = re.compile(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b")
_PHONE = re.compile(r"(?<!\w)(?:\+?\d[\d().\s-]{7,}\d)(?!\w)")
_YEARS = re.compile(r"\b(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b", re.IGNORECASE)
_STOP_WORDS = {
    "about", "after", "also", "and", "are", "as", "at", "be", "been", "being", "build", "building",
    "by", "can", "candidate", "company", "development", "do", "for", "from", "have", "help", "how",
    "in", "include", "including", "into", "is", "it", "job", "more", "must", "need", "of", "on",
    "or", "our", "role", "should", "support", "team", "that", "the", "their", "them", "this", "to",
    "use", "using", "we", "what", "when", "where", "which", "will", "with", "work", "you", "your",
}

_RESUME_HEADINGS = {
    "summary": {"summary", "professional summary", "career summary", "profile", "objective", "career objective"},
    "skills": {"skills", "technical skills", "core skills", "technical expertise", "technologies", "core competencies"},
    "experience": {"experience", "work experience", "professional experience", "employment history", "internship", "internships"},
    "projects": {"projects", "academic projects", "selected projects", "personal projects", "project experience"},
    "education": {"education", "academic background", "educational background", "qualifications"},
    "certifications": {"certifications", "certificates", "licenses"},
}

_JD_HEADINGS = {
    "required": {"requirements", "required qualifications", "required skills", "what you need", "what you will need", "minimum qualifications", "must have"},
    "preferred": {"preferred qualifications", "preferred skills", "nice to have", "desired qualifications", "bonus skills"},
    "responsibilities": {"responsibilities", "key responsibilities", "what you will do", "what you ll do", "duties", "role responsibilities"},
    "experience": {"experience", "experience requirements", "work experience"},
    "education": {"education", "education requirements", "educational qualifications"},
    "tools": {"tools and technologies", "technology stack", "tech stack", "tools", "technologies"},
}

_PREFERRED = re.compile(r"\b(preferred|preferably|nice to have|desirable|bonus|a plus|an advantage|ideally)\b", re.I)
_REQUIRED = re.compile(r"\b(required|must have|essential|minimum|mandatory|you will need|you need)\b", re.I)
_RESPONSIBILITY_LEAD = re.compile(
    r"^(?:(?:you|we)(?:'ll|\s+will)?|will|responsible\s+for|your\s+responsibilities\s+include)\b.*"
    r"\b(?:design|develop|build|deliver|maintain|implement|test|deploy|analy[sz]e|collaborate|manage|lead|create|improve|integrate|operate)\b",
    re.I,
)
_DEGREE_WORDS = re.compile(r"\b(degree|bachelor|bachelors|b\.s\.|bsc|b\.e\.|beng|master|masters|m\.s\.|msc|ph\.?d|doctorate|diploma)\b", re.I)
_FIELD_ALIASES = {
    "computer science": ("computer science", "computing", "computer engineering"),
    "software engineering": ("software engineering", "software development"),
    "information technology": ("information technology", "information systems", "\bit\b"),
    "electrical engineering": ("electrical engineering", "electronics engineering"),
    "mathematics": ("mathematics", "mathematical sciences", "\bmaths?\b"),
}


def _clean(value: str, limit: int = 300) -> str:
    value = unicodedata.normalize("NFKC", value)
    value = "".join(ch if ch in "\n\t\r" or unicodedata.category(ch) not in {"Cc", "Cf"} else " " for ch in value)
    value = re.sub(r"\s+", " ", value).strip()
    value = _EMAIL.sub("[email omitted]", value)
    value = _PHONE.sub("[phone omitted]", value)
    return value[:limit]


def _line(value: str) -> str:
    return _BULLET_PREFIX.sub("", value).strip()


def _heading_key(value: str, aliases: dict[str, set[str]]) -> str | None:
    heading = re.sub(r"^[\s#>*•▪◦‣-]+|[\s:|–—-]+$", "", value).strip().casefold()
    heading = re.sub(r"\s+", " ", heading)
    if len(heading) > 70:
        return None
    return next((key for key, values in aliases.items() if heading in values), None)


def _resume_sections(resume: str) -> dict[str, str]:
    sections: dict[str, list[str]] = {"other": []}
    current = "other"
    for raw in resume.splitlines():
        content = _line(raw)
        if not content:
            continue
        key = _heading_key(raw, _RESUME_HEADINGS)
        if key:
            current = key
            sections.setdefault(current, [])
        else:
            sections.setdefault(current, []).append(content)
    return {key: "\n".join(lines).strip() for key, lines in sections.items()}


def _job_lines(job_description: str) -> list[tuple[str, str]]:
    current = "general"
    result: list[tuple[str, str]] = []
    for raw in job_description.splitlines():
        content = _line(raw)
        if not content:
            continue
        section = _heading_key(raw, _JD_HEADINGS)
        if section:
            current = section
            continue
        result.append((content, current))
    return result


def _priority(content: str, section: str) -> str:
    if section == "preferred" or _PREFERRED.search(content):
        return "preferred"
    if section == "required" or _REQUIRED.search(content):
        return "required"
    return "required"


def _is_responsibility_line(content: str) -> bool:
    """Avoid treating company mission statements as candidate job duties."""
    return bool(_RESPONSIBILITY_LEAD.search(content) or re.match(
        r"^(?:design|develop|build|deliver|maintain|implement|test|deploy|analy[sz]e|collaborate|manage|lead|create|improve|integrate|operate)\b",
        content,
        re.I,
    ))


def _title(job_description: str) -> str:
    role_pattern = re.compile(r"\b(engineer|developer|analyst|scientist|designer|architect|consultant|manager|specialist|intern|administrator|researcher)\b", re.I)
    for raw in job_description.splitlines()[:12]:
        candidate = _clean(_line(raw), 100)
        if candidate and len(candidate.split()) <= 12 and role_pattern.search(candidate):
            return candidate
    return "this role"


def _sentence_items(text: str, limit: int = 10) -> list[str]:
    pieces = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [_clean(_line(piece), 280) for piece in pieces if len(_line(piece).split()) >= 4][:limit]


def _extract_job_requirements(job_description: str, extractor: SkillExtractor) -> dict[str, Any]:
    lines = _job_lines(job_description)
    skills_by_name: dict[str, dict[str, Any]] = {}
    responsibilities: list[dict[str, Any]] = []
    experiences: list[dict[str, Any]] = []
    education: list[dict[str, Any]] = []

    for content, section in lines:
        priority = _priority(content, section)
        for item in extractor.extract(content):
            key = item["skill"].casefold()
            candidate = {
                "skill": item["skill"],
                "category": item["category"],
                "priority": priority,
                "job_description_evidence": _clean(content, 260),
            }
            previous = skills_by_name.get(key)
            if previous is None or (previous["priority"] == "preferred" and priority == "required"):
                skills_by_name[key] = candidate

        if section == "responsibilities" or (section == "general" and _is_responsibility_line(content)):
            for sentence in _sentence_items(content, 4):
                if sentence and not any(entry["text"].casefold() == sentence.casefold() for entry in responsibilities):
                    responsibilities.append({"text": sentence, "priority": priority, "job_description_evidence": sentence})
        if section == "experience" or _YEARS.search(content) or re.search(r"\b(experience|experienced)\b", content, re.I):
            if _YEARS.search(content) or re.search(r"\b(experience|experienced)\b", content, re.I):
                experiences.append({"text": _clean(content, 260), "priority": priority, "job_description_evidence": _clean(content, 260)})
        if section == "education" or _DEGREE_WORDS.search(content) or re.search(r"\b(education|graduate|qualification)\b", content, re.I):
            if _DEGREE_WORDS.search(content) or re.search(r"\b(education|graduate|qualification)\b", content, re.I):
                education.append({"text": _clean(content, 260), "priority": priority, "job_description_evidence": _clean(content, 260)})

    all_skills = list(skills_by_name.values())
    required = [item for item in all_skills if item["priority"] == "required"]
    preferred = [item for item in all_skills if item["priority"] == "preferred"]
    tool_categories = {"Developer Tools", "Cloud and DevOps", "Testing", "Databases"}
    tools = [item for item in all_skills if item["category"] in tool_categories]
    return {
        "job_title": _title(job_description),
        "required_skills": required[:MAX_REQUIREMENTS],
        "preferred_skills": preferred[:MAX_REQUIREMENTS],
        "responsibilities": responsibilities[:MAX_REQUIREMENTS],
        "experience": experiences[:MAX_REQUIREMENTS],
        "education": education[:MAX_REQUIREMENTS],
        "tools_and_technologies": tools[:MAX_REQUIREMENTS],
        "important_keywords": [item["skill"] for item in all_skills[:MAX_REQUIREMENTS]],
    }


def _tokens(text: str) -> set[str]:
    return {
        token.casefold()
        for token in re.findall(r"[A-Za-z0-9+#.]{3,}", unicodedata.normalize("NFKC", text))
        if token.casefold() not in _STOP_WORDS
    }


def _best_responsibility_evidence(requirement: str, sections: dict[str, str]) -> tuple[str, float]:
    required_tokens = _tokens(requirement)
    if not required_tokens:
        return "", 0.0
    best_text = ""
    best_score = 0.0
    evidence_text = "\n".join(sections.get(key, "") for key in ("experience", "projects"))
    for raw in evidence_text.splitlines():
        candidate = _clean(_line(raw), 280)
        candidate_tokens = _tokens(candidate)
        overlap = required_tokens & candidate_tokens
        score = len(overlap) / len(required_tokens)
        if score > best_score:
            best_text, best_score = candidate, score
    return best_text, best_score


def _degree_level(text: str) -> int | None:
    lowered = text.casefold()
    if re.search(r"\b(ph\.?d|doctorate|doctoral)\b", lowered):
        return 4
    if re.search(r"\b(master'?s?|m\.?s\.?|msc|mba)\b", lowered):
        return 3
    if re.search(r"\b(bachelor'?s?|b\.?s\.?|bsc|b\.?e\.?|beng)\b", lowered):
        return 2
    if re.search(r"\b(associate'?s?|diploma|certificate)\b", lowered):
        return 1
    return None


def _education_match(requirement: str, resume_education: str) -> tuple[str, str]:
    if not resume_education:
        return "not_detected", ""
    required_level = _degree_level(requirement)
    resume_level = _degree_level(resume_education)
    if required_level is not None and resume_level is not None:
        if resume_level >= required_level:
            return "met", _clean(resume_education, 240)
        return "not_detected", _clean(resume_education, 240)
    for aliases in _FIELD_ALIASES.values():
        if any(re.search(alias, requirement, re.I) for alias in aliases) and any(re.search(alias, resume_education, re.I) for alias in aliases):
            return "met", _clean(resume_education, 240)
    if re.search(r"\b(degree|graduate|qualification)\b", requirement, re.I) and resume_level is not None:
        return "met", _clean(resume_education, 240)
    return "not_detected", _clean(resume_education, 240)


def _assess_non_skill_requirements(
    requirements: dict[str, Any],
    sections: dict[str, str],
    resume_skills: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    assessed: list[dict[str, Any]] = []
    resume_years = [int(value) for value in _YEARS.findall(sections.get("experience", ""))]
    skill_in_experience = {item["skill"].casefold() for item in resume_skills if item.get("category")}

    for requirement in requirements["responsibilities"]:
        evidence, overlap = _best_responsibility_evidence(requirement["text"], sections)
        status = "met" if overlap >= 0.3 and len(_tokens(requirement["text"]) & _tokens(evidence)) >= 2 else (
            "partially_detected" if overlap >= 0.15 else "not_detected"
        )
        assessed.append({
            "kind": "responsibility", "text": requirement["text"], "priority": requirement["priority"],
            "weight": 2, "status": status, "job_description_evidence": requirement["job_description_evidence"],
            "resume_evidence": evidence, "explanation": "Compared meaningful words in the JD responsibility with Projects and Experience text.",
        })

    for requirement in requirements["experience"]:
        needed = [int(value) for value in _YEARS.findall(requirement["text"])]
        required_years = max(needed) if needed else None
        if required_years is not None:
            years_seen = max(resume_years) if resume_years else None
            status = "met" if years_seen is not None and years_seen >= required_years else "not_detected"
            evidence = _clean(sections.get("experience", ""), 240) if years_seen is not None else ""
            explanation = f"JD asks for {required_years}+ years; resume evidence {'shows ' + str(years_seen) + ' years' if years_seen is not None else 'does not state a number of years'}."
        else:
            status = "met" if sections.get("experience", "").strip() else "not_detected"
            evidence = _clean(sections.get("experience", ""), 240)
            explanation = "Checked for an Experience section; role duration or relevance still needs human review."
        assessed.append({
            "kind": "experience", "text": requirement["text"], "priority": requirement["priority"],
            "weight": 2, "status": status, "job_description_evidence": requirement["job_description_evidence"],
            "resume_evidence": evidence, "explanation": explanation,
        })

    for requirement in requirements["education"]:
        status, evidence = _education_match(requirement["text"], sections.get("education", ""))
        assessed.append({
            "kind": "education", "text": requirement["text"], "priority": requirement["priority"],
            "weight": 2, "status": status, "job_description_evidence": requirement["job_description_evidence"],
            "resume_evidence": evidence, "explanation": "Compared the stated education requirement with the resume Education section; equivalence may need human review.",
        })
    return assessed


def _status_label(score: int | None) -> str:
    if score is None:
        return "Not enough evidence"
    if score >= 75:
        return "Good Match"
    if score >= 45:
        return "Partial Match"
    return "Needs Improvement"


def _project_examples(projects_text: str, limit: int = 2) -> list[str]:
    return [_clean(_line(line), 220) for line in projects_text.splitlines() if len(_line(line).split()) >= 4][:limit]


def _improvements(
    missing_skills: list[dict[str, Any]],
    matched_skills: list[dict[str, Any]],
    requirements: list[dict[str, Any]],
    practical_skills: set[str],
    sections: dict[str, str],
) -> list[dict[str, str]]:
    result: list[dict[str, str]] = []
    for skill in missing_skills:
        if len(result) >= MAX_IMPROVEMENTS:
            break
        section = "Skills" if sections.get("skills") else "Projects or Experience"
        current = _clean(sections.get("skills", ""), 240) if sections.get("skills") else "No Skills section detected."
        result.append({
            "section": section,
            "current_content": current,
            "weakness": f"The job description lists {skill['skill']} as {skill['priority']}, but that phrase was not detected in the resume.",
            "recommendation": f"If you have used {skill['skill']}, add a truthful example that shows where and how. If you have not used it, do not list it as an existing skill.",
            "example": f"Used [{skill['skill']}] in [project or role] to [specific task]; result: [measurable outcome, if known].",
            "related_requirement": skill["job_description_evidence"],
        })

    for skill in matched_skills:
        if len(result) >= MAX_IMPROVEMENTS:
            break
        practical = skill["skill"].casefold() in practical_skills
        if practical:
            continue
        result.append({
            "section": "Skills",
            "current_content": _clean(sections.get("skills", ""), 240) or skill["resume_evidence"],
            "weakness": f"{skill['skill']} is mentioned, but no supporting example was detected under Projects or Experience.",
            "recommendation": f"Add a short, factual example showing how you used {skill['skill']} in a project, internship, or role.",
            "example": f"Applied [{skill['skill']}] to [specific task] in [project or role], using [method or tool].",
            "related_requirement": skill["job_description_evidence"],
        })

    for requirement in requirements:
        if len(result) >= MAX_IMPROVEMENTS:
            break
        if requirement["status"] == "met" or requirement["kind"] not in {"experience", "education"}:
            continue
        section = "Experience" if requirement["kind"] == "experience" else "Education"
        current = _clean(sections.get(requirement["kind"], ""), 240) or f"No {section} section was detected."
        result.append({
            "section": section,
            "current_content": current,
            "weakness": f"This JD requirement was not confirmed from the resume: {requirement['text']}",
            "recommendation": "If accurate, state the relevant duration or qualification clearly. Do not add an unearned degree or unverified years of experience.",
            "example": "[Qualification or duration you actually have] in [relevant field or role].",
            "related_requirement": requirement["job_description_evidence"],
        })
    return result[:MAX_IMPROVEMENTS]


def _coding_practice(skills: list[dict[str, Any]]) -> list[dict[str, str]]:
    practice: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in skills:
        category = item["category"]
        skill = item["skill"]
        key = skill.casefold()
        if key in seen:
            continue
        if category == "Programming Languages":
            problem, difficulty = "Group records by a key and handle empty or duplicate values", "Easy"
            why = f"The JD requires {skill}; this practices data handling and edge cases in that language."
        elif category == "Databases" and skill in {"SQL", "PostgreSQL", "MySQL", "Microsoft SQL Server", "SQLite", "Oracle Database"}:
            problem, difficulty = "Join orders to customers and calculate totals with GROUP BY", "Medium"
            why = f"The JD names {skill}; joins and aggregation are common tasks for database-backed roles."
        elif skill in {"React", "Angular", "Vue.js", "Next.js", "Svelte"}:
            problem, difficulty = "Build a searchable, filterable list with loading and empty states", "Medium"
            why = f"The JD names {skill}; this practices state, rendering, and user-facing data flows."
        elif skill in {"Node.js", "Express.js", "FastAPI", "Django", "Flask", "Spring Boot", "REST APIs", "API Design"}:
            problem, difficulty = "Implement a validated REST endpoint with clear error responses", "Medium"
            why = f"The JD names {skill}; this practices request validation and reliable API behavior."
        elif category == "Testing" or skill in {"Jest", "Vitest", "pytest", "JUnit", "Playwright", "Cypress"}:
            problem, difficulty = "Write tests for valid input, missing fields, and boundary cases", "Medium"
            why = f"The JD names {skill}; this practices test design around realistic failure cases."
        else:
            continue
        practice.append({"topic": skill, "problem": problem, "difficulty": difficulty, "why": why})
        seen.add(key)
        if len(practice) == 4:
            break
    return practice


def _interview_questions(
    requirements: list[dict[str, Any]],
    matched_skills: list[dict[str, Any]],
    sections: dict[str, str],
    job_title: str,
) -> list[dict[str, str]]:
    questions: list[dict[str, str]] = []
    skills_by_name = {item["skill"].casefold(): item for item in matched_skills}
    for requirement in requirements[:3]:
        skill = requirement["text"]
        found = skills_by_name.get(skill.casefold())
        evidence = found["resume_evidence"] if found else "Not detected in the resume."
        questions.append({
            "type": "Technical",
            "question": f"How would you apply {skill} to the work described here: “{requirement['job_description_evidence']}”?",
            "answer_guidance": "Explain the relevant concept, your actual hands-on example if you have one, trade-offs, and how you checked the result. If you have not used it, say so and describe how you would learn it.",
            "evidence": f"JD: {requirement['job_description_evidence']} | Resume: {evidence}",
        })

    for example in _project_examples(sections.get("projects", "")):
        questions.append({
            "type": "Project",
            "question": f"Your resume includes: “{example}” What problem were you solving, what was your contribution, and how did you verify the result?",
            "answer_guidance": "Use the real project goal, your individual role, one technical decision, a challenge, and an outcome you can support. Do not claim team work as your own.",
            "evidence": example,
        })
        if sum(q["type"] == "Project" for q in questions) >= 2:
            break

    responsibility = next((item for item in requirements if item["kind"] == "responsibility"), None)
    if responsibility:
        questions.append({
            "type": "HR / Role fit",
            "question": f"Which real experience from your background best prepares you for this responsibility: “{responsibility['text']}”?",
            "answer_guidance": "Choose a real example from your resume, explain the situation and your actions, and connect it to this responsibility. If you have no direct example, explain a transferable example honestly.",
            "evidence": responsibility["job_description_evidence"],
        })
    else:
        questions.append({
            "type": "HR / Role fit",
            "question": f"Why are you interested in {job_title}, and which real example from your resume best supports that interest?",
            "answer_guidance": "Connect one verified resume example to a requirement in the job description. Avoid claims that are not supported by your experience.",
            "evidence": "; ".join(item["job_description_evidence"] for item in requirements[:2]),
        })
    return questions[:8]


def _roadmap(
    missing: list[dict[str, Any]],
    matched: list[dict[str, Any]],
    coding: list[dict[str, str]],
    projects: list[str],
) -> list[dict[str, Any]]:
    gaps = [item for item in missing if item["priority"] == "required"][:2]
    first_gap = gaps[0]["skill"] if gaps else (missing[0]["skill"] if missing else None)
    second_gap = gaps[1]["skill"] if len(gaps) > 1 else (missing[1]["skill"] if len(missing) > 1 else None)
    demonstrated = matched[0]["skill"] if matched else "the strongest requirement already supported by your resume"
    coding_task = coding[0]["problem"] if coding else "Practice explaining the most important JD responsibility with a real example."
    project_task = f"Prepare a 90-second explanation of this resume project: {projects[0]}" if projects else "Select a real experience or coursework example; if you have none, prepare an honest explanation of what you are learning."
    day_tasks = [
        ("Map the requirements", [f"Mark the top three requirements and collect resume evidence for: {demonstrated}.", "Separate verified evidence from items marked Not detected."]),
        (f"Study {first_gap or demonstrated}", [f"Review the core ideas behind {first_gap or demonstrated} using the JD evidence.", "Complete one small exercise; do not add it to your resume until you have actually used it."]),
        (f"Practice {second_gap or first_gap or demonstrated}", [f"Work through a second task tied to {second_gap or first_gap or demonstrated}.", "Write down what you could explain confidently and what still needs review."]),
        ("Role-focused practice", [coding_task, "Review the High-priority topics from the JD and note one question you still have."]),
        ("Prepare evidence-based stories", [project_task, "Use only real actions and outcomes; keep placeholders out of final answers."]),
        ("Practice interview questions", ["Answer the generated technical questions aloud.", "Practice the role-fit question and link it to a real resume example."]),
        ("Review and refine", ["Recheck the JD against the resume and add only truthful evidence.", "Revisit any requirement still marked Not detected and plan a next learning step."]),
    ]
    return [
        {"day": day, "title": title, "tasks": tasks, "evidence": first_gap or demonstrated}
        for day, (title, tasks) in enumerate(day_tasks, start=1)
    ]


def generate_career_guidance(resume_text: str, job_description: str, extractor: SkillExtractor) -> dict[str, Any]:
    """Build a transparent, rule-based report from explicit resume and JD evidence."""
    if not isinstance(job_description, str) or not job_description.strip():
        raise ValueError("A job description is required for job-specific suitability.")
    if len(job_description) > MAX_INPUT_CHARACTERS:
        raise ValueError("The job description exceeds the 100,000-character limit.")

    resume = unicodedata.normalize("NFKC", resume_text)
    job = unicodedata.normalize("NFKC", job_description)
    sections = _resume_sections(resume)
    requirements = _extract_job_requirements(job, extractor)
    skill_comparison = extractor.compare(resume, job)
    all_resume_skills = skill_comparison["resume_detected"]
    resume_by_name = {item["skill"].casefold(): item for item in all_resume_skills}
    job_skill_requirements = requirements["required_skills"] + requirements["preferred_skills"]

    skill_assessments: list[dict[str, Any]] = []
    for requirement in job_skill_requirements:
        resume_match = resume_by_name.get(requirement["skill"].casefold())
        evidence = ""
        if resume_match:
            start = max(0, resume.rfind("\n", 0, resume_match["start"]) + 1)
            end = resume.find("\n", resume_match["end"])
            evidence = _clean(resume[start:end if end >= 0 else len(resume)], 240)
        skill_assessments.append({
            "kind": "skill", "text": requirement["skill"], "skill": requirement["skill"],
            "category": requirement["category"], "priority": requirement["priority"],
            "weight": 3 if requirement["priority"] == "required" else 1,
            "status": "met" if resume_match else "not_detected",
            "job_description_evidence": requirement["job_description_evidence"],
            "resume_evidence": evidence,
            "explanation": "Canonical skill or documented alias detected in the resume." if resume_match else "Skill phrase was not detected; this does not prove the student lacks the skill.",
        })

    non_skill_assessments = _assess_non_skill_requirements(requirements, sections, all_resume_skills)
    practical_skills = {
        item["skill"].casefold()
        for item in extractor.extract("\n".join(sections.get(key, "") for key in ("projects", "experience")))
    }
    assessed = skill_assessments + non_skill_assessments
    total_weight = sum(item["weight"] for item in assessed)
    earned_weight = sum(item["weight"] * (1.0 if item["status"] == "met" else 0.5 if item["status"] == "partially_detected" else 0.0) for item in assessed)
    score = round(100 * earned_weight / total_weight) if total_weight else None
    status = _status_label(score)
    missing = sorted(
        (item for item in assessed if item["status"] != "met"),
        key=lambda item: (item["priority"] != "required", item["status"] == "partially_detected", -item["weight"]),
    )[:8]
    matched_count = sum(item["status"] == "met" for item in assessed)
    if score is None:
        explanation = "The supplied job description did not expose enough specific skills, responsibilities, experience, or education requirements to calculate a meaningful match."
    else:
        first_gap = next((item for item in missing if item["priority"] == "required"), missing[0] if missing else None)
        first_match = next((item for item in assessed if item["status"] == "met" and item.get("resume_evidence")), None)
        explanation = f"Resume evidence was detected for {matched_count} of {len(assessed)} assessable requirements."
        if first_match:
            explanation += f" For example, {first_match['text']} appears in: “{first_match['resume_evidence']}”."
        if first_gap:
            explanation += f" The most important item not detected is: {first_gap['text']}."

    matched_skills = []
    missing_skills = []
    for item in skill_assessments:
        if item["status"] == "met":
            matched_skills.append({
                "skill": item["skill"], "category": item["category"], "priority": item["priority"],
                "resume_evidence": item["resume_evidence"], "job_description_evidence": item["job_description_evidence"],
            })
        else:
            missing_skills.append({
                "skill": item["skill"], "category": item["category"], "priority": item["priority"],
                "resume_evidence": "", "job_description_evidence": item["job_description_evidence"],
            })
    resume_only = [
        {"skill": item["skill"], "category": item["category"], "resume_evidence": _clean(item["evidence"], 240), "job_description_evidence": ""}
        for item in skill_comparison["resume_only"][:12]
    ]

    improvements = _improvements(missing_skills, matched_skills, non_skill_assessments, practical_skills, sections)
    technical_topics = []
    for item in skill_assessments:
        evidence_in_practice = item["skill"].casefold() in practical_skills
        if item["status"] == "met" and evidence_in_practice:
            state = "Demonstrated in Projects or Experience"
            priority_label = "Medium"
        elif item["status"] == "met":
            state = "Mentioned; practical example not detected"
            priority_label = "Medium"
        else:
            state = "Not detected in resume"
            priority_label = "High" if item["priority"] == "required" else "Low"
        technical_topics.append({
            "topic": item["skill"], "priority": priority_label, "status": state,
            "reason": f"{item['priority'].capitalize()} JD requirement: {item['job_description_evidence']} Resume evidence: {item['resume_evidence'] or 'Not detected in resume.'}",
        })
    technical_topics = technical_topics[:10]
    coding_practice = _coding_practice(job_skill_requirements)
    interview_questions = _interview_questions(
        skill_assessments,
        matched_skills,
        sections,
        requirements["job_title"],
    )
    project_examples = _project_examples(sections.get("projects", ""))
    roadmap = _roadmap(missing_skills, matched_skills, coding_practice, project_examples)
    missing_requirements = [
        {key: item[key] for key in ("kind", "text", "priority", "status", "job_description_evidence", "resume_evidence", "explanation")}
        for item in missing
    ]
    return {
        "job_suitability": {
            "score": score,
            "status": status,
            "explanation": explanation,
            "method": "Weighted evidence coverage: required skills 3 points each, preferred skills 1, and each responsibility, experience, or education item 2. A partial responsibility match earns half its weight. Score = earned points / assessable points. No ATS proxy or cosine similarity is used.",
            "matched_requirement_count": matched_count,
            "assessable_requirement_count": len(assessed),
            "missing_requirements": missing_requirements,
        },
        "job_requirements": requirements,
        "skill_match": {
            "in_resume": matched_skills[:MAX_SKILLS_PER_GROUP],
            "missing_from_resume": missing_skills[:MAX_SKILLS_PER_GROUP],
            "resume_only": resume_only,
            "interpretation": "Not detected means no listed phrase or alias was found in the extracted text; it is not proof of missing ability.",
        },
        "resume_improvements": improvements,
        "preparation": {
            "technical_topics": technical_topics,
            "interview_questions": interview_questions,
            "coding_practice": coding_practice,
            "roadmap": roadmap,
        },
    }
