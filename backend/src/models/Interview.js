const mongoose = require('mongoose');

const skillScoreSchema = new mongoose.Schema({
  skill: { type: String, required: true, trim: true, maxlength: 80 },
  score: { type: Number, required: true, min: 0, max: 100 },
}, { _id: false });

const interviewSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  targetRole: { type: String, trim: true, maxlength: 100, default: '' },
  type: { type: String, enum: ['technical', 'behavioral', 'mixed', 'coding'], default: 'technical', index: true },
  status: { type: String, enum: ['scheduled', 'in_progress', 'completed', 'cancelled'], default: 'in_progress', index: true },
  overallScore: { type: Number, min: 0, max: 100, default: null },
  skillScores: { type: [skillScoreSchema], default: [] },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null, index: true },
  source: { type: String, enum: ['ai', 'manual', 'demo'], default: 'manual' },
}, { timestamps: true, collection: 'interviews' });

interviewSchema.index({ userId: 1, createdAt: -1 });
interviewSchema.index({ userId: 1, status: 1, completedAt: -1 });

module.exports = mongoose.models.Interview || mongoose.model('Interview', interviewSchema);
