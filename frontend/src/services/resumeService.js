import { apiRequest } from './api';
import { MAX_RESUME_SIZE, validateResumeFile } from './resumeAnalysis';

const MAX_JOB_DESCRIPTION_CHARACTERS = 100_000;

function finiteNumber(value, minimum = -Infinity, maximum = Infinity) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

function list(value, normalize, limit = 24) {
  return Array.isArray(value) ? value.slice(0, limit).map(normalize).filter(Boolean) : [];
}

function normalizeSkill(item) {
  if (!item || typeof item !== 'object' || !text(item.skill)) return null;
  return {
    skill: text(item.skill),
    category: text(item.category),
    priority: text(item.priority) || 'unknown',
    resumeEvidence: text(item.resumeEvidence ?? item.resume_evidence),
    jobDescriptionEvidence: text(item.jobDescriptionEvidence ?? item.job_description_evidence),
  };
}

function normalizeRequirement(item) {
  if (!item || typeof item !== 'object' || !text(item.text ?? item.skill)) return null;
  return {
    kind: text(item.kind) || 'requirement',
    text: text(item.text ?? item.skill),
    skill: text(item.skill),
    category: text(item.category),
    priority: text(item.priority) || 'unknown',
    status: text(item.status) || 'unknown',
    jobDescriptionEvidence: text(item.jobDescriptionEvidence ?? item.job_description_evidence),
    resumeEvidence: text(item.resumeEvidence ?? item.resume_evidence),
    explanation: text(item.explanation),
  };
}

function normalizeGuidance(guidance = {}) {
  const suitability = guidance.jobSuitability || guidance.job_suitability || {};
  const requirements = guidance.jobRequirements || guidance.job_requirements || {};
  const skillMatch = guidance.skillMatch || guidance.skill_match || {};
  const preparation = guidance.preparation || {};
  return {
    jobTitle: text(guidance.jobTitle ?? requirements.job_title),
    jobSuitability: {
      score: finiteNumber(suitability.score ?? suitability.match_percentage, 0, 100),
      status: text(suitability.status) || 'Not enough evidence',
      explanation: text(suitability.explanation),
      method: text(suitability.method),
      matchedRequirementCount: finiteNumber(suitability.matchedRequirementCount ?? suitability.matched_requirement_count, 0, 1000) ?? 0,
      assessableRequirementCount: finiteNumber(suitability.assessableRequirementCount ?? suitability.assessable_requirement_count, 0, 1000) ?? 0,
      missingRequirements: list(suitability.missingRequirements ?? suitability.missing_requirements, normalizeRequirement, 8),
    },
    jobRequirements: {
      requiredSkills: list(requirements.requiredSkills ?? requirements.required_skills, normalizeSkill),
      preferredSkills: list(requirements.preferredSkills ?? requirements.preferred_skills, normalizeSkill),
      responsibilities: list(requirements.responsibilities, normalizeRequirement, 12),
      experience: list(requirements.experience, normalizeRequirement, 12),
      education: list(requirements.education, normalizeRequirement, 12),
      toolsAndTechnologies: list(requirements.toolsAndTechnologies ?? requirements.tools_and_technologies, normalizeSkill),
      importantKeywords: list(requirements.importantKeywords ?? requirements.important_keywords, (item) => text(item), 24),
    },
    skillMatch: {
      inResume: list(skillMatch.inResume ?? skillMatch.in_resume, normalizeSkill),
      missingFromResume: list(skillMatch.missingFromResume ?? skillMatch.missing_from_resume, normalizeSkill),
      resumeOnly: list(skillMatch.resumeOnly ?? skillMatch.resume_only, normalizeSkill, 12),
      interpretation: text(skillMatch.interpretation),
    },
    resumeImprovements: list(guidance.resumeImprovements ?? guidance.resume_improvements, (item) => item && ({
      section: text(item.section),
      currentContent: text(item.currentContent ?? item.current_content),
      weakness: text(item.weakness),
      recommendation: text(item.recommendation),
      example: text(item.example),
      relatedRequirement: text(item.relatedRequirement ?? item.related_requirement),
    }), 6),
    preparation: {
      technicalTopics: list(preparation.technicalTopics ?? preparation.technical_topics, (item) => item && ({
        topic: text(item.topic),
        priority: text(item.priority) || 'Medium',
        status: text(item.status),
        reason: text(item.reason),
      }), 10),
      interviewQuestions: list(preparation.interviewQuestions ?? preparation.interview_questions, (item) => item && ({
        type: text(item.type),
        question: text(item.question),
        answerGuidance: text(item.answerGuidance ?? item.answer_guidance),
        evidence: text(item.evidence),
      }), 8),
      codingPractice: list(preparation.codingPractice ?? preparation.coding_practice, (item) => item && ({
        topic: text(item.topic),
        problem: text(item.problem),
        difficulty: text(item.difficulty) || 'Practice',
        why: text(item.why),
      }), 4),
      roadmap: list(preparation.roadmap, (item) => item && ({
        day: finiteNumber(item.day, 1, 14) ?? 1,
        title: text(item.title),
        tasks: list(item.tasks, (task) => text(task), 5),
        evidence: text(item.evidence),
      }), 14),
    },
  };
}

export function normalizeResumeAnalysis(record = {}) {
  const rawGuidance = record.careerGuidance || record.career_guidance;
  const modelAvailability = record.modelAvailability || record.model_availability || {};
  return {
    id: text(record.id),
    fileName: text(record.fileName) || 'Resume',
    status: text(record.status) || 'completed',
    uploadedAt: record.uploadedAt || record.createdAt || null,
    analyzedAt: record.analyzedAt || null,
    jobSuitabilityScore: finiteNumber(record.jobSuitabilityScore, 0, 100),
    jobSuitabilityStatus: text(record.jobSuitabilityStatus),
    resumeQualityScore: finiteNumber(record.resumeQualityScore, 0, 100),
    resumeQualityChecks: list(record.resumeQualityChecks, (item) => item && ({
      key: text(item.key),
      label: text(item.label),
      found: item.found === true,
      weight: finiteNumber(item.weight, 0, 100) ?? 0,
    }), 12),
    jobMatchScore: finiteNumber(record.jobMatchScore, 0, 100),
    jobMatchMatchedSkillCount: finiteNumber(record.jobMatchMatchedSkillCount, 0, 1000) ?? 0,
    targetSkillCount: finiteNumber(record.targetSkillCount, 0, 1000) ?? 0,
    skillReadinessScore: finiteNumber(record.skillReadinessScore, 0, 100),
    practicalEvidenceSkillCount: finiteNumber(record.practicalEvidenceSkillCount, 0, 1000) ?? 0,
    atsScoreProxy: finiteNumber(record.atsScoreProxy),
    semanticSimilarity: finiteNumber(record.semanticSimilarity, -1, 1),
    resumeCategory: text(record.resumeCategory),
    modelAvailability: {
      atsScoreProxy: modelAvailability.atsScoreProxy === true,
      semanticSimilarity: modelAvailability.semanticSimilarity === true,
      resumeCategory: modelAvailability.resumeCategory === true,
      skillDictionary: modelAvailability.skillDictionary === true,
    },
    careerGuidance: rawGuidance && typeof rawGuidance === 'object' ? normalizeGuidance(rawGuidance) : null,
  };
}

export { MAX_RESUME_SIZE, validateResumeFile };

export async function analyzeResume({ file, jobDescription }) {
  const validation = validateResumeFile(file);
  if (!validation.valid) throw new Error(validation.error);
  if (typeof jobDescription !== 'string' || !jobDescription.trim()) {
    throw new Error('Add a job description before starting the analysis.');
  }
  if (jobDescription.length > MAX_JOB_DESCRIPTION_CHARACTERS) {
    throw new Error(`The job description must be ${MAX_JOB_DESCRIPTION_CHARACTERS.toLocaleString()} characters or fewer.`);
  }

  const form = new FormData();
  form.append('resume', file, file.name);
  form.append('jobDescription', jobDescription.trim());
  const response = await apiRequest('/resume/analyze', { method: 'POST', body: form });
  return normalizeResumeAnalysis(response.data);
}

export async function getResumeAnalysisHistory({ page = 1, limit = 10 } = {}) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const response = await apiRequest('/resume/history?' + query.toString());
  return {
    ...response.data,
    items: list(response.data?.items, (item) => normalizeResumeAnalysis(item), limit),
  };
}

export async function getResumeAnalysis(id) {
  const response = await apiRequest('/resume/' + encodeURIComponent(id));
  return normalizeResumeAnalysis(response.data);
}

export async function deleteResumeAnalysis(id) {
  return apiRequest('/resume/' + encodeURIComponent(id), { method: 'DELETE' });
}

function reportFilename(disposition, fallback) {
  const extended = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  const candidate = extended ? decodeURIComponent(extended) : plain;
  return candidate || (fallback.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-') + '-analysis.pdf');
}

export async function downloadAnalysisReport(analysis) {
  if (!analysis?.id) throw new Error('This saved analysis does not have a downloadable report.');
  const response = await apiRequest(`/resume/${encodeURIComponent(analysis.id)}/report`, { responseType: 'blob' });
  if (!(response.data instanceof Blob) || response.data.type !== 'application/pdf') {
    throw new Error('The report service did not return a PDF file.');
  }
  const objectUrl = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = reportFilename(response.headers.get('content-disposition'), analysis.fileName || 'resume');
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
