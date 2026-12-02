const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const createRateLimit = require('../middleware/rateLimit');
const contactController = require('../controllers/contactController');
const newsletterController = require('../controllers/newsletterController');
const publicController = require('../controllers/publicController');

const router = express.Router();
const submissionLimit = createRateLimit({ windowMs: 15 * 60 * 1000, max: 10 });

router.post('/contact', submissionLimit, asyncHandler(contactController.submitContact));
router.post('/newsletter/subscribe', submissionLimit, asyncHandler(newsletterController.subscribe));
router.get('/public/stats', asyncHandler(publicController.getPublicStats));

module.exports = router;
