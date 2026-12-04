const mongoose = require('mongoose');

const strengthSchema = new mongoose.Schema({
  skill: { type: String, required: true, maxlength: 200 },
  statement: { type: String, required: true, maxlength: 500 },
  resumeEvidence: { type: String, required: true, maxlength: 200 },
  jobDescriptionEvidence: { type: String, required: true, maxlength: 200 },
}, { _id: false });

const suggestionSchema = new mongoose.Schema({
  skill: { type: String, required: true, maxlength: 200 },
  jobDescriptionEvidence: { type: String, required: true, maxlength: 200 },
  suggestion: { type: String, required: true, maxlength: 500 },
}, { _id: false });

const requirementEvidenceSchema = new mongoose.Schema({
  kind: { type: String, trim: true, maxlength: 40 },
  text: { type: String, trim: true, maxlength: 300 },
  skill: { type: String, trim: true, maxlength: 120 },
  category: { type: String, trim: true, maxlength: 80 },
  priority: { type: String, enum: ['required', 'preferred', 'unknown'], default: 'required' },
  weight: { type: Number, min: 0, max: 10, default: 0 },
  status: { type: String, enum: ['met', 'partially_detected', 'not_detected', 'unknown'], default: 'unknown' },
  jobDescriptionEvidence: { type: String, trim: true, maxlength: 300 },
  resumeEvidence: { type: String, trim: true, maxlength: 300 },
  explanation: { type: String, trim: true, maxlength: 500 },
}, { _id: false });

const skillEvidenceSchema = new mongoose.Schema({
  skill: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, trim: true, maxlength: 80 },
  priority: { type: String, enum: ['required', 'preferred', 'unknown'], default: 'unknown' },
  resumeEvidence: { type: String, trim: true, maxlength: 300 },
  jobDescriptionEvidence: { type: String, trim: true, maxlength: 300 },
}, { _id: false });

const improvementSchema = new mongoose.Schema({
  section: { type: String, trim: true, maxlength: 80 },
  currentContent: { type: String, trim: true, maxlength: 300 },
  weakness: { type: String, trim: true, maxlength: 400 },
  recommendation: { type: String, trim: true, maxlength: 500 },
  example: { type: String, trim: true, maxlength: 400 },
  relatedRequirement: { type: String, trim: true, maxlength: 300 },
}, { _id: false });

const topicSchema = new mongoose.Schema({
  topic: { type: String, trim: true, maxlength: 120 },
  priority: { type: String, enum: ['High', 'Medium', 'Low'], default: 'Medium' },
  status: { type: String, trim: true, maxlength: 100 },
  reason: { type: String, trim: true, maxlength: 500 },
}, { _id: false });

const questionSchema = new mongoose.Schema({
  type: { type: String, trim: true, maxlength: 40 },
  question: { type: String, trim: true, maxlength: 500 },
  answerGuidance: { type: String, trim: true, maxlength: 600 },
  evidence: { type: String, trim: true, maxlength: 400 },
}, { _id: false });

const codingPracticeSchema = new mongoose.Schema({
  topic: { type: String, trim: true, maxlength: 120 },
  problem: { type: String, trim: true, maxlength: 300 },
  difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard', 'Practice'], default: 'Practice' },
  why: { type: String, trim: true, maxlength: 400 },
}, { _id: false });

const roadmapDaySchema = new mongoose.Schema({
  day: { type: Number, min: 1, max: 14 },
  title: { type: String, trim: true, maxlength: 120 },
  tasks: [{ type: String, trim: true, maxlength: 300 }],
  evidence: { type: String, trim: true, maxlength: 200 },
}, { _id: false });

const careerGuidanceSchema = new mongoose.Schema({
  jobTitle: { type: String, trim: true, maxlength: 120 },
  jobSuitability: {
    score: { type: Number, min: 0, max: 100, default: null },
    status: { type: String, trim: true, maxlength: 40 },
    explanation: { type: String, trim: true, maxlength: 700 },
    method: { type: String, trim: true, maxlength: 700 },
    matchedRequirementCount: { type: Number, min: 0, default: 0 },
    assessableRequirementCount: { type: Number, min: 0, default: 0 },
    missingRequirements: [requirementEvidenceSchema],
  },
  jobRequirements: {
    requiredSkills: [skillEvidenceSchema],
    preferredSkills: [skillEvidenceSchema],
    responsibilities: [requirementEvidenceSchema],
    experience: [requirementEvidenceSchema],
    education: [requirementEvidenceSchema],
    toolsAndTechnologies: [skillEvidenceSchema],
    importantKeywords: [{ type: String, trim: true, maxlength: 120 }],
  },
  skillMatch: {
    inResume: [skillEvidenceSchema],
    missingFromResume: [skillEvidenceSchema],
    resumeOnly: [skillEvidenceSchema],
    interpretation: { type: String, trim: true, maxlength: 400 },
  },
  resumeImprovements: [improvementSchema],
  preparation: {
    technicalTopics: [topicSchema],
    interviewQuestions: [questionSchema],
    codingPractice: [codingPracticeSchema],
    roadmap: [roadmapDaySchema],
  },
}, { _id: false });

const resumeAnalysisSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  fileName: { type: String, required: true, trim: true, maxlength: 255 },
  status: { type: String, enum: ['uploaded', 'processing', 'completed', 'partial', 'failed'], default: 'completed', index: true },
  // `score` remains null for analyzer-created records: ATS proxy is not a compatibility score.
  score: { type: Number, min: 0, max: 100, default: null },
  scoreSource: { type: String, enum: ['local_rule_based', 'server_evaluated', 'none'], default: 'none' },
  resumeQualityScore: { type: Number, min: 0, max: 100, default: null },
  jobMatchScore: { type: Number, min: 0, max: 100, default: null },
  skillReadinessScore: { type: Number, min: 0, max: 100, default: null },
  resumeQualityChecks: [{
    key: { type: String, trim: true, maxlength: 40 },
    label: { type: String, trim: true, maxlength: 100 },
    found: { type: Boolean, default: false },
    weight: { type: Number, min: 0, max: 100, default: 0 },
  }],
  jobMatchMatchedSkillCount: { type: Number, min: 0, default: 0 },
  targetSkillCount: { type: Number, min: 0, default: 0 },
  practicalEvidenceSkillCount: { type: Number, min: 0, default: 0 },
  atsScoreProxy: { type: Number, default: null },
  semanticSimilarity: { type: Number, min: -1, max: 1, default: null },
  resumeCategory: { type: String, trim: true, maxlength: 160, default: null },
  matchedSkills: [{ type: String, trim: true, maxlength: 200 }],
  missingSkills: [{ type: String, trim: true, maxlength: 200 }],
  strengths: { type: [strengthSchema], default: [] },
  improvementSuggestions: { type: [suggestionSchema], default: [] },
  analysisWarnings: [{ type: String, trim: true, maxlength: 300 }],
  jobSuitabilityScore: { type: Number, min: 0, max: 100, default: null },
  jobSuitabilityStatus: { type: String, trim: true, maxlength: 40, default: null },
  careerGuidance: { type: careerGuidanceSchema, default: null },
  modelAvailability: {
    atsScoreProxy: { type: Boolean, default: false },
    semanticSimilarity: { type: Boolean, default: false },
    resumeCategory: { type: Boolean, default: false },
    skillDictionary: { type: Boolean, default: false },
  },
  resumeCharacters: { type: Number, min: 0, default: null },
  jobDescriptionCharacters: { type: Number, min: 0, default: null },
  analyzedAt: { type: Date, default: Date.now },
}, { timestamps: true, collection: 'resume_analyses' });

resumeAnalysisSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.models.ResumeAnalysis || mongoose.model('ResumeAnalysis', resumeAnalysisSchema);
