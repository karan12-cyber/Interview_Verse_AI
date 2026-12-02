const mongoose = require('mongoose');

const resumeAnalysisSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  fileName: { type: String, required: true, trim: true, maxlength: 255 },
  status: { type: String, enum: ['uploaded', 'processing', 'completed', 'failed'], default: 'completed', index: true },
  score: { type: Number, min: 0, max: 100, default: null },
  scoreSource: { type: String, enum: ['local_rule_based', 'server_evaluated', 'none'], default: 'none' },
  analyzedAt: { type: Date, default: Date.now },
}, { timestamps: true, collection: 'resume_analyses' });

resumeAnalysisSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.models.ResumeAnalysis || mongoose.model('ResumeAnalysis', resumeAnalysisSchema);
