const mongoose = require('mongoose');

const codingSubmissionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  problemId: { type: mongoose.Schema.Types.ObjectId, ref: 'CodingProblem', default: null },
  problemTitle: { type: String, trim: true, maxlength: 160, default: '' },
  status: { type: String, enum: ['accepted', 'failed', 'error'], required: true, index: true },
  submittedAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true, collection: 'coding_submissions' });

codingSubmissionSchema.index({ userId: 1, submittedAt: -1 });

module.exports = mongoose.models.CodingSubmission || mongoose.model('CodingSubmission', codingSubmissionSchema);
