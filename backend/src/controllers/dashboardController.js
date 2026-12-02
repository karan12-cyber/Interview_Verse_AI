const User = require('../models/User');
const Interview = require('../models/Interview');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const AppError = require('../utils/AppError');
const { getOverview, getAnalytics, getRecentActivity } = require('../services/dashboardService');
const { validateProfileUpdate, validateResumeRecord } = require('../validators/dashboardValidators');
const { getPagination, getSort } = require('../utils/pagination');
const { sendSuccess } = require('../utils/response');

const PROFILE_PROJECTION = 'name email role targetRole avatarUrl education experienceLevel location bio';

function serializeProfile(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    targetRole: user.targetRole || '',
    avatarUrl: user.avatarUrl || '',
    education: user.education || '',
    experienceLevel: user.experienceLevel || '',
    location: user.location || '',
    bio: user.bio || '',
  };
}

async function getOverviewHandler(req, res) {
  return sendSuccess(res, await getOverview(req.user));
}

async function getProfile(req, res) {
  const user = await User.findById(req.user._id).select(PROFILE_PROJECTION).lean();
  if (!user) throw new AppError(404, 'Student profile was not found.', 'PROFILE_NOT_FOUND');
  return sendSuccess(res, serializeProfile(user));
}

async function updateProfile(req, res) {
  const update = validateProfileUpdate(req.body);
  const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, {
    new: true,
    runValidators: true,
  }).select(PROFILE_PROJECTION).lean();
  if (!user) throw new AppError(404, 'Student profile was not found.', 'PROFILE_NOT_FOUND');
  return sendSuccess(res, serializeProfile(user), 'Your profile has been updated.');
}

async function getInterviews(req, res) {
  const { page, limit, skip } = getPagination(req.query);
  const sort = getSort(req.query, {
    date: 'createdAt',
    title: 'title',
    status: 'status',
    score: 'overallScore',
  });
  const filter = { userId: req.user._id };
  const [items, total] = await Promise.all([
    Interview.find(filter)
      .select('title targetRole type status overallScore createdAt startedAt completedAt')
      .sort(sort).skip(skip).limit(limit).lean(),
    Interview.countDocuments(filter),
  ]);
  const data = items.map((item) => ({
    id: String(item._id),
    title: item.title,
    targetRole: item.targetRole || '',
    type: item.type,
    status: item.status,
    score: typeof item.overallScore === 'number' ? item.overallScore : null,
    date: item.completedAt || item.startedAt || item.createdAt,
  }));
  return sendSuccess(res, {
    items: data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

async function getResumes(req, res) {
  const { page, limit, skip } = getPagination(req.query);
  const sort = getSort(req.query, {
    date: 'analyzedAt',
    fileName: 'fileName',
    score: 'score',
    status: 'status',
  });
  const filter = { userId: req.user._id };
  const [items, total] = await Promise.all([
    ResumeAnalysis.find(filter)
      .select('fileName status score scoreSource analyzedAt createdAt')
      .sort(sort).skip(skip).limit(limit).lean(),
    ResumeAnalysis.countDocuments(filter),
  ]);
  return sendSuccess(res, {
    items: items.map((item) => ({
      id: String(item._id),
      fileName: item.fileName,
      status: item.status,
      score: typeof item.score === 'number' ? item.score : null,
      scoreSource: item.scoreSource,
      uploadedAt: item.createdAt,
      analyzedAt: item.analyzedAt || null,
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

async function createResume(req, res) {
  const values = validateResumeRecord(req.body);
  const record = await ResumeAnalysis.create({
    ...values,
    userId: req.user._id,
    analyzedAt: new Date(),
  });
  return res.status(201).json({
    success: true,
    message: 'Resume analysis metadata was saved to your history.',
    data: {
      id: String(record._id),
      fileName: record.fileName,
      status: record.status,
      score: record.score,
      scoreSource: record.scoreSource,
      uploadedAt: record.createdAt,
      analyzedAt: record.analyzedAt,
    },
  });
}

async function getAnalyticsHandler(req, res) {
  return sendSuccess(res, await getAnalytics(req.user._id));
}

async function getActivity(req, res) {
  const limitValue = req.query.limit === undefined ? 20 : Number(req.query.limit);
  if (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 100) {
    throw new AppError(422, 'Limit must be an integer between 1 and 100.', 'VALIDATION_ERROR');
  }
  return sendSuccess(res, { items: await getRecentActivity(req.user._id, limitValue) });
}

module.exports = {
  getOverviewHandler,
  getProfile,
  updateProfile,
  getInterviews,
  getResumes,
  createResume,
  getAnalyticsHandler,
  getActivity,
};
