const express = require('express');
const multer = require('multer');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const adminOrigin = require('../../middleware/adminOrigin');
const { loginRateLimiter, passwordResetRateLimiter } = require('../../middleware/rateLimiter');
const authController = require('../../controllers/admin/authController');
const userController = require('../../controllers/admin/userController');
const auditController = require('../../controllers/admin/auditController');
const settingsController = require('../../controllers/admin/settingsController');
const dashboardController = require('../../controllers/admin/dashboardController');
const operationsController = require('../../controllers/admin/operationsController');
const partnerAdminController = require('../../controllers/admin/partnerAdminController');
const analyticsAdminController = require('../../controllers/admin/analyticsAdminController');
const env = require('../../setup/env');

const partnerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.min(env.cms.maxUploadBytes, 8 * 1024 * 1024), files: 1 },
});

const router = express.Router();

router.use(adminOrigin);

router.post('/auth/login', loginRateLimiter, authController.login);
router.post('/auth/refresh', authController.refresh);
router.post('/auth/logout', authController.logout);
router.post('/auth/forgot-password', passwordResetRateLimiter, authController.forgotPassword);
router.post('/auth/reset-password', passwordResetRateLimiter, authController.resetPassword);
router.post('/auth/activate', authController.activate);

router.get('/auth/me', authenticate, authController.me);
router.get('/dashboard/overview', authenticate, dashboardController.overview);

router.get('/applications/export', authenticate, authorize('applications.export'), operationsController.exportApplications);
router.get('/applications', authenticate, authorize('applications.read'), operationsController.listApplications);
router.get('/applications/:id', authenticate, authorize('applications.read'), operationsController.getApplication);
router.patch(
  '/applications/:id/status',
  authenticate,
  authorize('applications.status'),
  operationsController.updateApplicationStatus
);
router.post(
  '/applications/:id/notes',
  authenticate,
  authorize('applications.notes'),
  operationsController.addApplicationNote
);
router.get('/enquiries/export', authenticate, authorize('enquiries.read'), operationsController.exportEnquiries);
router.patch('/enquiries/bulk-status', authenticate, authorize('enquiries.read'), operationsController.bulkEnquiryStatus);
router.get('/enquiries', authenticate, authorize('enquiries.read'), operationsController.listEnquiries);
router.get('/enquiries/:id', authenticate, authorize('enquiries.read'), operationsController.getEnquiry);
router.patch(
  '/enquiries/:id/status',
  authenticate,
  authorize('enquiries.read'),
  operationsController.updateEnquiryStatus
);
router.post(
  '/enquiries/:id/reply',
  authenticate,
  authorize('enquiries.read'),
  operationsController.replyEnquiry
);
router.post('/notifications/retry', authenticate, operationsController.retryStaffNotification);
router.get('/investors/export', authenticate, authorize('investors.read'), operationsController.exportInvestors);
router.get('/investors', authenticate, authorize('investors.read'), operationsController.listInvestors);
router.get('/sponsorships/export', authenticate, authorize('sponsorships.read'), operationsController.exportSponsorships);
router.get('/sponsorships', authenticate, authorize('sponsorships.read'), operationsController.listSponsorships);

router.get('/partners', authenticate, authorize('partners.read'), partnerAdminController.list);
router.post('/partners', authenticate, authorize('partners.manage'), partnerAdminController.create);
router.post(
  '/partners/upload',
  authenticate,
  authorize('partners.manage'),
  partnerUpload.single('file'),
  partnerAdminController.upload
);
router.patch('/partners/reorder', authenticate, authorize('partners.manage'), partnerAdminController.reorder);
router.patch('/partners/:id', authenticate, authorize('partners.manage'), partnerAdminController.update);
router.post('/partners/:id/hide', authenticate, authorize('partners.manage'), partnerAdminController.hide);

router.get('/users', authenticate, authorize('users.manage'), userController.listUsers);
router.post('/users/invite', authenticate, authorize('users.manage'), userController.invite);
router.post('/users/:id/deactivate', authenticate, authorize('users.manage'), userController.deactivate);
router.post('/users/:id/revoke-sessions', authenticate, authorize('users.manage'), userController.revokeSessions);
router.patch('/users/:id/roles', authenticate, authorize('roles.manage'), userController.assignRoles);
router.get('/roles', authenticate, authorize('users.manage'), userController.listRoles);

router.get('/audit-logs', authenticate, authorize('audit.read'), auditController.listAuditLogs);

router.get('/analytics/overview', authenticate, authorize('analytics.read'), analyticsAdminController.overview);
router.get('/analytics/traffic', authenticate, authorize('analytics.read'), analyticsAdminController.traffic);
router.get('/analytics/pages', authenticate, authorize('analytics.read'), analyticsAdminController.pages);
router.get('/analytics/sources', authenticate, authorize('analytics.read'), analyticsAdminController.sources);
router.get('/analytics/audience', authenticate, authorize('analytics.read'), analyticsAdminController.audience);
router.get('/analytics/realtime', authenticate, authorize('analytics.read'), analyticsAdminController.realtime);
router.get('/analytics/content', authenticate, authorize('analytics.read'), analyticsAdminController.content);
router.get('/analytics/content/:id', authenticate, authorize('analytics.read'), analyticsAdminController.contentOne);
router.get('/analytics/combined', authenticate, authorize('analytics.read'), analyticsAdminController.combined);
router.get('/analytics/export', authenticate, authorize('analytics.export'), analyticsAdminController.exportReport);
router.get('/analytics/privacy', authenticate, authorize('analytics.read'), analyticsAdminController.privacy);
router.patch('/analytics/privacy', authenticate, authorize('privacy.manage'), analyticsAdminController.updatePrivacy);

router.get('/settings', authenticate, settingsController.getSettings);
router.patch('/settings', authenticate, authorize('settings.manage'), settingsController.updateSettings);

module.exports = router;
