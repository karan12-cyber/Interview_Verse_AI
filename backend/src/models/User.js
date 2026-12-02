const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, select: false },
  role: { type: String, enum: ['student', 'admin'], default: 'student', index: true },
  targetRole: { type: String, trim: true, maxlength: 100, default: '' },
  avatarUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  education: { type: String, trim: true, maxlength: 160, default: '' },
  experienceLevel: { type: String, enum: ['', 'entry', 'mid', 'senior'], default: '' },
  location: { type: String, trim: true, maxlength: 120, default: '' },
  bio: { type: String, trim: true, maxlength: 500, default: '' },
  googleId: { type: String, select: false },
  isVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true, index: true },
  otpCode: { type: String, select: false },
  otpExpires: { type: Date, select: false },
}, { timestamps: true, collection: 'users' });

userSchema.index({ role: 1, isActive: 1 });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
