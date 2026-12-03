import { apiRequest } from './api';
import { MAX_RESUME_SIZE, validateResumeFile } from './resumeAnalysis';

const MAX_JOB_DESCRIPTION_CHARACTERS = 100_000;

function finiteNumber(value, minimum = -Infinity, maximum = Infinity) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
    ? value
    : null;
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

function normalizeStrength(item) {
  return {
    skill: text(item?.skill),
    statement: text(item?.statement),
    resumeEvidence: text(item?.resumeEvidence ?? item?.resume_evidence),
    jobDescriptionEvidence: text(item?.jobDescriptionEvidence ?? item?.job_description_evidence),
  };
}

function normalizeSuggestion(item) {
  return {
    skill: text(item?.skill),
    jobDescriptionEvidence: text(item?.jobDescriptionEvidence ?? item?.job_description_evidence),
    suggestion: text(item?.suggestion),
  };
}

export function normalizeResumeAnalysis(record = {}) {
  const analysis = record.analysis || {};
  const scores = analysis.scores || {};
  const skills = analysis.skills || {};
  const rawMatched = Array.isArray(skills.matched) ? skills.matched : [];
  const rawMissing = Array.isArray(skills.missing_from_resume) ? skills.missing_from_resume : [];
  const matchedSkills = rawMatched.length
    ? rawMatched.map((item) => text(item?.skill)).filter(Boolean)
    : (Array.isArray(record.matchedSkills) ? record.matchedSkills : []);
  const missingSkills = rawMissing.length
    ? rawMissing.map((item) => text(item?.skill)).filter(Boolean)
    : (Array.isArray(record.missingSkills) ? record.missingSkills : []);
  const strengths = Array.isArray(record.strengths)
    ? record.strengths.map(normalizeStrength)
    : (Array.isArray(analysis.evidence?.strengths) ? analysis.evidence.strengths.map(normalizeStrength) : []);
  const suggestions = Array.isArray(record.improvementSuggestions)
    ? record.improvementSuggestions.map(normalizeSuggestion)
    : (Array.isArray(analysis.evidence?.improvement_suggestions)
      ? analysis.evidence.improvement_suggestions.map(normalizeSuggestion)
      : []);
  const rawAvailability = record.modelAvailability || analysis.model_availability || {};
  const compatibilityScore = finiteNumber(scores.compatibility_score ?? record.compatibilityScore);
  const atsScoreProxy = finiteNumber(record.atsScoreProxy ?? scores.ats_score_proxy?.value);
  const semanticSimilarity = finiteNumber(record.semanticSimilarity ?? scores.semantic_similarity?.value, -1, 1);
  const resumeQualityScore = finiteNumber(record.resumeQualityScore ?? scores.resume_quality?.value, 0, 100);
  const jobMatchScore = finiteNumber(record.jobMatchScore ?? scores.job_match?.value, 0, 100);
  const skillReadinessScore = finiteNumber(record.skillReadinessScore ?? scores.skill_readiness?.value, 0, 100);
  const resumeQualityChecks = Array.isArray(record.resumeQualityChecks)
    ? record.resumeQualityChecks
    : (Array.isArray(scores.resume_quality?.checks) ? scores.resume_quality.checks : []);
  const category = record.resumeCategory ?? analysis.resume_category?.value;

  return {
    id: text(record.id),
    fileName: text(record.fileName) || 'Resume',
    status: text(record.status) || 'completed',
    uploadedAt: record.uploadedAt || record.createdAt || null,
    analyzedAt: record.analyzedAt || null,
    compatibilityScore,
    compatibilityReason: text(scores.compatibility_score_reason)
      || 'The configured service does not provide a supervised resume/job compatibility score.',
    resumeQualityScore,
    resumeQualityMethod: text(scores.resume_quality?.method)
      || 'Weighted presence checks for contact details and common resume sections; text extraction only.',
    resumeQualityChecks: resumeQualityChecks.map((item) => ({
      key: text(item?.key),
      label: text(item?.label),
      found: item?.found === true,
      weight: finiteNumber(item?.weight, 0, 100) ?? 0,
    })).filter((item) => item.key && item.label),
    jobMatchScore,
    jobMatchMethod: text(scores.job_match?.method)
      || 'Matched explicit skill phrases divided by skill phrases detected in the job description; literal dictionary matching.',
    matchedTargetSkillCount: finiteNumber(scores.job_match?.matched_skill_count, 0, 1000)
      ?? matchedSkills.length,
    targetSkillCount: finiteNumber(record.targetSkillCount ?? scores.job_match?.required_skill_count, 0, 1000) ?? 0,
    skillReadinessScore,
    skillReadinessMethod: text(scores.skill_readiness?.method)
      || 'Job-description skill phrases also mentioned under Projects or Experience, divided by detected job-description skill phrases; text evidence only.',
    practicalEvidenceSkillCount: finiteNumber(record.practicalEvidenceSkillCount ?? scores.skill_readiness?.practical_evidence_count, 0, 1000) ?? 0,
    atsScoreProxy,
    atsScoreScale: text(scores.ats_score_proxy?.scale)
      || 'Source dataset ATS score scale; resume text only.',
    semanticSimilarity,
    semanticMeasure: text(scores.semantic_similarity?.measure)
      || 'Uncalibrated cosine similarity between resume and job-description embeddings.',
    resumeCategory: typeof category === 'string' ? category : null,
    matchedSkills: [...new Set(matchedSkills)],
    missingSkills: [...new Set(missingSkills)],
    strengths: strengths.filter((item) => item.statement || item.skill),
    improvementSuggestions: suggestions.filter((item) => item.suggestion || item.skill),
    warnings: Array.isArray(record.analysisWarnings)
      ? record.analysisWarnings.filter((item) => typeof item === 'string')
      : (Array.isArray(analysis.warnings) ? analysis.warnings.filter((item) => typeof item === 'string') : []),
    modelAvailability: {
      atsScoreProxy: rawAvailability.atsScoreProxy === true || rawAvailability.ats_score_proxy === true,
      semanticSimilarity: rawAvailability.semanticSimilarity === true || rawAvailability.semantic_similarity === true,
      resumeCategory: rawAvailability.resumeCategory === true || rawAvailability.resume_category === true,
      skillDictionary: rawAvailability.skillDictionary === true || rawAvailability.skill_dictionary === true,
    },
    resumeCharacters: finiteNumber(record.resumeCharacters ?? analysis.input_summary?.resume_characters, 0),
    jobDescriptionCharacters: finiteNumber(record.jobDescriptionCharacters ?? analysis.input_summary?.job_description_characters, 0),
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
  return response.data;
}

export async function getResumeAnalysis(id) {
  const response = await apiRequest('/resume/' + encodeURIComponent(id));
  return normalizeResumeAnalysis(response.data);
}

export async function deleteResumeAnalysis(id) {
  return apiRequest('/resume/' + encodeURIComponent(id), { method: 'DELETE' });
}

export function downloadAnalysisReport(analysis) {
  const formatNumber = (value) => (typeof value === 'number' ? String(Number(value.toFixed(4))) : 'Not available');
  const lines = [
    'InterviewVerse AI - Resume Analyzer report',
    '===========================================',
    '',
    `Resume file: ${analysis.fileName}`,
    `Analysis status: ${analysis.status}`,
    `Analyzed at: ${analysis.analyzedAt ? new Date(analysis.analyzedAt).toLocaleString() : 'Not available'}`,
    '',
    'Resume quality',
    `${formatNumber(analysis.resumeQualityScore)} / 100`,
    analysis.resumeQualityMethod,
    ...(analysis.resumeQualityChecks.length
      ? analysis.resumeQualityChecks.map((item) => `- ${item.label} (${item.weight} points): ${item.found ? 'Found' : 'Not detected'}`)
      : ['- Section checklist is not available for this saved analysis.']),
    '',
    'Job match',
    `${formatNumber(analysis.jobMatchScore)} / 100`,
    analysis.targetSkillCount
      ? `${analysis.matchedTargetSkillCount} of ${analysis.targetSkillCount} detected job-description skill phrases were found in the resume.`
      : 'No supported job-description skill phrases were detected; this score is unavailable.',
    analysis.jobMatchMethod,
    '',
    'Skill readiness',
    `${formatNumber(analysis.skillReadinessScore)} / 100`,
    analysis.targetSkillCount
      ? `${analysis.practicalEvidenceSkillCount} of ${analysis.targetSkillCount} detected job-description skill phrases also appear under Projects or Experience.`
      : 'No supported job-description skill phrases were detected; this score is unavailable.',
    analysis.skillReadinessMethod,
    'These three scores are separate indicators and are not combined into an ATS score or hiring probability.',
    '',
    'ATS score proxy (resume text only)',
    `${formatNumber(analysis.atsScoreProxy)} - ${analysis.atsScoreScale}`,
    'This proxy is not a resume/job compatibility score or a hiring probability.',
    '',
    'Sentence-BERT cosine similarity',
    `${formatNumber(analysis.semanticSimilarity)} - ${analysis.semanticMeasure}`,
    '',
    `Predicted resume category: ${analysis.resumeCategory || 'Not available'}`,
    '',
    'Matched skills',
    ...(analysis.matchedSkills.length ? analysis.matchedSkills.map((skill) => `- ${skill}`) : ['- None detected from the configured skills dictionary.']),
    '',
    'Job-description skills not detected in the resume',
    ...(analysis.missingSkills.length ? analysis.missingSkills.map((skill) => `- ${skill}`) : ['- None detected.']),
    '',
    'Resume strengths',
    ...(analysis.strengths.length
      ? analysis.strengths.map((item) => `- ${item.statement}${item.resumeEvidence ? ` Resume evidence: ${item.resumeEvidence}.` : ''}`)
      : ['- No evidence-based strengths were returned.']),
    '',
    'Improvement suggestions',
    ...(analysis.improvementSuggestions.length
      ? analysis.improvementSuggestions.map((item) => `- ${item.suggestion}`)
      : ['- No suggestions were returned.']),
    '',
    'Model warnings',
    ...(analysis.warnings.length ? analysis.warnings.map((warning) => `- ${warning}`) : ['- None.']),
    '',
    'This report contains analysis signals only. Similarity and ATS proxy values are not hiring probabilities. Verify every suggestion against your experience.',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = (analysis.fileName || 'resume')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'resume';
  anchor.href = url;
  anchor.download = safeName + '-analysis.txt';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
