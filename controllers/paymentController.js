const { z } = require('zod');
const paymentService = require('../services/payments/paymentService');
const idempotency = require('../services/idempotencyService');
const { sendSuccess, sendError } = require('../utils/response');

const tokenParam = (req) => req.headers['x-invoice-token'] || req.query.token || req.body?.token;

async function plans(req, res, next) {
  try {
    return sendSuccess(res, 200, await paymentService.listPublishedPlans());
  } catch (err) {
    return next(err);
  }
}

async function methods(req, res, next) {
  try {
    return sendSuccess(res, 200, await paymentService.getMethods());
  } catch (err) {
    return next(err);
  }
}

async function getInvoice(req, res, next) {
  try {
    const data = await paymentService.getInvoiceForToken(req.params.token);
    return sendSuccess(res, 200, data);
  } catch (err) {
    return next(err);
  }
}

async function initFlutterwave(req, res, next) {
  try {
    const started = await idempotency.begin('payments.flutterwave.initialize', req);
    if (started.replay) {
      return res.status(started.replay.statusCode).json(started.replay.body);
    }
    const result = await paymentService.initializeFlutterwave(tokenParam(req));
    const body = { success: true, data: result, requestId: res.locals.requestId };
    await idempotency.store('payments.flutterwave.initialize', started.keyHash, 201, body);
    return res.status(201).json(body);
  } catch (err) {
    return next(err);
  }
}

async function verifyFlutterwave(req, res, next) {
  try {
    const parsed = z
      .object({
        transactionId: z.union([z.string(), z.number()]),
        txRef: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'transactionId is required.');
    const result = await paymentService.verifyFlutterwave(parsed.data);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function initBankTransfer(req, res, next) {
  try {
    const started = await idempotency.begin('payments.bank.initialize', req);
    if (started.replay) {
      return res.status(started.replay.statusCode).json(started.replay.body);
    }
    const result = await paymentService.initializeBankTransfer(tokenParam(req));
    const body = { success: true, data: result, requestId: res.locals.requestId };
    await idempotency.store('payments.bank.initialize', started.keyHash, 201, body);
    return res.status(201).json(body);
  } catch (err) {
    return next(err);
  }
}

async function markBankSent(req, res, next) {
  try {
    const parsed = z
      .object({
        token: z.string().min(20),
        reference: z.string().min(8),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'token and reference are required.');
    const result = await paymentService.markBankTransferSent(parsed.data.token, parsed.data.reference);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function submitBankTransfer(req, res, next) {
  try {
    const parsed = z
      .object({
        token: z.string().min(20),
        reference: z.string().min(8),
        senderAccountName: z.string().max(180).optional(),
        sendingBank: z.string().max(180).optional(),
        sendingCountry: z.string().max(100).optional(),
        transferDate: z.string().optional(),
        declaredAmount: z.coerce.number().positive(),
        declaredCurrency: z.string().length(3),
        bankTransactionReference: z.string().max(120).optional(),
        narration: z.string().max(255).optional(),
        notes: z.string().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid bank transfer submission.');
    const stored = req.file ? paymentService.persistUpload(req.file) : null;
    const result = await paymentService.submitBankProof(parsed.data.token, parsed.data, stored);
    return sendSuccess(res, 201, result);
  } catch (err) {
    return next(err);
  }
}

async function status(req, res, next) {
  try {
    const result = await paymentService.getStatusByReference(req.params.reference, tokenParam(req));
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

async function receipt(req, res, next) {
  try {
    const result = await paymentService.getReceipt(req.params.reference, tokenParam(req));
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  plans,
  methods,
  getInvoice,
  initFlutterwave,
  verifyFlutterwave,
  initBankTransfer,
  markBankSent,
  submitBankTransfer,
  status,
  receipt,
};
