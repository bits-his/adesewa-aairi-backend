const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const env = require('../../setup/env');
const { generateFinanceReference } = require('../../utils/codeGenerator');
const { sha256 } = require('../../utils/cryptoHash');
const { withTransaction } = require('../../setup/db');
const applicationRepository = require('../../repositories/aairiApplicationRepository');
const repos = require('../../repositories/paymentRepositories');
const adminAuditRepository = require('../../repositories/admin/adminAuditRepository');
const flutterwaveService = require('./flutterwaveService');
const { notifyPayment, notifyApplicantPaid } = require('../enquiryNotifyService');

const BANK_PROOF_WINDOW_MS = 30 * 60 * 1000;

function fail(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  throw err;
}

function hasUsableBankDetails(bank) {
  return Boolean(bank && String(bank.accountNumber || '').trim() && String(bank.bankName || bank.accountName || '').trim());
}

async function resolveCollectionMethods() {
  const bank = await repos.getBankSettings();
  const bankReady = hasUsableBankDetails(bank);
  const flutterwaveReady = Boolean(env.payments.flutterwaveEnabled && env.payments.flutterwaveSecretKey);
  const paymentsEnabled = Boolean(env.payments.enabled || bankReady || flutterwaveReady);
  return {
    paymentsEnabled,
    flutterwave: {
      enabled: paymentsEnabled && flutterwaveReady,
      label: 'Pay online (Flutterwave)',
    },
    bankTransfer: {
      enabled: paymentsEnabled && bankReady,
      label: bank?.label || 'International Bank Transfer (SWIFT)',
      details: paymentsEnabled && bankReady ? bank : null,
    },
  };
}

async function assertPaymentsEnabled() {
  const methods = await resolveCollectionMethods();
  if (!methods.paymentsEnabled) {
    fail(503, 'PAYMENTS_DISABLED', 'Payment collection is not enabled.');
  }
  return methods;
}

function uploadRoot() {
  return env.payments.uploadDir || path.join(__dirname, '../../uploads/payment-proofs');
}

function applicationPayloadFromInvoice(invoice) {
  let payload = invoice.application_payload || invoice.payload || {};
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = {};
    }
  }
  return payload;
}

function preferredPaymentCurrencyFromInvoice(invoice) {
  const payload = applicationPayloadFromInvoice(invoice);
  const business = payload.businessInfo || {};
  return business.preferredPaymentCurrency || business.revenueCurrency || null;
}

function publicInvoice(invoice, extra = {}) {
  const payload = applicationPayloadFromInvoice(invoice);
  const fullName = payload.personalInfo?.fullName || invoice.applicant_email;
  return {
    invoiceNumber: invoice.invoice_number,
    status: invoice.status,
    amountDue: invoice.amount_due,
    amountPaid: invoice.amount_paid,
    currency: invoice.currency,
    preferredPaymentCurrency: preferredPaymentCurrencyFromInvoice(invoice),
    description: invoice.description,
    dueAt: invoice.due_at,
    issuedAt: invoice.issued_at,
    applicationReference: invoice.application_reference,
    enterpriseName: invoice.enterprise_name,
    applicantEmail: invoice.applicant_email,
    applicantName: fullName,
    feeName: invoice.fee_name,
    ...extra,
  };
}

async function getMethods() {
  return resolveCollectionMethods();
}

async function createFee(body, admin) {
  const fee = await repos.createFee(body);
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'fees.create',
    resourceType: 'aairi_fee',
    resourceId: fee.id,
    summary: { slug: fee.slug, amount: fee.amount, currency: fee.currency },
  });
  return fee;
}

function isoDate(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) {
    const shifted = new Date(value.getTime() - value.getTimezoneOffset() * 60000);
    return shifted.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

function publicPlan(plan, currentSlug) {
  if (!plan) return null;
  return {
    id: plan.id,
    slug: plan.slug,
    name: plan.name,
    description: plan.description,
    features: plan.features,
    currency: plan.currency,
    amount: plan.amount,
    isRecommended: Boolean(plan.is_recommended) || plan.slug === currentSlug,
    displayOrder: plan.display_order,
    programmePhase: plan.programme_phase,
    startsOn: isoDate(plan.starts_on),
    endsOn: isoDate(plan.ends_on),
    isCurrent: plan.slug === currentSlug,
  };
}

async function listPublishedPlans() {
  const windows = await repos.listPublishedPlans();
  const current = repos.resolveCurrentPlan(windows);
  const currentSlug = current?.slug || null;
  const mapped = windows.map((plan) => publicPlan(plan, currentSlug));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
  const unexpired = mapped.filter((plan) => !plan.endsOn || plan.endsOn >= today);
  const earlyBird = unexpired.find((plan) => plan.slug === 'early-bird-fee');
  const earlyBirdOpen = Boolean(
    earlyBird?.startsOn && earlyBird?.endsOn && earlyBird.startsOn <= today && today <= earlyBird.endsOn
  );
  const visible = earlyBirdOpen && earlyBird
    ? [earlyBird]
    : unexpired.filter((plan) => plan.slug !== 'early-bird-fee');
  const currentPlan = visible.find((plan) => plan.isCurrent) || mapped.find((plan) => plan.isCurrent) || visible[0] || null;
  return {
    currentPlan,
    windows: visible,
    plans: visible,
  };
}

async function resolveCurrentFee() {
  const windows = await repos.listPublishedPlans();
  return repos.resolveCurrentPlan(windows);
}

async function updateFee(id, body, admin) {
  const existing = await repos.findFeeById(id);
  if (!existing) fail(404, 'NOT_FOUND', 'Fee not found.');
  const fee = await repos.updateFee(id, {
    name: body.name ?? existing.name,
    description: body.description ?? existing.description,
    features: body.features ?? existing.features,
    programmePhase: body.programmePhase ?? existing.programme_phase,
    currency: body.currency ?? existing.currency,
    amount: body.amount ?? existing.amount,
    startsOn: body.startsOn ?? existing.starts_on,
    endsOn: body.endsOn ?? existing.ends_on,
    isActive: body.isActive ?? existing.is_active,
    isRecommended: body.isRecommended ?? existing.is_recommended,
    displayOrder: body.displayOrder ?? existing.display_order,
    flutterwaveEnabled: body.flutterwaveEnabled ?? Boolean(existing.flutterwave_enabled),
    bankTransferEnabled: body.bankTransferEnabled ?? Boolean(existing.bank_transfer_enabled),
  });
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'fees.update',
    resourceType: 'aairi_fee',
    resourceId: id,
  });
  return fee;
}

async function recommendFee(id, admin) {
  const fee = await repos.setRecommended(id);
  if (!fee) fail(404, 'NOT_FOUND', 'Fee not found.');
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'fees.recommend',
    resourceType: 'aairi_fee',
    resourceId: id,
  });
  return fee;
}

async function publishFee(id, admin) {
  const result = await repos.publishFee(id);
  if (!result) fail(404, 'NOT_FOUND', 'Fee not found.');
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'fees.publish',
    resourceType: 'aairi_fee',
    resourceId: id,
    summary: { version: result.version.version_no },
  });
  return result.fee;
}

async function issueInvoiceForApplication(application, feeId, admin, dueAt) {
  const fee = await repos.findFeeById(feeId);
  if (!fee || !fee.is_published) fail(422, 'FEE_NOT_PUBLISHED', 'Only published fees can be invoiced.');
  const version = await repos.currentFeeVersion(feeId);
  if (!version) fail(422, 'FEE_VERSION_MISSING', 'Fee version is missing.');

  const invoiceNumber = generateFinanceReference('AAIRI-INV');
  const invoice = await repos.createInvoice({
    invoiceNumber,
    applicationId: application.id,
    feeId: fee.id,
    feeVersionId: version.id,
    amountDue: fee.amount,
    currency: fee.currency,
    dueAt: dueAt || null,
    description: fee.name,
    createdBy: admin?.id || null,
  });

  const rawToken = crypto.randomBytes(32).toString('hex');
  await repos.saveInvoiceToken(invoice.id, sha256(rawToken), new Date(Date.now() + 90 * 24 * 60 * 60 * 1000));

  if (admin?.id) {
    await adminAuditRepository.create({
      actorId: admin.id,
      action: 'invoices.create',
      resourceType: 'aairi_invoice',
      resourceId: invoice.id,
      summary: { invoiceNumber, applicationReference: application.referenceNumber },
    });
  }

  return {
    invoice: publicInvoice(invoice),
    checkoutPath: `/pay/${rawToken}`,
    accessToken: rawToken,
  };
}

async function issueInvoice({ applicationReference, feeId, dueAt }, admin) {
  const application = await applicationRepository.findByReference(applicationReference);
  if (!application) fail(404, 'NOT_FOUND', 'Application not found.');
  return issueInvoiceForApplication(application, feeId, admin, dueAt);
}

async function loadInvoiceByToken(token) {
  if (!token) fail(401, 'UNAUTHORISED_INVOICE', 'A valid payment link is required.');
  const invoice = await repos.findInvoiceByAccessTokenHash(sha256(token));
  if (!invoice) fail(404, 'INVOICE_NOT_FOUND', 'This payment link is invalid or has expired.');
  return invoice;
}

async function getInvoiceForToken(token) {
  const methods = await assertPaymentsEnabled();
  const invoice = await loadInvoiceByToken(token);
  const receipt = invoice.status === 'paid' ? await repos.findLatestReceiptForInvoice(invoice.id) : null;
  return {
    invoice: publicInvoice(invoice, {
      receiptNumber: receipt?.receipt_number || null,
      paymentReference: receipt?.attempt_reference || null,
    }),
    methods,
  };
}

async function initializeFlutterwave(token) {
  const methods = await assertPaymentsEnabled();
  if (!methods.flutterwave.enabled) {
    fail(
      503,
      env.payments.flutterwaveKeyKind === 'public' ? 'FLUTTERWAVE_PUBLIC_KEY' : 'FLUTTERWAVE_DISABLED',
      env.payments.flutterwaveConfigMessage || 'Flutterwave is not enabled.'
    );
  }
  const invoice = await loadInvoiceByToken(token);
  if (invoice.status === 'paid') fail(409, 'INVOICE_PAID', 'This invoice is already paid.');
  if (invoice.status === 'cancelled') fail(409, 'INVOICE_CANCELLED', 'This invoice is cancelled.');

  const existing = await repos.findOpenAttempt(invoice.id, 'flutterwave');
  if (existing?.checkout_url) {
    return { checkoutUrl: existing.checkout_url, reference: existing.reference };
  }

  const reference = generateFinanceReference('AAIRI-PAY');
  const attempt = await repos.createAttempt({
    invoiceId: invoice.id,
    reference,
    method: 'flutterwave',
    provider: 'flutterwave',
    expectedAmount: invoice.amount_due,
    expectedCurrency: invoice.currency,
    status: 'initiated',
  });

  const checkout = await flutterwaveService.createHostedCheckout({
    txRef: reference,
    amount: Number(invoice.amount_due),
    currency: invoice.currency,
    redirectUrl: `${env.payments.publicSiteUrl}/pay/callback?token=${encodeURIComponent(token)}`,
    customer: {
      email: invoice.applicant_email,
      name: invoice.enterprise_name,
    },
    meta: {
      invoiceNumber: invoice.invoice_number,
      preferredPaymentCurrency: preferredPaymentCurrencyFromInvoice(invoice),
    },
  });

  await repos.updateAttempt(attempt.id, { checkout_url: checkout.link, status: 'pending' });
  await repos.addAttemptHistory(attempt.id, 'initiated', 'pending', null, 'Flutterwave checkout created');
  return { checkoutUrl: checkout.link, reference };
}

async function settleVerifiedAttempt(attempt, verifiedAmount, verifiedCurrency, providerTxId, actorId) {
  const existing = await repos.findPaymentByAttempt(attempt.id);
  if (existing) return { duplicate: true, payment: existing };

  const invoice = await repos.findInvoiceById(attempt.invoice_id);
  const amountOk = Number(verifiedAmount) === Number(attempt.expected_amount);
  const currencyOk = String(verifiedCurrency).toUpperCase() === String(attempt.expected_currency).toUpperCase();
  if (!amountOk || !currencyOk) {
    await repos.updateAttempt(attempt.id, { status: 'requires_reconciliation', provider_tx_id: providerTxId || attempt.provider_tx_id });
    await repos.addAttemptHistory(attempt.id, attempt.status, 'requires_reconciliation', actorId, 'Amount or currency mismatch');
    fail(409, 'AMOUNT_MISMATCH', 'Verified amount or currency does not match the invoice.');
  }

  const result = await withTransaction(async () => {
    const already = await repos.findPaymentByAttempt(attempt.id);
    if (already) return { duplicate: true, payment: already };

    await repos.updateAttempt(attempt.id, { status: 'verified', provider_tx_id: providerTxId || null });
    await repos.addAttemptHistory(attempt.id, attempt.status, 'verified', actorId, 'Payment verified');
    const payment = await repos.createVerifiedPayment({
      invoiceId: invoice.id,
      attemptId: attempt.id,
      paymentReference: generateFinanceReference('AAIRI-PAY'),
      method: attempt.method,
      providerTxId,
      amountReceived: verifiedAmount,
      currency: verifiedCurrency,
      verifiedBy: actorId || null,
      settlementStatus: 'collected',
    });
    await repos.markInvoicePaid(invoice.id, verifiedAmount);
    await repos.createReceipt({
      receiptNumber: generateFinanceReference('AAIRI-RCP'),
      paymentId: payment.id,
      snapshot: {
        invoiceNumber: invoice.invoice_number,
        applicationReference: invoice.application_reference,
        enterpriseName: invoice.enterprise_name,
        applicantEmail: invoice.applicant_email,
        feeName: invoice.fee_name,
        amountReceived: verifiedAmount,
        currency: verifiedCurrency,
        method: attempt.method,
        paymentReference: attempt.reference,
        verifiedAt: new Date().toISOString(),
      },
    });
    return { duplicate: false, payment };
  });
  if (!result.duplicate) {
    void notifyPayment({
      eventType: `payment_verified:${attempt.reference}`,
      reference: attempt.reference,
      subject: 'AAIRI payment successfully verified',
      intro: 'A payment has been verified and linked to an application. This is a payment notification only.',
      fields: {
        'Application reference': invoice.application_reference,
        Enterprise: invoice.enterprise_name,
        'Payment reference': attempt.reference,
        Amount: `${verifiedCurrency} ${verifiedAmount}`,
        Method: attempt.method,
        'Payment status': 'Paid',
      },
    });
    const application = await applicationRepository.findByReference(invoice.application_reference);
    const payload = application?.payload || {};
    const applicantName = payload.personalInfo?.fullName || invoice.applicant_email;
    const accepted =
      application && (application.status === 'approved' || application.status === 'shortlisted');
    void notifyApplicantPaid({
      to: invoice.applicant_email,
      applicantName,
      reference: invoice.application_reference,
      amount: verifiedAmount,
      currency: verifiedCurrency,
      accepted,
    }).catch((err) => console.error('[mail] applicant paid failed:', err.message));
    if (application) {
      const { maybeIssueProgrammeAccess } = require('../applicationAccessService');
      void maybeIssueProgrammeAccess(application).catch((err) =>
        console.error('[lms] programme access failed:', err.message)
      );
    }
  }
  return result;
}

async function verifyFlutterwave({ transactionId, txRef }) {
  await assertPaymentsEnabled();
  const data = await flutterwaveService.verifyTransaction(transactionId);
  const reference = txRef || data.tx_ref;
  const attempt = await repos.findAttemptByReference(reference);
  if (!attempt) fail(404, 'ATTEMPT_NOT_FOUND', 'No payment attempt matches that reference.');
  if (data.status !== 'successful') {
    await repos.updateAttempt(attempt.id, { status: 'failed', provider_tx_id: String(data.id) });
    void notifyPayment({
      eventType: `payment_failed:${reference}`,
      reference,
      subject: 'AAIRI payment verification failed',
      intro: 'A Flutterwave payment did not complete successfully. The application remains unpaid until a valid payment is verified.',
      fields: {
        'Payment reference': reference,
        'Provider status': data.status,
        'Payment status': 'Failed',
      },
    });
    return { verified: false, status: data.status, reference };
  }
  const result = await settleVerifiedAttempt(attempt, data.amount, data.currency, String(data.id), null);
  return { verified: true, duplicate: result.duplicate, reference };
}

async function handleFlutterwaveWebhook(headers, body) {
  const hash = headers['verif-hash'] || headers['flutterwave-signature'];
  if (!flutterwaveService.isValidV3Webhook(hash) && env.payments.flutterwaveWebhookSecret) {
    fail(401, 'INVALID_WEBHOOK', 'Invalid webhook signature.');
  }
  const txRef = body?.data?.tx_ref || body?.txRef;
  const id = body?.data?.id;
  const eventKey = String(body?.id || body?.data?.id || `${txRef}-${Date.now()}`);
  const recorded = await repos.recordWebhook({
    provider: 'flutterwave',
    eventKey,
    eventType: typeof body?.event === 'string' ? body.event : body?.event?.type,
    relatedReference: txRef,
    summary: { status: body?.data?.status, txRef },
  });
  if (recorded.duplicate) return { duplicate: true };
  try {
    if (id) {
      await verifyFlutterwave({ transactionId: id, txRef });
    }
    await repos.markWebhookProcessed(recorded.id, 'processed');
    return { duplicate: false };
  } catch (err) {
    await repos.markWebhookProcessed(recorded.id, 'failed', err.message);
    throw err;
  }
}

function proofWindow(attempt) {
  if (!attempt?.expires_at) {
    return { sentAt: null, proofDueAt: null, windowMs: BANK_PROOF_WINDOW_MS };
  }
  const due = new Date(attempt.expires_at);
  return {
    sentAt: new Date(due.getTime() - BANK_PROOF_WINDOW_MS).toISOString(),
    proofDueAt: due.toISOString(),
    windowMs: BANK_PROOF_WINDOW_MS,
  };
}

async function serializeBankPayin(attempt, invoice) {
  const bank = await repos.getBankSettings();
  const existing = await repos.findBankSubmissionByAttempt(attempt.id);
  let proofFileName = null;
  if (existing) {
    const docs = await repos.listDocuments(existing.id);
    proofFileName = docs[0]?.original_name || null;
  }
  return {
    reference: attempt.reference,
    invoice: publicInvoice(invoice),
    bank,
    narrationHint: attempt.reference,
    ...proofWindow(attempt),
    proofSubmitted: Boolean(existing),
    proofFileName,
    attemptStatus: attempt.status,
    pendingReceipt: existing ? pendingReceiptView(invoice, attempt, existing, proofFileName) : null,
  };
}

async function initializeBankTransfer(token) {
  const methods = await assertPaymentsEnabled();
  if (!methods.bankTransfer.enabled) fail(503, 'BANK_TRANSFER_DISABLED', 'Bank transfer is not enabled.');
  const invoice = await loadInvoiceByToken(token);
  if (invoice.status === 'paid') fail(409, 'INVOICE_PAID', 'This invoice is already paid.');
  const existing = await repos.findOpenAttempt(invoice.id, 'bank_transfer');
  if (existing) return serializeBankPayin(existing, invoice);
  const reference = generateFinanceReference('AAIRI-BTR');
  const created = await repos.createAttempt({
    invoiceId: invoice.id,
    reference,
    method: 'bank_transfer',
    provider: 'polaris',
    expectedAmount: invoice.amount_due,
    expectedCurrency: invoice.currency,
    status: 'awaiting_proof',
  });
  return serializeBankPayin(created, invoice);
}

async function markBankTransferSent(token, reference) {
  await assertPaymentsEnabled();
  const invoice = await loadInvoiceByToken(token);
  const attempt = await repos.findAttemptByReference(reference);
  if (!attempt || attempt.invoice_id !== invoice.id || attempt.method !== 'bank_transfer') {
    fail(404, 'ATTEMPT_NOT_FOUND', 'Bank transfer reference is invalid for this invoice.');
  }
  if (!attempt.expires_at) {
    const due = new Date(Date.now() + BANK_PROOF_WINDOW_MS);
    await repos.updateAttempt(attempt.id, { expires_at: due });
    await repos.addAttemptHistory(
      attempt.id,
      attempt.status,
      attempt.status,
      null,
      'Transfer marked as sent; 30-minute proof window started'
    );
    attempt.expires_at = due;
  }
  return serializeBankPayin(attempt, invoice);
}

async function submitBankProof(token, fields, file) {
  await assertPaymentsEnabled();
  const invoice = await loadInvoiceByToken(token);
  const attempt = await repos.findAttemptByReference(fields.reference);
  if (!attempt || attempt.invoice_id !== invoice.id || attempt.method !== 'bank_transfer') {
    fail(404, 'ATTEMPT_NOT_FOUND', 'Bank transfer reference is invalid for this invoice.');
  }
  const existing = await repos.findBankSubmissionByAttempt(attempt.id);
  if (existing) fail(409, 'EVIDENCE_EXISTS', 'Proof of payment has already been submitted for this attempt.');
  if (!file) fail(422, 'FILE_REQUIRED', 'A proof of payment file is required.');
  if (!attempt.expires_at) {
    fail(422, 'TRANSFER_NOT_SENT', 'Mark the transfer as sent before uploading your payment receipt.');
  }

  const submission = await repos.createBankSubmission({
    attemptId: attempt.id,
    senderAccountName: (fields.senderAccountName || '').trim() || 'Proof of payment',
    sendingBank: (fields.sendingBank || '').trim() || 'Not provided',
    sendingCountry: (fields.sendingCountry || '').trim() || 'Not provided',
    transferDate: fields.transferDate || new Date().toISOString().slice(0, 10),
    declaredAmount: fields.declaredAmount,
    declaredCurrency: fields.declaredCurrency,
    bankTransactionReference: fields.bankTransactionReference,
    narration: fields.narration,
    notes: fields.notes,
  });
  await repos.addDocument(submission.id, file);
  await repos.updateAttempt(attempt.id, { status: 'awaiting_verification' });
  await repos.addAttemptHistory(attempt.id, attempt.status, 'awaiting_verification', null, 'Proof of payment uploaded');
  const pending = pendingReceiptView(invoice, attempt, submission, file.originalName);
  void notifyPayment({
    eventType: `bank_awaiting:${attempt.reference}`,
    reference: attempt.reference,
    subject: 'AAIRI bank transfer awaiting verification',
    intro: 'An applicant has uploaded proof of a direct bank transfer. Please review the evidence in the administration dashboard.',
    fields: {
      'Application reference': invoice.application_reference,
      Enterprise: invoice.enterprise_name,
      'Payment reference': attempt.reference,
      'Payment status': 'Awaiting Bank Transfer Verification',
    },
  });
  return { submitted: true, reference: attempt.reference, pendingReceipt: pending };
}

async function reviewBankTransfer(id, action, body, admin) {
  const submission = await repos.findBankSubmissionById(id);
  if (!submission) fail(404, 'NOT_FOUND', 'Bank transfer submission not found.');
  const attempt = await repos.findAttemptById(submission.attempt_id);

  if (action === 'reject') {
    await repos.updateBankSubmission(id, {
      review_status: 'rejected',
      review_notes: body.notes || null,
      verified_by: admin.id,
      verified_at: new Date(),
    });
    await repos.updateAttempt(attempt.id, { status: 'rejected' });
    await repos.addAttemptHistory(attempt.id, attempt.status, 'rejected', admin.id, body.notes);
    await adminAuditRepository.create({
      actorId: admin.id,
      action: 'bank_transfers.reject',
      resourceType: 'bank_transfer',
      resourceId: id,
    });
    void notifyPayment({
      eventType: `payment_rejected:${attempt.reference}`,
      reference: attempt.reference,
      subject: 'AAIRI bank transfer rejected',
      intro: 'A direct bank transfer was reviewed and rejected. Payment status is Failed until a valid transfer is verified.',
      fields: {
        'Payment reference': attempt.reference,
        'Reviewed by': admin.fullName || admin.email || admin.id,
        'Payment status': 'Failed',
      },
    });
    return { rejected: true };
  }

  if (action === 'request-information') {
    await repos.updateBankSubmission(id, { review_status: 'information_requested', review_notes: body.notes || null });
    return { requested: true };
  }

  const actualAmount = body.actualAmount ?? submission.declared_amount;
  const actualCurrency = body.actualCurrency ?? submission.declared_currency;
  await repos.updateBankSubmission(id, {
    review_status: 'approved',
    actual_amount: actualAmount,
    actual_currency: actualCurrency,
    bank_statement_reference: body.bankStatementReference || null,
    review_notes: body.notes || null,
    verified_by: admin.id,
    verified_at: new Date(),
  });
  await settleVerifiedAttempt(attempt, actualAmount, actualCurrency, body.bankStatementReference || null, admin.id);
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'bank_transfers.approve',
    resourceType: 'bank_transfer',
    resourceId: id,
  });
  return { approved: true };
}

function pendingReceiptView(invoice, attempt, submission, proofFileName) {
  if (!submission) return null;
  return {
    receiptNumber: null,
    status: 'pending_verification',
    title: 'Payment receipt (pending verification)',
    invoiceNumber: invoice.invoice_number,
    applicationReference: invoice.application_reference,
    enterpriseName: invoice.enterprise_name,
    paymentReference: attempt.reference,
    amount: invoice.amount_due,
    currency: invoice.currency,
    proofFileName: proofFileName || null,
    submittedAt: submission.created_at || new Date().toISOString(),
  };
}

function publicReceipt(receipt, attempt, invoice) {
  if (!receipt) return null;
  const snapshot = receipt.snapshot || {};
  return {
    receiptNumber: receipt.receipt_number,
    invoiceNumber: snapshot.invoiceNumber || invoice.invoice_number,
    applicationReference: snapshot.applicationReference || invoice.application_reference,
    enterpriseName: snapshot.enterpriseName || invoice.enterprise_name,
    applicantEmail: snapshot.applicantEmail || invoice.applicant_email || null,
    feeName: snapshot.feeName || invoice.fee_name || null,
    amountReceived: snapshot.amountReceived ?? invoice.amount_paid,
    currency: snapshot.currency || invoice.currency,
    method: snapshot.method || attempt.method,
    paymentReference: snapshot.paymentReference || attempt.reference,
    verifiedAt: snapshot.verifiedAt || receipt.created_at || null,
  };
}

async function getStatusByReference(reference, token) {
  const invoice = await loadInvoiceByToken(token);
  const attempt = await repos.findAttemptByReference(reference);
  if (!attempt || attempt.invoice_id !== invoice.id) fail(404, 'ATTEMPT_NOT_FOUND', 'Payment reference not found.');
  const payment = await repos.findPaymentByAttempt(attempt.id);
  const receipt = payment ? await repos.findReceiptByPayment(payment.id) : null;
  const submission = attempt.method === 'bank_transfer' ? await repos.findBankSubmissionByAttempt(attempt.id) : null;
  let proofFileName = null;
  if (submission) {
    const docs = await repos.listDocuments(submission.id);
    proofFileName = docs[0]?.original_name || null;
  }
  return {
    reference: attempt.reference,
    method: attempt.method,
    status: attempt.status,
    invoiceStatus: invoice.status,
    receiptNumber: receipt?.receipt_number || null,
    receipt: publicReceipt(receipt, attempt, invoice),
    pendingReceipt: receipt ? null : pendingReceiptView(invoice, attempt, submission, proofFileName),
    proofFileName,
  };
}

async function getReceipt(reference, token) {
  const status = await getStatusByReference(reference, token);
  if (!status.receiptNumber) fail(404, 'RECEIPT_NOT_FOUND', 'No verified receipt is available yet.');
  const attempt = await repos.findAttemptByReference(reference);
  const payment = await repos.findPaymentByAttempt(attempt.id);
  return repos.findReceiptByPayment(payment.id);
}

function persistUpload(file) {
  const mime = String(file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  const allowedMime = new Set([
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/webp',
  ]);
  const allowedExt = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);
  if (!allowedMime.has(mime) && !allowedExt.has(ext)) {
    fail(422, 'INVALID_FILE', 'Only PDF, JPG, PNG or WebP files are accepted.');
  }
  const maxBytes = env.payments.maxUploadMb * 1024 * 1024;
  if (file.size > maxBytes) fail(422, 'FILE_TOO_LARGE', `Maximum upload size is ${env.payments.maxUploadMb} MB.`);
  const dir = uploadRoot();
  fs.mkdirSync(dir, { recursive: true });
  const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname || '')}`;
  const dest = path.join(dir, storedName);
  fs.writeFileSync(dest, file.buffer);
  return {
    storageKey: storedName,
    originalName: file.originalname,
    mimeType: file.mimetype,
    byteSize: file.size,
  };
}

async function documentAbsolutePath(documentId, admin) {
  if (!admin) fail(403, 'FORBIDDEN', 'Not allowed.');
  const doc = await repos.findDocumentById(documentId);
  if (!doc) fail(404, 'NOT_FOUND', 'Document not found.');
  return path.join(uploadRoot(), doc.storage_key);
}

module.exports = {
  getMethods,
  listPublishedPlans,
  resolveCurrentFee,
  createFee,
  updateFee,
  recommendFee,
  publishFee,
  issueInvoice,
  issueInvoiceForApplication,
  getInvoiceForToken,
  initializeFlutterwave,
  verifyFlutterwave,
  handleFlutterwaveWebhook,
  initializeBankTransfer,
  markBankTransferSent,
  submitBankProof,
  reviewBankTransfer,
  getStatusByReference,
  getReceipt,
  persistUpload,
  documentAbsolutePath,
  listFees: repos.listFees,
  listInvoices: repos.listInvoices,
  listAttempts: repos.listAttempts,
  listAttemptsForApplication: repos.listAttemptsForApplication,
  listBankSubmissions: repos.listBankSubmissions,
  findBankSubmissionById: repos.findBankSubmissionById,
  listDocuments: repos.listDocuments,
  financeTotals: repos.financeTotals,
  getBankSettings: repos.getBankSettings,
};
