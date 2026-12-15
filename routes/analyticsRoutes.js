const express = require('express');
const { createRateLimiter } = require('../middleware/rateLimiter');
const analyticsPublicController = require('../controllers/analyticsPublicController');

const trackLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60 });
const consentLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });

const router = express.Router();

router.post('/track', trackLimiter, analyticsPublicController.track);
router.post('/consent', consentLimiter, analyticsPublicController.consent);
router.get('/privacy-config', analyticsPublicController.privacyConfig);

module.exports = router;
