const mongoose = require('mongoose');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const AppError = require('../utils/AppError');
const { getPagination } = require('../utils/pagination');
const { analyzeResumeUpload, validateJobDescription, generateResumeReportPdf } = require('../services/resumeAnalyzerService');

const DETAIL_PROJECTION = [
  'fileName', 'status', 'jobSuitabilityScore', 'jobSuitabilityStatus', 'careerGuidance',
  'matchedSkills', 'missingSkills', 'analyzedAt', 'createdAt', 'updatedAt',
].join(' ');

function cleanString(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function finiteNumber(value, minimum = -Infinity, maximum = Infinity) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

function cleanList(values, normalize, maxItems) {
  if (!Array.isArray(values)) return [];
  return values.slice(0, maxItems).map(normalize).filter(Boolean);
}

function normalizeSkill(item) {
  if (!item || typeof item !== 'object') return null;
  const skill = cleanString(item.skill, 120);
  if (!skill) return null;
  return {
    skill,
    category: cleanString(item.category, 80),
    priority: ['required', 'preferred'].includes(item.priority) ? item.priority : 'unknown',
    resumeEvidence: cleanString(item.resumeEvidence ?? item.resume_evidence ?? item.evidence, 300),
    jobDescriptionEvidence: cleanString(item.jobDescriptionEvidence ?? item.job_description_evidence, 300),
  };
}

function normalizeRequirement(item, fallbackKind = 'requirement') {
  if (!item || typeof item !== 'object') return null;
  const text = cleanString(item.text ?? item.skill, 300);
  if (!text) return null;
  const status = ['met', 'partially_detected', 'not_detected', 'unknown'].includes(item.status) ? item.status : 'unknown';
  return {
    kind: cleanString(item.kind, 40) || fallbackKind,
    text,
    skill: cleanString(item.skill, 120),
    category: cleanString(item.category, 80),
    priority: ['required', 'preferred'].includes(item.priority) ? item.priority : 'unknown',
    weight: finiteNumber(item.weight, 0, 10) ?? 0,
    status,
    jobDescriptionEvidence: cleanString(item.jobDescriptionEvidence ?? item.job_description_evidence, 300),
    resumeEvidence: cleanString(item.resumeEvidence ?? item.resume_evidence, 300),
    explanation: cleanString(item.explanation, 500),
  };
}

function normalizeCareerGuidance(raw = {}) {
  const suitability = raw.job_suitability || raw.jobSuitability || {};
  const requirements = raw.job_requirements || raw.jobRequirements || {};
  const skillMatch = raw.skill_match || raw.skillMatch || {};
  const preparation = raw.preparation || {};

  const mapSkillList = (values, max = 24) => cleanList(values, normalizeSkill, max);
  const mapRequirementList = (values, kind, max = 12) => cleanList(values, (item) => normalizeRequirement(item, kind), max);

  return {
    jobTitle: cleanString(requirements.job_title ?? raw.jobTitle, 120),
    jobSuitability: {
      score: finiteNumber(suitability.score ?? suitability.match_percentage, 0, 100),
      status: cleanString(suitability.status, 40) || 'Not enough evidence',
      explanation: cleanString(suitability.explanation, 700),
      method: cleanString(suitability.method, 700),
      matchedRequirementCount: finiteNumber(suitability.matched_requirement_count ?? suitability.matchedRequirementCount, 0, 1000) ?? 0,
      assessableRequirementCount: finiteNumber(suitability.assessable_requirement_count ?? suitability.assessableRequirementCount, 0, 1000) ?? 0,
      missingRequirements: mapRequirementList(suitability.missing_requirements ?? suitability.missingRequirements, 'requirement', 8),
    },
    jobRequirements: {
      requiredSkills: mapSkillList(requirements.required_skills ?? requirements.requiredSkills),
      preferredSkills: mapSkillList(requirements.preferred_skills ?? requirements.preferredSkills),
      responsibilities: mapRequirementList(requirements.responsibilities, 'responsibility'),
      experience: mapRequirementList(requirements.experience, 'experience'),
      education: mapRequirementList(requirements.education, 'education'),
      toolsAndTechnologies: mapSkillList(requirements.tools_and_technologies ?? requirements.toolsAndTechnologies),
      importantKeywords: cleanList(requirements.important_keywords ?? requirements.importantKeywords, (value) => cleanString(value, 120), 24),
    },
    skillMatch: {
      inResume: mapSkillList(skillMatch.in_resume ?? skillMatch.inResume),
      missingFromResume: mapSkillList(skillMatch.missing_from_resume ?? skillMatch.missingFromResume),
      resumeOnly: mapSkillList(skillMatch.resume_only ?? skillMatch.resumeOnly, 12),
      interpretation: cleanString(skillMatch.interpretation, 400),
    },
    resumeImprovements: cleanList(raw.resume_improvements ?? raw.resumeImprovements, (item) => {
      if (!item || typeof item !== 'object') return null;
      return {
        section: cleanString(item.section, 80),
        currentContent: cleanString(item.current_content ?? item.currentContent, 300),
        weakness: cleanString(item.weakness, 400),
        recommendation: cleanString(item.recommendation, 500),
        example: cleanString(item.example, 400),
        relatedRequirement: cleanString(item.related_requirement ?? item.relatedRequirement, 300),
      };
    }, 6),
    preparation: {
      technicalTopics: cleanList(preparation.technical_topics ?? preparation.technicalTopics, (item) => {
        if (!item || typeof item !== 'object') return null;
        const priority = ['High', 'Medium', 'Low'].includes(item.priority) ? item.priority : 'Medium';
        return { topic: cleanString(item.topic, 120), priority, status: cleanString(item.status, 100), reason: cleanString(item.reason, 500) };
      }, 10),
      interviewQuestions: cleanList(preparation.interview_questions ?? preparation.interviewQuestions, (item) => {
        if (!item || typeof item !== 'object') return null;
        return {
          type: cleanString(item.type, 40),
          question: cleanString(item.question, 500),
          answerGuidance: cleanString(item.answer_guidance ?? item.answerGuidance, 600),
          evidence: cleanString(item.evidence, 400),
        };
      }, 8),
      codingPractice: cleanList(preparation.coding_practice ?? preparation.codingPractice, (item) => {
        if (!item || typeof item !== 'object') return null;
        const difficulty = ['Easy', 'Medium', 'Hard', 'Practice'].includes(item.difficulty) ? item.difficulty : 'Practice';
        return { topic: cleanString(item.topic, 120), problem: cleanString(item.problem, 300), difficulty, why: cleanString(item.why, 400) };
      }, 4),
      roadmap: cleanList(preparation.roadmap, (item) => {
        if (!item || typeof item !== 'object') return null;
        return {
          day: finiteNumber(item.day, 1, 14) ?? 1,
          title: cleanString(item.title, 120),
          tasks: cleanList(item.tasks, (task) => cleanString(task, 300), 5),
          evidence: cleanString(item.evidence, 200),
        };
      }, 14),
    },
  };
}

function plain(value) {
  return value && typeof value.toObject === 'function' ? value.toObject() : value;
}

function serializeRecord(record, { includeDetails = false } = {}) {
  const data = {
    id: String(record._id),
    fileName: record.fileName,
    status: record.status,
    jobSuitabilityScore: typeof record.jobSuitabilityScore === 'number' ? record.jobSuitabilityScore : null,
    jobSuitabilityStatus: record.jobSuitabilityStatus || null,
    matchedSkills: record.matchedSkills || [],
    missingSkills: record.missingSkills || [],
    uploadedAt: record.createdAt,
    analyzedAt: record.analyzedAt || null,
  };
  if (includeDetails) {
    data.careerGuidance = plain(record.careerGuidance) || null;
    data.updatedAt = record.updatedAt;
  }
  return data;
}

async function analyze(req, res) {
  if (!req.file) {
    throw new AppError(422, 'Resume file is required in the "resume" field.', 'RESUME_FILE_REQUIRED');
  }
  const jobDescription = validateJobDescription(req.body?.jobDescription);
  const { fileName, result } = await analyzeResumeUpload(req.file, jobDescription);
  const guidance = normalizeCareerGuidance(result.career_guidance);
  if (!guidance.jobSuitability.explanation && !guidance.jobSuitability.assessableRequirementCount) {
    throw new AppError(502, 'Resume Analyzer returned incomplete job guidance.', 'INVALID_ANALYZER_RESPONSE');
  }
  const record = await ResumeAnalysis.create({
    userId: req.user._id,
    fileName: cleanString(fileName, 255),
    status: 'completed',
    score: null,
    scoreSource: 'none',
    resumeQualityScore: null,
    jobMatchScore: null,
    skillReadinessScore: null,
    atsScoreProxy: null,
    semanticSimilarity: null,
    resumeCategory: null,
    jobSuitabilityScore: guidance.jobSuitability.score,
    jobSuitabilityStatus: guidance.jobSuitability.status,
    careerGuidance: guidance,
    matchedSkills: guidance.skillMatch.inResume.map((item) => item.skill),
    missingSkills: guidance.skillMatch.missingFromResume.map((item) => item.skill),
    strengths: [],
    improvementSuggestions: [],
    analysisWarnings: [],
    modelAvailability: { atsScoreProxy: false, semanticSimilarity: false, resumeCategory: false, skillDictionary: true },
    resumeCharacters: finiteNumber(result.input_summary?.resume_characters, 0, 100_000),
    jobDescriptionCharacters: finiteNumber(result.input_summary?.job_description_characters, 0, 100_000),
    analyzedAt: new Date(),
  });
  return res.status(201).json({
    success: true,
    message: 'Resume and job requirements have been reviewed. Text evidence does not verify proficiency.',
    data: serializeRecord(record, { includeDetails: true }),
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

function reportFilename(fileName) {
  const base = String(fileName || 'resume').replace(/\\/g, '/').split('/').pop().replace(/\.[^.]+$/, '');
  return (base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'resume') + '-analysis.pdf';
}

async function downloadReport(req, res) {
  validateId(req.params.id);
  const record = await ResumeAnalysis.findOne({ _id: req.params.id, userId: req.user._id })
    .select('fileName careerGuidance analyzedAt').lean();
  if (!record) throw new AppError(404, 'Resume analysis was not found.', 'RESUME_ANALYSIS_NOT_FOUND');
  if (!record.careerGuidance) {
    throw new AppError(409, 'This saved analysis predates detailed career guidance. Upload the resume again to create a new report.', 'LEGACY_REPORT_UNAVAILABLE');
  }
  const pdf = await generateResumeReportPdf({
    fileName: record.fileName,
    careerGuidance: record.careerGuidance,
    analyzedAt: record.analyzedAt || record.createdAt,
  });
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${reportFilename(record.fileName)}"`,
    'Content-Length': String(pdf.length),
    'Cache-Control': 'private, no-store',
  });
  return res.status(200).send(pdf);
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

module.exports = { analyze, getHistory, getById, downloadReport, deleteById, normalizeCareerGuidance, serializeRecord };
