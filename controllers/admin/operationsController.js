const aairiApplicationRepository = require('../../repositories/aairiApplicationRepository');
const aairiContactRepository = require('../../repositories/aairiContactRepository');
const aairiInvestorRepository = require('../../repositories/aairiInvestorRepository');
const aairiSponsorshipRepository = require('../../repositories/aairiSponsorshipRepository');
const paymentRepos = require('../../repositories/paymentRepositories');
const mailService = require('../../services/mailService');
const { sendSuccess, sendError } = require('../../utils/response');

const STATUSES = ['received', 'under_review', 'shortlisted', 'not_selected'];

async function listApplications(req, res, next) {
  try {
    return sendSuccess(res, 200, await aairiApplicationRepository.list(req.query));
  } catch (err) {
    return next(err);
  }
}

async function getApplication(req, res, next) {
  try {
    const item = await aairiApplicationRepository.findById(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Application was not found.');
    const invoices = await paymentRepos.listInvoicesForApplication(item.id);
    const payments = await paymentRepos.listAttemptsForApplication(item.id);
    const fee = item.selectedFeeId ? await paymentRepos.findFeeById(item.selectedFeeId) : null;
    return sendSuccess(res, 200, {
      item,
      plan: fee
        ? { id: fee.id, name: fee.name, slug: fee.slug, amount: fee.amount, currency: fee.currency }
        : null,
      invoices: invoices.map((row) => ({
        invoiceNumber: row.invoice_number,
        status: row.status,
        amountDue: row.amount_due,
        amountPaid: row.amount_paid,
        currency: row.currency,
        feeName: row.fee_name,
        createdAt: row.created_at,
      })),
      payments: payments.map((row) => ({
        reference: row.reference,
        method: row.method,
        status: row.status,
        invoiceNumber: row.invoice_number,
        invoiceStatus: row.invoice_status,
        amountReceived: row.amount_received,
        expectedAmount: row.expected_amount,
        currency: row.expected_currency,
        receiptNumber: row.receipt_number,
        collectedAt: row.collected_at,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateApplicationStatus(req, res, next) {
  try {
    const status = String(req.body.status || '');
    if (!STATUSES.includes(status)) return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid application status.');
    const item = await aairiApplicationRepository.updateStatus(Number(req.params.id), status);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Application was not found.');
    return sendSuccess(res, 200, { item });
  } catch (err) {
    return next(err);
  }
}

async function listEnquiries(req, res, next) {
  try {
    return sendSuccess(res, 200, {
      ...(await aairiContactRepository.list(req.query)),
      mailConfigured: mailService.isConfigured(),
    });
  } catch (err) {
    return next(err);
  }
}

async function getEnquiry(req, res, next) {
  try {
    const item = await aairiContactRepository.findById(Number(req.params.id));
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Enquiry was not found.');
    if (item.status === 'new') {
      await aairiContactRepository.setStatus(item.id, 'read');
      item.status = 'read';
    }
    const replies = await aairiContactRepository.listReplies(item.id);
    return sendSuccess(res, 200, { item, replies, mailConfigured: mailService.isConfigured() });
  } catch (err) {
    return next(err);
  }
}

async function replyEnquiry(req, res, next) {
  try {
    const item = await aairiContactRepository.findById(Number(req.params.id));
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Enquiry was not found.');
    const subject = String(req.body.subject || '').trim();
    const body = String(req.body.body || '').trim();
    if (subject.length < 3 || body.length < 2) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Subject and message are required.');
    }

    const viaMailto = req.body.via === 'mailto';
    let delivery = 'mailto';
    let errorMessage = null;
    if (mailService.isConfigured() && !viaMailto) {
      try {
        await mailService.sendMail({
          to: item.email,
          subject,
          text: body,
          replyTo: req.admin?.email,
        });
        delivery = 'sent';
      } catch (err) {
        if (err.code === 'MAIL_NOT_CONFIGURED') {
          delivery = 'mailto';
        } else {
          delivery = 'failed';
          errorMessage = err.message?.slice(0, 250) || 'Send failed';
        }
      }
    }

    await aairiContactRepository.addReply({
      enquiryId: item.id,
      actorId: req.admin?.id,
      toEmail: item.email,
      subject,
      body,
      delivery,
      errorMessage,
    });

    if (delivery === 'failed') {
      return sendError(res, 502, 'MAIL_FAILED', errorMessage || 'Could not send the email.');
    }

    return sendSuccess(res, 201, {
      delivery,
      to: item.email,
      mailConfigured: mailService.isConfigured(),
    });
  } catch (err) {
    return next(err);
  }
}

async function listInvestors(req, res, next) {
  try {
    return sendSuccess(res, 200, await aairiInvestorRepository.list(req.query));
  } catch (err) {
    return next(err);
  }
}

async function listSponsorships(req, res, next) {
  try {
    return sendSuccess(res, 200, await aairiSponsorshipRepository.list(req.query));
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listApplications,
  getApplication,
  updateApplicationStatus,
  listEnquiries,
  getEnquiry,
  replyEnquiry,
  listInvestors,
  listSponsorships,
};
