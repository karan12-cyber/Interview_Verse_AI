const mongoose = require('mongoose');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const AppError = require('../utils/AppError');
const { getPagination } = require('../utils/pagination');
const { analyzeResumeUpload, validateJobDescription } = require('../services/resumeAnalyzerService');

const DETAIL_PROJECTION = [
  'fileName', 'status', 'score', 'scoreSource', 'resumeQualityScore', 'jobMatchScore', 'skillReadinessScore',
  'resumeQualityChecks', 'targetSkillCount', 'practicalEvidenceSkillCount', 'atsScoreProxy', 'semanticSimilarity', 'resumeCategory',
  'matchedSkills', 'missingSkills', 'strengths', 'improvementSuggestions', 'analysisWarnings', 'modelAvailability',
  'resumeCharacters', 'jobDescriptionCharacters', 'analyzedAt', 'createdAt', 'updatedAt',
].join(' ');

function cleanString(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function finiteNumber(value, minimum = -Infinity, maximum = Infinity) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

function uniqueStrings(values, maxItems = 100) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map((value) => cleanString(value, 200)).filter(Boolean))].slice(0, maxItems);
}

function normalizeAnalysis(rawResult) {
  const rawSkills = rawResult.skills || {};
  const rawScores = rawResult.scores || {};
  const matched = (Array.isArray(rawSkills.matched) ? rawSkills.matched : [])
    .map((item) => ({
      skill: cleanString(item?.skill, 200),
      resumeEvidence: cleanString(item?.resume_evidence, 200),
      jobDescriptionEvidence: cleanString(item?.job_description_evidence, 200),
    }))
    .filter((item) => item.skill && item.resumeEvidence && item.jobDescriptionEvidence)
    .slice(0, 100);
  const missing = (Array.isArray(rawSkills.missing_from_resume) ? rawSkills.missing_from_resume : [])
    .map((item) => ({
      skill: cleanString(item?.skill, 200),
      jobDescriptionEvidence: cleanString(item?.job_description_evidence, 200),
    }))
    .filter((item) => item.skill && item.jobDescriptionEvidence)
    .slice(0, 100);
  const atsScoreProxy = finiteNumber(rawResult.scores?.ats_score_proxy?.value);
  const semanticSimilarity = finiteNumber(rawResult.scores?.semantic_similarity?.value, -1, 1);
  const resumeQualityScore = finiteNumber(rawScores.resume_quality?.value, 0, 100);
  const jobMatchScore = finiteNumber(rawScores.job_match?.value, 0, 100);
  const skillReadinessScore = finiteNumber(rawScores.skill_readiness?.value, 0, 100);
  const resumeQualityChecks = (Array.isArray(rawScores.resume_quality?.checks) ? rawScores.resume_quality.checks : [])
    .map((item) => ({
      key: cleanString(item?.key, 40),
      label: cleanString(item?.label, 100),
      found: item?.found === true,
      weight: finiteNumber(item?.weight, 0, 100) ?? 0,
    }))
    .filter((item) => item.key && item.label)
    .slice(0, 20);
  const targetSkillCount = finiteNumber(rawScores.job_match?.required_skill_count, 0, 1000) ?? 0;
  const matchedTargetSkillCount = finiteNumber(rawScores.job_match?.matched_skill_count, 0, 1000) ?? matched.length;
  const practicalEvidenceSkillCount = finiteNumber(rawScores.skill_readiness?.practical_evidence_count, 0, 1000) ?? 0;
  const resumeCategory = cleanString(rawResult.resume_category?.value, 160) || null;
  const warnings = uniqueStrings(rawResult.warnings, 20).map((warning) => warning.slice(0, 300));
  const resumeDetected = Array.isArray(rawSkills.resume_detected)
    ? rawSkills.resume_detected.map((item) => ({
      skill: cleanString(item?.skill, 200),
      evidence: cleanString(item?.evidence, 200),
    })).filter((item) => item.skill && item.evidence).slice(0, 100)
    : [];
  const jobDetected = Array.isArray(rawSkills.job_description_detected)
    ? rawSkills.job_description_detected.map((item) => ({
      skill: cleanString(item?.skill, 200),
      evidence: cleanString(item?.evidence, 200),
    })).filter((item) => item.skill && item.evidence).slice(0, 100)
    : [];
  const resumeOnly = Array.isArray(rawSkills.resume_only)
    ? rawSkills.resume_only.map((item) => ({
      skill: cleanString(item?.skill, 200),
      evidence: cleanString(item?.evidence, 200),
    })).filter((item) => item.skill && item.evidence).slice(0, 100)
    : [];

  const strengths = matched.map((item) => ({
    skill: item.skill,
    statement: `The phrase '${item.skill}' appears in both supplied texts.`,
    resumeEvidence: item.resumeEvidence,
    jobDescriptionEvidence: item.jobDescriptionEvidence,
  }));
  const improvementSuggestions = missing.map((item) => ({
    skill: item.skill,
    jobDescriptionEvidence: item.jobDescriptionEvidence,
    suggestion: `The phrase '${item.skill}' appears in the job description but was not detected in the resume. If accurate, add a truthful example; otherwise, do not claim it.`,
  }));

  const modelAvailability = {
    atsScoreProxy: rawResult.model_availability.ats_score_proxy === true && atsScoreProxy !== null,
    semanticSimilarity: rawResult.model_availability.semantic_similarity === true && semanticSimilarity !== null,
    resumeCategory: rawResult.model_availability.resume_category === true && resumeCategory !== null,
    skillDictionary: rawResult.model_availability.skill_dictionary === true,
  };
  const skills = {
    resume_detected: resumeDetected,
    job_description_detected: jobDetected,
    matched,
    missing_from_resume: missing,
    resume_only: resumeOnly,
    dictionary: {
      id: cleanString(rawSkills.dictionary?.id, 100),
      term_count: finiteNumber(rawSkills.dictionary?.term_count, 0, 100_000),
      verification_status: cleanString(rawSkills.dictionary?.verification_status, 300),
      method: cleanString(rawSkills.dictionary?.method, 500),
    },
  };

  return {
    status: rawResult.status === 'partial' ? 'partial' : 'completed',
    scores: {
      resume_quality: {
        value: resumeQualityScore,
        method: 'Weighted presence checks for contact details and common resume sections; text extraction only.',
        checks: resumeQualityChecks,
      },
      job_match: {
        value: jobMatchScore,
        method: 'Matched explicit skill phrases divided by skill phrases detected in the job description; literal dictionary matching.',
        matched_skill_count: matchedTargetSkillCount,
        required_skill_count: targetSkillCount,
      },
      skill_readiness: {
        value: skillReadinessScore,
        method: 'Job-description skill phrases also mentioned under Projects or Experience, divided by detected job-description skill phrases; text evidence only.',
        practical_evidence_count: practicalEvidenceSkillCount,
        required_skill_count: targetSkillCount,
      },
      compatibility_score: null,
      compatibility_score_reason: 'No supervised resume/job compatibility model is available. ATS score and semantic cosine remain separate signals.',
      ats_score_proxy: {
        value: atsScoreProxy,
        scale: 'Source dataset ats_score scale; resume text only.',
        interpretation: 'Not a resume-job compatibility score or hiring probability.',
      },
      semantic_similarity: {
        value: semanticSimilarity,
        measure: 'Uncalibrated cosine similarity between Sentence-BERT embeddings.',
        interpretation: 'Not a hiring probability or decision threshold.',
      },
    },
    resume_category: {
      value: resumeCategory,
      model: 'TF-IDF + Linear SVM',
      interpretation: 'Dataset category only; not a qualification or job-fit judgment.',
    },
    skills,
    evidence: { strengths, improvement_suggestions: improvementSuggestions },
    model_availability: modelAvailability,
    warnings,
    input_summary: {
      resume_characters: finiteNumber(rawResult.input_summary?.resume_characters, 0, 100_000),
      job_description_characters: finiteNumber(rawResult.input_summary?.job_description_characters, 0, 100_000),
    },
  };
}

function serializeRecord(record, { includeDetails = false } = {}) {
  const data = {
    id: String(record._id),
    fileName: record.fileName,
    status: record.status,
    score: null,
    scoreSource: 'none',
    atsScoreProxy: typeof record.atsScoreProxy === 'number' ? record.atsScoreProxy : null,
    semanticSimilarity: typeof record.semanticSimilarity === 'number' ? record.semanticSimilarity : null,
    resumeQualityScore: typeof record.resumeQualityScore === 'number' ? record.resumeQualityScore : null,
    jobMatchScore: typeof record.jobMatchScore === 'number' ? record.jobMatchScore : null,
    skillReadinessScore: typeof record.skillReadinessScore === 'number' ? record.skillReadinessScore : null,
    targetSkillCount: typeof record.targetSkillCount === 'number' ? record.targetSkillCount : 0,
    practicalEvidenceSkillCount: typeof record.practicalEvidenceSkillCount === 'number' ? record.practicalEvidenceSkillCount : 0,
    resumeQualityChecks: record.resumeQualityChecks || [],
    resumeCategory: record.resumeCategory || null,
    matchedSkills: record.matchedSkills || [],
    missingSkills: record.missingSkills || [],
    uploadedAt: record.createdAt,
    analyzedAt: record.analyzedAt || null,
  };
  if (includeDetails) {
    data.strengths = record.strengths || [];
    data.improvementSuggestions = record.improvementSuggestions || [];
    data.analysisWarnings = record.analysisWarnings || [];
    data.modelAvailability = record.modelAvailability || {};
    data.resumeCharacters = record.resumeCharacters ?? null;
    data.jobDescriptionCharacters = record.jobDescriptionCharacters ?? null;
    data.updatedAt = record.updatedAt;
    data.analysis = {
      scores: {
        resume_quality: {
          value: data.resumeQualityScore,
          method: 'Weighted presence checks for contact details and common resume sections; text extraction only.',
          checks: data.resumeQualityChecks,
        },
        job_match: {
          value: data.jobMatchScore,
          method: 'Matched explicit skill phrases divided by skill phrases detected in the job description; literal dictionary matching.',
          matched_skill_count: record.matchedSkills?.length || 0,
          required_skill_count: data.targetSkillCount,
        },
        skill_readiness: {
          value: data.skillReadinessScore,
          method: 'Job-description skill phrases also mentioned under Projects or Experience, divided by detected job-description skill phrases; text evidence only.',
          practical_evidence_count: data.practicalEvidenceSkillCount,
          required_skill_count: data.targetSkillCount,
        },
      },
    };
  }
  return data;
}

async function analyze(req, res) {
  if (!req.file) {
    throw new AppError(422, 'Resume file is required in the "resume" field.', 'RESUME_FILE_REQUIRED');
  }
  const jobDescription = validateJobDescription(req.body?.jobDescription);
  const { fileName, result } = await analyzeResumeUpload(req.file, jobDescription);
  const analysis = normalizeAnalysis(result);
  const record = await ResumeAnalysis.create({
    userId: req.user._id,
    fileName: cleanString(fileName, 255),
    status: analysis.status,
    // Generic dashboard score intentionally stays null; the ATS proxy is stored separately.
    score: null,
    scoreSource: 'none',
    resumeQualityScore: analysis.scores.resume_quality.value,
    jobMatchScore: analysis.scores.job_match.value,
    skillReadinessScore: analysis.scores.skill_readiness.value,
    resumeQualityChecks: analysis.scores.resume_quality.checks,
    targetSkillCount: analysis.scores.job_match.required_skill_count,
    practicalEvidenceSkillCount: analysis.scores.skill_readiness.practical_evidence_count,
    atsScoreProxy: analysis.scores.ats_score_proxy.value,
    semanticSimilarity: analysis.scores.semantic_similarity.value,
    resumeCategory: analysis.resume_category.value,
    matchedSkills: uniqueStrings(analysis.skills.matched.map((item) => item.skill)),
    missingSkills: uniqueStrings(analysis.skills.missing_from_resume.map((item) => item.skill)),
    strengths: analysis.evidence.strengths,
    improvementSuggestions: analysis.evidence.improvement_suggestions,
    analysisWarnings: analysis.warnings,
    modelAvailability: analysis.model_availability,
    resumeCharacters: analysis.input_summary.resume_characters,
    jobDescriptionCharacters: analysis.input_summary.job_description_characters,
    analyzedAt: new Date(),
  });
  return res.status(201).json({
    success: true,
    message: analysis.status === 'partial' ? 'Resume analysis completed with unavailable model signals.' : 'Resume analysis completed.',
    data: { ...serializeRecord(record, { includeDetails: true }), analysis },
  });
}

async function getHistory(req, res) {
  const { page, limit, skip } = getPagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { userId: req.user._id };
  const [records, total] = await Promise.all([
    ResumeAnalysis.find(filter).select(DETAIL_PROJECTION).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    ResumeAnalysis.countDocuments(filter),
  ]);
  return res.json({
    success: true,
    message: 'Request completed.',
    data: {
      items: records.map((record) => serializeRecord(record)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    },
  });
}

function validateId(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'The requested analysis identifier is invalid.', 'INVALID_IDENTIFIER');
  }
}

async function getById(req, res) {
  validateId(req.params.id);
  const record = await ResumeAnalysis.findOne({ _id: req.params.id, userId: req.user._id })
    .select(DETAIL_PROJECTION).lean();
  if (!record) throw new AppError(404, 'Resume analysis was not found.', 'RESUME_ANALYSIS_NOT_FOUND');
  return res.json({ success: true, message: 'Request completed.', data: serializeRecord(record, { includeDetails: true }) });
}

async function deleteById(req, res) {
  validateId(req.params.id);
  const record = await ResumeAnalysis.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!record) throw new AppError(404, 'Resume analysis was not found.', 'RESUME_ANALYSIS_NOT_FOUND');
  return res.json({
    success: true,
    message: 'Resume analysis history was deleted. No uploaded file was retained.',
    data: { id: String(record._id), deleted: true },
  });
}

module.exports = { analyze, getHistory, getById, deleteById, normalizeAnalysis, serializeRecord };
