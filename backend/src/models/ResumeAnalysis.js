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
