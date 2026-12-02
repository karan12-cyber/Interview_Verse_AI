const User = require('../models/User');
const Interview = require('../models/Interview');
const CodingProblem = require('../models/CodingProblem');
const { sendSuccess } = require('../utils/response');

async function getPublicStats(req, res) {
  const [registeredStudents, completedMockInterviews, availablePracticeResources] = await Promise.all([
    User.countDocuments({ role: 'student', isActive: { $ne: false } }),
    Interview.countDocuments({ status: 'completed' }),
    CodingProblem.countDocuments({ isPublished: true }),
  ]);

  return sendSuccess(res, {
    registeredStudents,
    completedMockInterviews,
    availablePracticeResources,
  }, 'Platform totals from stored records.');
}

module.exports = { getPublicStats };
