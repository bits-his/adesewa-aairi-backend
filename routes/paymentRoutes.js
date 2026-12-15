const express = require('express');
const multer = require('multer');
const env = require('../setup/env');
const paymentController = require('../controllers/paymentController');
const { formRateLimiter } = require('../middleware/rateLimiter');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.payments.maxUploadMb * 1024 * 1024 },
});

const router = express.Router();

router.get('/plans', paymentController.plans);
router.get('/methods', paymentController.methods);
router.get('/invoices/:token', paymentController.getInvoice);
router.post('/flutterwave/initialize', formRateLimiter, paymentController.initFlutterwave);
router.post('/flutterwave/verify', formRateLimiter, paymentController.verifyFlutterwave);
router.post('/bank-transfer/initialize', formRateLimiter, paymentController.initBankTransfer);
router.post('/bank-transfer/sent', formRateLimiter, paymentController.markBankSent);
router.post(
  '/bank-transfer/submit',
  formRateLimiter,
  upload.single('proof'),
  paymentController.submitBankTransfer
);
router.get('/:reference/status', paymentController.status);
router.get('/:reference/receipt', paymentController.receipt);

module.exports = router;
