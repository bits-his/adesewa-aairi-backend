const aairiApplicationRepository = require('../../repositories/aairiApplicationRepository');
const aairiContactRepository = require('../../repositories/aairiContactRepository');
const aairiInvestorRepository = require('../../repositories/aairiInvestorRepository');
const aairiSponsorshipRepository = require('../../repositories/aairiSponsorshipRepository');
const paymentRepos = require('../../repositories/paymentRepositories');
const adminAuditRepository = require('../../repositories/admin/adminAuditRepository');
const mailService = require('../../services/mailService');
const env = require('../../setup/env');
const {
  mapNotifications,
  findLatestNotification,
  retryNotification,
  notifyApplicantStatus,
} = require('../../services/enquiryNotifyService');
const { maybeIssueProgrammeAccess } = require('../../services/applicationAccessService');
const { sendSuccess, sendError } = require('../../utils/response');
const { sendCsv } = require('../../utils/csv');

const STATUSES = ['received', 'under_review', 'information_required', 'shortlisted', 'approved', 'not_selected'];
const ENQUIRY_STATUSES = ['new', 'read', 'in_progress', 'replied', 'resolved'];

async function listApplications(req, res, next) {
  try {
    const result = await aairiApplicationRepository.list(req.query);
    const notifications = await mapNotifications(result.items.map((item) => item.referenceNumber));
    return sendSuccess(res, 200, {
      ...result,
      items: result.items.map((item) => ({
        ...item,
        notification: notifications[item.referenceNumber] || null,
      })),
    });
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
    const bankTransfers = await paymentRepos.listBankSubmissions(item.id);
    const notes = await aairiApplicationRepository.listNotes(item.id);
    const history = await aairiApplicationRepository.listStatusHistory(item.id);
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
        providerTxId: row.provider_tx_id || null,
        receiptNumber: row.receipt_number,
        collectedAt: row.collected_at,
      })),
      bankTransfers: bankTransfers.map((row) => ({
        id: row.id,
        reviewStatus: row.review_status,
        attemptReference: row.attempt_reference,
        senderAccountName: row.sender_account_name,
        sendingBank: row.sending_bank,
        declaredAmount: row.declared_amount,
        declaredCurrency: row.declared_currency,
        verifiedBy: row.verified_by_name,
        verifiedAt: row.verified_at,
        reviewNotes: row.review_notes,
        createdAt: row.created_at,
      })),
      notes,
      history,
      notifications: await findLatestNotification(item.referenceNumber),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateApplicationStatus(req, res, next) {
  try {
    const status = String(req.body.status || '');
    if (!STATUSES.includes(status)) return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid application status.');
    const current = await aairiApplicationRepository.findById(Number(req.params.id));
    if (!current) return sendError(res, 404, 'NOT_FOUND', 'Application was not found.');
    const item = await aairiApplicationRepository.updateStatus(current.id, status);
    await aairiApplicationRepository.addStatusHistory({
      applicationId: current.id,
      fromStatus: current.status,
      toStatus: status,
      actorId: req.admin?.id,
    });
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'applications.status',
      resourceType: 'application',
      resourceId: current.id,
      requestId: req.requestId,
      summary: { from: current.status, to: status, reference: current.referenceNumber },
    });
    if (current.status !== status) {
      const payload = item.payload || {};
      const applicantName = payload.personalInfo?.fullName || item.applicantEmail;
      void notifyApplicantStatus({
        to: item.applicantEmail,
        applicantName,
        reference: item.referenceNumber,
        status,
      }).catch((err) => console.error('[mail] applicant status failed:', err.message));
      void maybeIssueProgrammeAccess(item).catch((err) =>
        console.error('[lms] programme access failed:', err.message)
      );
    }
    return sendSuccess(res, 200, { item });
  } catch (err) {
    return next(err);
  }
}

async function addApplicationNote(req, res, next) {
  try {
    const body = String(req.body.body || '').trim();
    if (body.length < 2) return sendError(res, 422, 'VALIDATION_ERROR', 'Note text is required.');
    const item = await aairiApplicationRepository.findById(Number(req.params.id));
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Application was not found.');
    const note = await aairiApplicationRepository.addNote({
      applicationId: item.id,
      actorId: req.admin?.id,
      body,
    });
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'applications.notes',
      resourceType: 'application',
      resourceId: item.id,
      requestId: req.requestId,
      summary: { reference: item.referenceNumber },
    });
    return sendSuccess(res, 201, { note });
  } catch (err) {
    return next(err);
  }
}

async function listEnquiries(req, res, next) {
  try {
    const result = await aairiContactRepository.list(req.query);
    const notifications = await mapNotifications(result.items.map((item) => item.enquiry_code));
    return sendSuccess(res, 200, {
      ...result,
      items: result.items.map((item) => ({
        ...item,
        notification: notifications[item.enquiry_code] || null,
      })),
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
    const notifications = await findLatestNotification(item.enquiry_code);
    return sendSuccess(res, 200, { item, replies, notifications, mailConfigured: mailService.isConfigured() });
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
          replyTo: env.mail.from || req.admin?.email,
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
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: delivery === 'sent' ? 'enquiries.reply' : 'enquiries.reply_mailto',
      resourceType: 'enquiry',
      resourceId: item.id,
      requestId: req.requestId,
      summary: { delivery, to: item.email, enquiryCode: item.enquiry_code },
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

async function updateEnquiryStatus(req, res, next) {
  try {
    const status = String(req.body.status || '');
    if (!ENQUIRY_STATUSES.includes(status)) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid enquiry status.');
    }
    const item = await aairiContactRepository.findById(Number(req.params.id));
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Enquiry was not found.');
    await aairiContactRepository.setStatus(item.id, status);
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'enquiries.status',
      resourceType: 'enquiry',
      resourceId: item.id,
      requestId: req.requestId,
      summary: { from: item.status, to: status, enquiryCode: item.enquiry_code },
    });
    return sendSuccess(res, 200, { item: { ...item, status } });
  } catch (err) {
    return next(err);
  }
}

async function bulkEnquiryStatus(req, res, next) {
  try {
    const status = String(req.body.status || '');
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ENQUIRY_STATUSES.includes(status)) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid enquiry status.');
    }
    const updated = await aairiContactRepository.bulkSetStatus(ids, status);
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'enquiries.bulk_status',
      resourceType: 'enquiry',
      requestId: req.requestId,
      summary: { status, count: updated },
    });
    return sendSuccess(res, 200, { updated });
  } catch (err) {
    return next(err);
  }
}

async function exportApplications(req, res, next) {
  try {
    const result = await aairiApplicationRepository.list({ ...req.query, exportAll: true, pageSize: 100 });
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'applications.export',
      resourceType: 'application',
      requestId: req.requestId,
      summary: { count: result.items.length },
    });
    return sendCsv(
      res,
      'aairi-applications.csv',
      [
        { label: 'Reference', key: 'referenceNumber' },
        { label: 'Enterprise', key: 'enterpriseName' },
        { label: 'Email', key: 'applicantEmail' },
        { label: 'Country', key: 'countryOfOperation' },
        { label: 'Status', key: 'status' },
        { label: 'Payment', key: 'paymentStatus' },
        { label: 'Plan', key: 'planName' },
        { label: 'Submitted', key: 'createdAt' },
      ],
      result.items
    );
  } catch (err) {
    return next(err);
  }
}

async function exportEnquiries(req, res, next) {
  try {
    const result = await aairiContactRepository.list({ ...req.query, exportAll: true, pageSize: 100 });
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'enquiries.export',
      resourceType: 'enquiry',
      requestId: req.requestId,
      summary: { count: result.items.length },
    });
    return sendCsv(
      res,
      'aairi-enquiries.csv',
      [
        { label: 'Reference', key: 'enquiry_code' },
        { label: 'Name', key: 'full_name' },
        { label: 'Email', key: 'email' },
        { label: 'Organisation', key: 'organisation' },
        { label: 'Category', key: 'category' },
        { label: 'Status', key: 'status' },
        { label: 'Message', key: 'message' },
        { label: 'Submitted', key: 'created_at' },
      ],
      result.items
    );
  } catch (err) {
    return next(err);
  }
}

async function exportInvestors(req, res, next) {
  try {
    const result = await aairiInvestorRepository.list({ ...req.query, exportAll: true, pageSize: 100 });
    return sendCsv(
      res,
      'aairi-investors.csv',
      [
        { label: 'Code', key: 'registration_code' },
        { label: 'Name', key: 'full_name' },
        { label: 'Email', key: 'email' },
        { label: 'Phone', key: 'phone' },
        { label: 'Organisation', key: 'organisation' },
        { label: 'Type', key: 'investor_type' },
        { label: 'Submitted', key: 'created_at' },
      ],
      result.items
    );
  } catch (err) {
    return next(err);
  }
}

async function exportSponsorships(req, res, next) {
  try {
    const result = await aairiSponsorshipRepository.list({ ...req.query, exportAll: true, pageSize: 100 });
    return sendCsv(
      res,
      'aairi-sponsorships.csv',
      [
        { label: 'Code', key: 'sponsorship_code' },
        { label: 'Name', key: 'full_name' },
        { label: 'Email', key: 'email' },
        { label: 'Organisation', key: 'organisation' },
        { label: 'Focus', key: 'focus_area' },
        { label: 'Message', key: 'message' },
        { label: 'Submitted', key: 'created_at' },
      ],
      result.items
    );
  } catch (err) {
    return next(err);
  }
}

async function retryStaffNotification(req, res, next) {
  try {
    const permissions = req.admin?.permissions || [];
    if (!permissions.includes('enquiries.read') && !permissions.includes('applications.read')) {
      return sendError(res, 403, 'FORBIDDEN', 'Not allowed to retry notifications.');
    }
    const eventType = String(req.body.eventType || '').trim();
    const reference = String(req.body.reference || '').trim();
    if (!eventType || !reference) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'eventType and reference are required.');
    }
    const result = await retryNotification({ eventType, reference });
    await adminAuditRepository.create({
      actorId: req.admin?.id,
      action: 'notifications.retry',
      resourceType: 'notification',
      requestId: req.requestId,
      summary: { eventType, reference, sent: result.sent || false },
    });
    return sendSuccess(res, 200, result);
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
  addApplicationNote,
  listEnquiries,
  getEnquiry,
  replyEnquiry,
  updateEnquiryStatus,
  retryStaffNotification,
  bulkEnquiryStatus,
  exportApplications,
  exportEnquiries,
  exportInvestors,
  exportSponsorships,
  listInvestors,
  listSponsorships,
};
