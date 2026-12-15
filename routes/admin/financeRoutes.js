const express = require('express');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const adminOrigin = require('../../middleware/adminOrigin');
const financeController = require('../../controllers/admin/financeController');

const router = express.Router();

router.use(adminOrigin);
router.use(authenticate);

router.get('/overview', authorize('finance.read'), financeController.overview);
router.get('/fees', authorize('fees.read'), financeController.listFees);
router.post('/fees', authorize('fees.manage'), financeController.createFee);
router.patch('/fees/:id', authorize('fees.manage'), financeController.updateFee);
router.post('/fees/:id/publish', authorize('fees.publish'), financeController.publishFee);
router.post('/fees/:id/recommend', authorize('fees.manage'), financeController.recommendFee);
router.get('/invoices', authorize('invoices.read'), financeController.listInvoices);
router.post('/invoices', authorize('invoices.create'), financeController.createInvoice);
router.get('/payments/export', authorize('payments.read'), financeController.exportPayments);
router.get('/payments', authorize('payments.read'), financeController.listPayments);
router.post('/payments/:id/reverify', authorize('payments.reverify'), financeController.reverify);
router.get('/bank-transfers', authorize('bank_transfers.read'), financeController.listBankTransfers);
router.get('/bank-transfers/:id', authorize('bank_transfers.read'), financeController.getBankTransfer);
router.post('/bank-transfers/:id/approve', authorize('bank_transfers.approve'), financeController.approveBankTransfer);
router.post('/bank-transfers/:id/reject', authorize('bank_transfers.reject'), financeController.rejectBankTransfer);
router.get('/payment-settings', authorize('finance.read'), financeController.paymentSettings);

module.exports = router;
