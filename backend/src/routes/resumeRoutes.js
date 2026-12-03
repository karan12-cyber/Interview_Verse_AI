const express = require('express');
const authenticateStudent = require('../middleware/authenticate');
const { uploadResume } = require('../middleware/resumeUpload');
const asyncHandler = require('../utils/asyncHandler');
const resumeController = require('../controllers/resumeController');

const router = express.Router();
router.use(authenticateStudent);

router.post('/analyze', uploadResume, asyncHandler(resumeController.analyze));
router.get('/history', asyncHandler(resumeController.getHistory));
router.get('/:id/report', asyncHandler(resumeController.downloadReport));
router.get('/:id', asyncHandler(resumeController.getById));
router.delete('/:id', asyncHandler(resumeController.deleteById));

module.exports = router;
