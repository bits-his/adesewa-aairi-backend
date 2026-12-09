const express = require('express');
const { getHealth } = require('../controllers/healthController');
const aclRoutes = require('./aclRoutes');
const aairiRoutes = require('./aairiRoutes');
const adminRoutes = require('./admin');
const paymentRoutes = require('./paymentRoutes');
const financeRoutes = require('./admin/financeRoutes');
const contentRoutes = require('./contentRoutes');
const contentAdminRoutes = require('./admin/contentRoutes');
const lmsRoutes = require('./lmsRoutes');

const router = express.Router();

router.get('/health', getHealth);
router.use('/acl', aclRoutes);
router.use('/admin/finance', financeRoutes);
router.use('/admin/content', contentAdminRoutes);
router.use('/admin', adminRoutes);
router.use('/payments', paymentRoutes);
router.use('/', contentRoutes);
router.use('/', aairiRoutes);
router.use('/lms', lmsRoutes);

module.exports = router;
