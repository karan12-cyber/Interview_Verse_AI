const mongoose = require('mongoose');

const codingProblemSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  isPublished: { type: Boolean, default: false, index: true },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'easy' },
}, { timestamps: true, collection: 'coding_problems' });

module.exports = mongoose.models.CodingProblem || mongoose.model('CodingProblem', codingProblemSchema);
