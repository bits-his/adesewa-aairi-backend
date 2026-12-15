const { z } = require('zod');
const paymentService = require('../../services/payments/paymentService');
const paymentRepos = require('../../repositories/paymentRepositories');
const { sendCsv } = require('../../utils/csv');
const adminAuditRepository = require('../../repositories/admin/adminAuditRepository');
const { sendSuccess, sendError } = require('../../utils/response');

const feeSchema = z.object({
  slug: z.string().trim().min(2).max(80).optional(),
  name: z.string().trim().min(2).max(180),
  description: z.string().max(2000).optional(),
  features: z.array(z.string().trim().min(1).max(180)).max(20).optional(),
  programmePhase: z.string().max(80).optional(),
  currency: z.string().length(3),
  amount: z.coerce.number().nonnegative(),
  isActive: z.boolean().optional(),
  isRecommended: z.boolean().optional(),
  displayOrder: z.coerce.number().int().min(0).max(99).optional(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  flutterwaveEnabled: z.boolean().optional(),
  bankTransferEnabled: z.boolean().optional(),
});

async function overview(req, res, next) {
  try {
    return sendSuccess(res, 200, await paymentService.financeTotals());
  } catch (err) {
    return next(err);
  }
}

async function listFees(req, res, next) {
  try {
    return sendSuccess(res, 200, { fees: await paymentService.listFees() });
  } catch (err) {
    return next(err);
  }
}

async function createFee(req, res, next) {
  try {
    const parsed = feeSchema.extend({ slug: z.string().trim().min(2).max(80) }).safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid fee payload.');
    const fee = await paymentService.createFee(parsed.data, req.admin);
    return sendSuccess(res, 201, { fee });
  } catch (err) {
    return next(err);
  }
}

async function updateFee(req, res, next) {
  try {
    const parsed = feeSchema.safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid fee payload.');
    const fee = await paymentService.updateFee(req.params.id, parsed.data, req.admin);
    return sendSuccess(res, 200, { fee });
  } catch (err) {
    return next(err);
  }
}

async function recommendFee(req, res, next) {
  try {
    const fee = await paymentService.recommendFee(req.params.id, req.admin);
    return sendSuccess(res, 200, { fee });
  } catch (err) {
    return next(err);
  }
}

async function publishFee(req, res, next) {
  try {
    const fee = await paymentService.publishFee(req.params.id, req.admin);
    return sendSuccess(res, 200, { fee });
  } catch (err) {
    return next(err);
  }
}

async function listInvoices(req, res, next) {
  try {
    const result = await paymentService.listInvoices(req.query);
    return sendSuccess(res, 200, { invoices: result.items, ...result });
  } catch (err) {
    return next(err);
  }
}

async function createInvoice(req, res, next) {
  try {
    const parsed = z
      .object({
        applicationReference: z.string().min(4),
        feeId: z.coerce.number().int().positive(),
        dueAt: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid invoice payload.');
    const result = await paymentService.issueInvoice(parsed.data, req.admin);
    return sendSuccess(res, 201, result);
  } catch (err) {
    return next(err);
  }
}

async function listPayments(req, res, next) {
  try {
    const result = await paymentService.listAttempts(req.query);
    return sendSuccess(res, 200, { payments: result.items, ...result });
  } catch (err) {
    return next(err);
  }
}

async function reverify(req, res, next) {
  try {
    const parsed = z.object({ transactionId: z.union([z.string(), z.number()]) }).safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'transactionId is required.');
    const result = await paymentService.verifyFlutterwave(parsed.data);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function listBankTransfers(req, res, next) {
  try {
    const result = await paymentRepos.listBankSubmissionsTable(req.query);
    return sendSuccess(res, 200, { submissions: result.items, ...result });
  } catch (err) {
    return next(err);
  }
}

async function getBankTransfer(req, res, next) {
  try {
    const submission = await paymentService.findBankSubmissionById(req.params.id);
    if (!submission) return sendError(res, 404, 'NOT_FOUND', 'Submission not found.');
    const documents = await paymentService.listDocuments(submission.id);
    return sendSuccess(res, 200, { submission, documents });
  } catch (err) {
    return next(err);
  }
}

async function approveBankTransfer(req, res, next) {
  try {
    const result = await paymentService.reviewBankTransfer(req.params.id, 'approve', req.body || {}, req.admin);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function rejectBankTransfer(req, res, next) {
  try {
    const result = await paymentService.reviewBankTransfer(req.params.id, 'reject', req.body || {}, req.admin);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function exportPayments(req, res, next) {
  try {
    const result = await paymentService.listAttempts({ ...req.query, exportAll: true, pageSize: 100 });
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'payments.export',
      resourceType: 'payment',
      requestId: req.requestId,
      summary: { count: result.items.length },
    });
    return sendCsv(res, 'aairi-payments.csv', [
      { label: 'Reference', key: 'reference' },
      { label: 'Method', key: 'method' },
      { label: 'Status', key: 'status' },
      { label: 'Invoice', key: 'invoice_number' },
      { label: 'Application', key: 'application_reference' },
      { label: 'Enterprise', key: 'enterprise_name' },
      { label: 'Amount', key: 'expected_amount' },
      { label: 'Currency', key: 'expected_currency' },
      { label: 'Receipt', key: 'receipt_number' },
    ], result.items);
  } catch (err) {
    return next(err);
  }
}

async function paymentSettings(req, res, next) {
  try {
    return sendSuccess(res, 200, { bankTransfer: await paymentService.getBankSettings() });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  overview,
  listFees,
  createFee,
  updateFee,
  recommendFee,
  publishFee,
  listInvoices,
  createInvoice,
  listPayments,
  exportPayments,
  reverify,
  listBankTransfers,
  getBankTransfer,
  approveBankTransfer,
  rejectBankTransfer,
  paymentSettings,
};
