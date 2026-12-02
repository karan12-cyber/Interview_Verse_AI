const express = require('express');
const authenticateStudent = require('../middleware/authenticate');
const asyncHandler = require('../utils/asyncHandler');
const dashboardController = require('../controllers/dashboardController');

const router = express.Router();
router.use(authenticateStudent);

router.get('/overview', asyncHandler(dashboardController.getOverviewHandler));
router.get('/profile', asyncHandler(dashboardController.getProfile));
router.put('/profile', asyncHandler(dashboardController.updateProfile));
router.get('/interviews', asyncHandler(dashboardController.getInterviews));
router.get('/resumes', asyncHandler(dashboardController.getResumes));
router.post('/resumes', asyncHandler(dashboardController.createResume));
router.get('/analytics', asyncHandler(dashboardController.getAnalyticsHandler));
router.get('/activity', asyncHandler(dashboardController.getActivity));

module.exports = router;
