const Interview = require('../models/Interview');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const CodingSubmission = require('../models/CodingSubmission');

function round(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

async function getRecentActivity(userId, limit = 8) {
  const perTypeLimit = Math.max(limit, 10);
  const [interviews, resumes, submissions] = await Promise.all([
    Interview.find({ userId }).select('title type status overallScore createdAt completedAt').sort({ updatedAt: -1 }).limit(perTypeLimit).lean(),
    ResumeAnalysis.find({ userId }).select('fileName status score createdAt analyzedAt').sort({ updatedAt: -1 }).limit(perTypeLimit).lean(),
    CodingSubmission.find({ userId }).select('problemTitle status submittedAt createdAt').sort({ submittedAt: -1 }).limit(perTypeLimit).lean(),
  ]);

  const items = [
    ...interviews.map((item) => ({
      type: 'interview',
      title: item.title,
      date: item.completedAt || item.createdAt,
      status: item.status,
      score: typeof item.overallScore === 'number' ? item.overallScore : null,
    })),
    ...resumes.map((item) => ({
      type: 'resume',
      title: 'Resume analysis: ' + item.fileName,
      date: item.analyzedAt || item.createdAt,
      status: item.status,
      score: typeof item.score === 'number' ? item.score : null,
      scoreSource: item.scoreSource,
    })),
    ...submissions.map((item) => ({
      type: 'coding',
      title: item.problemTitle || 'Coding problem',
      date: item.submittedAt || item.createdAt,
      status: item.status,
      score: null,
    })),
  ];

  return items
    .filter((item) => item.date)
    .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime())
    .slice(0, limit);
}

async function getOverview(user) {
  const userId = user._id;
  const now = new Date();
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - daysSinceMonday);
  const previousWeekStart = new Date(weekStart);
  previousWeekStart.setUTCDate(previousWeekStart.getUTCDate() - 7);

  const [totalInterviews, completedInterviews, scoredInterviews, completedResumeAnalyses, solvedProblemIds, interviewsThisWeek, interviewsPreviousWeek, recentActivity] = await Promise.all([
    Interview.countDocuments({ userId }),
    Interview.countDocuments({ userId, status: 'completed' }),
    Interview.aggregate([
      { $match: { userId, status: 'completed', overallScore: { $type: 'number' } } },
      { $group: { _id: null, averageScore: { $avg: '$overallScore' }, count: { $sum: 1 } } },
    ]),
    ResumeAnalysis.countDocuments({ userId, status: 'completed' }),
    CodingSubmission.distinct('problemId', { userId, status: 'accepted', problemId: { $ne: null } }),
    Interview.countDocuments({ userId, status: 'completed', completedAt: { $gte: weekStart } }),
    Interview.countDocuments({ userId, status: 'completed', completedAt: { $gte: previousWeekStart, $lt: weekStart } }),
    getRecentActivity(userId, 6),
  ]);

  const scored = scoredInterviews[0] || null;
  return {
    student: {
      id: String(userId),
      name: user.name,
      email: user.email,
      targetRole: user.targetRole || '',
      avatarUrl: user.avatarUrl || '',
      education: user.education || '',
      experienceLevel: user.experienceLevel || '',
      location: user.location || '',
      bio: user.bio || '',
    },
    stats: {
      totalInterviews,
      completedInterviews,
      averageInterviewScore: scored ? round(scored.averageScore) : null,
      scoredInterviews: scored ? scored.count : 0,
      completedResumeAnalyses,
      codingProblemsSolved: solvedProblemIds.length,
    },
    progress: {
      interviewsCompletedThisWeek: interviewsThisWeek,
      interviewsCompletedPreviousWeek: interviewsPreviousWeek,
      weeklyInterviewChange: interviewsThisWeek - interviewsPreviousWeek,
    },
    recentActivity,
  };
}

async function getAnalytics(userId) {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 6);

  const completedAndRecent = {
    $and: [
      { userId },
      { status: 'completed' },
      { overallScore: { $type: 'number' } },
      { $expr: { $gte: [{ $ifNull: ['$completedAt', '$createdAt'] }, since] } },
    ],
  };

  const [interviewTrends, scoreHistory, skillProgress, completedInterviews, completedResumeAnalyses, solvedProblemIds] = await Promise.all([
    Interview.aggregate([
      { $match: completedAndRecent },
      { $addFields: { activityAt: { $ifNull: ['$completedAt', '$createdAt'] } } },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$activityAt' } },
        averageScore: { $avg: '$overallScore' },
        count: { $sum: 1 },
      } },
      { $sort: { _id: 1 } },
    ]),
    Interview.find({
      $and: [
        { userId },
        { status: 'completed' },
        { overallScore: { $type: 'number' } },
        { $expr: { $gte: [{ $ifNull: ['$completedAt', '$createdAt'] }, since] } },
      ],
    }).select('title overallScore completedAt createdAt').sort({ completedAt: 1, createdAt: 1 }).limit(100).lean(),
    Interview.aggregate([
      { $match: { userId, status: 'completed', 'skillScores.0': { $exists: true } } },
      { $unwind: '$skillScores' },
      { $group: { _id: '$skillScores.skill', averageScore: { $avg: '$skillScores.score' }, evaluations: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Interview.countDocuments({ userId, status: 'completed' }),
    ResumeAnalysis.countDocuments({ userId, status: 'completed' }),
    CodingSubmission.distinct('problemId', { userId, status: 'accepted', problemId: { $ne: null } }),
  ]);

  return {
    interviewTrends: interviewTrends.map((item) => ({ month: item._id, averageScore: round(item.averageScore), count: item.count })),
    scoreHistory: scoreHistory.map((item) => ({
      title: item.title,
      date: item.completedAt || item.createdAt,
      score: item.overallScore,
    })),
    skillProgress: skillProgress.map((item) => ({ skill: item._id, averageScore: round(item.averageScore), evaluations: item.evaluations })),
    activitySummary: {
      completedInterviews,
      completedResumeAnalyses,
      codingProblemsSolved: solvedProblemIds.length,
    },
  };
}

module.exports = { getRecentActivity, getOverview, getAnalytics };
