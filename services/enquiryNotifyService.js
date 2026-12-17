const mailService = require('./mailService');
const env = require('../setup/env');
const { execute } = require('../setup/db');

const DEFAULT_NOTIFY = 'ibeere@aairi.africa';

function fallbackTo() {
  return String(env.mail.notifyTo || DEFAULT_NOTIFY).trim() || DEFAULT_NOTIFY;
}

function recipientFor(kind, organisation = 'aairi') {
  if (kind === 'application') return String(env.mail.notifyApplications || fallbackTo()).trim();
  if (kind === 'payment') return String(env.mail.notifyPayments || fallbackTo()).trim();
  if (organisation === 'acl') return String(env.mail.notifyEnquiriesAcl || fallbackTo()).trim();
  return String(env.mail.notifyEnquiriesAairi || fallbackTo()).trim();
}

function notifyTo() {
  return fallbackTo();
}

function enquirySubject(organisation, formType) {
  const tag = organisation === 'acl' ? 'ACL' : 'AAIRI';
  return `[${tag}] New Contact Inquiry – ${formType || 'Enquiry'}`;
}

function rowsFromFields(fields) {
  return Object.entries(fields || {})
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([label, value]) => ({ label, value: Array.isArray(value) ? value.join(', ') : String(value) }));
}

function textFromRows(rows) {
  return rows.map((row) => `${row.label}: ${row.value}`).join('\n');
}

async function alreadySent(eventType, reference) {
  try {
    const [rows] = await execute(
      `SELECT id, status FROM aairi_notification_log WHERE event_type = ? AND reference_code = ? LIMIT 1`,
      [eventType, reference]
    );
    return rows[0] || null;
  } catch {
    return null;
  }
}

async function logNotification(entry) {
  try {
    await execute(
      `INSERT INTO aairi_notification_log
        (organisation, event_type, reference_code, recipient, subject, status, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         error_message = VALUES(error_message),
         recipient = VALUES(recipient),
         subject = VALUES(subject)`,
      [
        entry.organisation || 'aairi',
        entry.eventType,
        entry.reference,
        entry.to,
        entry.subject,
        entry.status,
        entry.error || null,
      ]
    );
  } catch (err) {
    console.error('[mail] could not write notification log:', err.message);
  }
}

async function dispatch({ organisation = 'aairi', eventType, reference, to, subject, heading, intro, fields, footerHtml, replyTo }) {
  const existing = await alreadySent(eventType, reference);
  if (existing && existing.status === 'sent') {
    return { sent: false, to, reason: 'duplicate' };
  }
  const rows = rowsFromFields(fields);
  const text = `${heading}\n\n${intro}\n\n${textFromRows(rows)}\n`;
  const html = mailService.wrapHtml({ organisation, heading, intro, rows, footer: footerHtml || '' });
  if (!mailService.isConfigured()) {
    console.warn(`[mail] ${reference}: not emailed to ${to} (set SMTP_HOST and MAIL_FROM)`);
    await logNotification({ organisation, eventType, reference, to, subject, status: 'skipped', error: 'not_configured' });
    return { sent: false, to, reason: 'not_configured' };
  }
  try {
    await mailService.sendMail({ to, subject, text, html, replyTo });
    await logNotification({ organisation, eventType, reference, to, subject, status: 'sent' });
    return { sent: true, to };
  } catch (err) {
    console.error(`[mail] ${reference}: failed to email ${to}:`, err.message);
    await logNotification({ organisation, eventType, reference, to, subject, status: 'failed', error: err.message.slice(0, 400) });
    return { sent: false, to, reason: err.message };
  }
}

async function notifyStaff({ title, reference, fields, replyTo, organisation = 'aairi', formType }) {
  const to = recipientFor('enquiry', organisation);
  const site = organisation === 'acl' ? 'ACL website' : 'AAIRI website';
  return dispatch({
    organisation,
    eventType: `enquiry:${reference}`,
    reference,
    to,
    subject: enquirySubject(organisation, formType || title),
    heading: title,
    intro: `A new ${String(formType || 'enquiry').toLowerCase()} has been submitted through the ${site}. Website: ${site}. Form type: ${formType || title}.`,
    fields: {
      ...fields,
      'Submission date': new Date().toISOString(),
      'Reference ID': reference,
    },
    footerHtml: `A copy of this submission has also been saved in the administrative dashboard.<br /><br /><a href="${adminLoginLink()}">Open administration dashboard</a>`,
    replyTo,
  });
}

function adminLoginLink() {
  return `${env.mail.adminUrl}/login`;
}

function applicationStatusLabel(status) {
  const map = {
    received: 'Submitted',
    under_review: 'Under Review',
    information_required: 'Additional Information Required',
    shortlisted: 'Approved',
    approved: 'Approved',
    not_selected: 'Rejected',
  };
  return map[status] || status || 'Submitted';
}

function paymentStatusLabel(status) {
  const map = {
    unpaid: 'Unpaid',
    pending: 'Pending',
    initiated: 'Pending',
    awaiting_proof: 'Awaiting Bank Transfer Verification',
    awaiting_verification: 'Awaiting Bank Transfer Verification',
    verified: 'Paid',
    paid: 'Paid',
    failed: 'Failed',
    rejected: 'Failed',
    cancelled: 'Failed',
    refunded: 'Refunded',
    partially_paid: 'Pending',
  };
  return map[status] || status || 'Unpaid';
}

function publicSite() {
  return String(env.payments.publicSiteUrl || 'https://www.aairi.africa').replace(/\/+$/, '');
}

function lmsLoginUrl() {
  return `${String(env.mail.lmsUrl || publicSite()).replace(/\/+$/, '')}`;
}

async function notifyApplicantReceived({
  to,
  applicantName,
  reference,
  organisationName,
  programme,
  checkoutPath,
}) {
  const payUrl = checkoutPath ? `${publicSite()}${checkoutPath.startsWith('/') ? '' : '/'}${checkoutPath}` : '';
  return dispatch({
    organisation: 'aairi',
    eventType: `applicant_received:${reference}`,
    reference,
    to,
    subject: `AAIRI application received — ${reference}`,
    heading: 'We have received your application',
    intro: `Thank you, ${applicantName || 'applicant'}. Your place in the application queue is recorded against the number below. 001 is the first complete application in this sequence.`,
    fields: {
      'Application number': reference,
      Organisation: organisationName,
      Programme: programme || 'AAIRI Call for Applications',
      'Next step': payUrl ? 'Complete payment using the link in this email.' : 'Our team will review your application.',
    },
    footerHtml: payUrl
      ? `Please keep this number. You will need it for payment, status checks, and programme login once you are accepted and paid.<br /><br /><a href="${payUrl}">Pay your selected plan</a>`
      : 'Please keep this number. You will need it for status checks and programme login once you are accepted and paid.',
  });
}

async function notifyApplicantStatus({ to, applicantName, reference, status }) {
  const accepted = status === 'approved' || status === 'shortlisted';
  const rejected = status === 'not_selected';
  const subject = accepted
    ? `AAIRI application accepted — ${reference}`
    : rejected
      ? `AAIRI application update — ${reference}`
      : `AAIRI application update — ${reference}`;
  const intro = accepted
    ? `Congratulations, ${applicantName || 'applicant'}. Application ${reference} has been accepted. Programme login details are sent after payment is confirmed.`
    : rejected
      ? `Thank you for applying. Application ${reference} was not selected on this round.`
      : `Application ${reference} is now ${applicationStatusLabel(status)}.`;
  return dispatch({
    organisation: 'aairi',
    eventType: `applicant_status:${status}:${reference}`,
    reference,
    to,
    subject,
    heading: accepted ? 'Your application has been accepted' : 'Application status update',
    intro,
    fields: {
      'Application number': reference,
      'Application status': applicationStatusLabel(status),
    },
  });
}

async function notifyApplicantPaid({ to, applicantName, reference, amount, currency, accepted }) {
  return dispatch({
    organisation: 'aairi',
    eventType: `applicant_paid:${reference}`,
    reference,
    to,
    subject: `AAIRI payment received — ${reference}`,
    heading: 'We have received your payment',
    intro: accepted
      ? `Thank you, ${applicantName || 'applicant'}. Payment for ${reference} is confirmed. Your unique login ID and password follow in a separate email.`
      : `Thank you, ${applicantName || 'applicant'}. Payment for ${reference} is confirmed. Login details will be sent when your application is accepted.`,
    fields: {
      'Application number': reference,
      Amount: amount != null ? `${currency || ''} ${amount}`.trim() : '',
    },
  });
}

async function notifyApplicantAccess({ to, applicantName, reference, loginId, password }) {
  return dispatch({
    organisation: 'aairi',
    eventType: `applicant_access:${reference}`,
    reference,
    to,
    subject: `AAIRI programme login — ${reference}`,
    heading: 'Your unique ID and password',
    intro: `Welcome, ${applicantName || 'participant'}. You are accepted and paid. Use these details to sign in to the AAIRI Learning Hub.`,
    fields: {
      'Application number': reference,
      'Login ID': loginId,
      Email: to,
      Password: password,
      'Learning Hub': lmsLoginUrl(),
    },
    footerHtml:
      'Change this password after your first sign-in. Keep the application number — it is your early-bird order (001 is first).',
  });
}

async function notifyApplication({
  reference,
  applicantName,
  organisationName,
  programme = 'AAIRI Call for Applications',
  status = 'received',
  paymentStatus = 'unpaid',
  submittedAt,
}) {
  const to = recipientFor('application', 'aairi');
  const login = adminLoginLink();
  return dispatch({
    organisation: 'aairi',
    eventType: `application_submitted:${reference}`,
    reference,
    to,
    subject: 'New AAIRI Programme Application Received',
    heading: 'New AAIRI programme application received',
    intro:
      'A new applicant has successfully submitted an application. Administrative review is required. For security reasons, the complete application and supporting documents are not included in this email.',
    fields: {
      'Applicant name': applicantName,
      'Application reference': reference,
      Programme: programme,
      Organisation: organisationName,
      'Submission date': submittedAt || new Date().toISOString(),
      'Application status': applicationStatusLabel(status),
      'Payment status': paymentStatusLabel(paymentStatus),
    },
    footerHtml: `Please log in to the AAIRI Administration Dashboard to view the complete application, review submitted documents, verify payment and manage the applicant's status.<br /><br /><a href="${login}">Open AAIRI Administration Dashboard</a>`,
  });
}

async function notifyPayment({ eventType, reference, subject, intro, fields }) {
  const to = recipientFor('payment', 'aairi');
  return dispatch({
    organisation: 'aairi',
    eventType,
    reference,
    to,
    subject,
    heading: subject,
    intro,
    fields,
    footerHtml: `<a href="${adminLoginLink()}">Open AAIRI Administration Dashboard</a>`,
  });
}

async function findLatestNotification(reference) {
  try {
    const [rows] = await execute(
      `SELECT id, event_type, reference_code, recipient, subject, status, error_message, created_at
       FROM aairi_notification_log
       WHERE reference_code = ?
       ORDER BY id DESC
       LIMIT 8`,
      [reference]
    );
    return rows;
  } catch {
    return [];
  }
}

async function mapNotifications(references) {
  const unique = [...new Set((references || []).filter(Boolean))];
  if (!unique.length) return {};
  try {
    const [rows] = await execute(
      `SELECT id, event_type, reference_code, status, error_message, created_at, subject
       FROM aairi_notification_log
       WHERE reference_code IN (${unique.map(() => '?').join(',')})
       ORDER BY id ASC`,
      unique
    );
    const map = {};
    for (const row of rows) {
      map[row.reference_code] = row;
    }
    return map;
  } catch {
    return {};
  }
}

async function retryNotification({ eventType, reference }) {
  const existing = await alreadySent(eventType, reference);
  if (existing && existing.status === 'sent') {
    return { retried: false, reason: 'already_sent', notification: existing };
  }

  if (String(eventType).startsWith('enquiry:')) {
    const aairiContactRepository = require('../repositories/aairiContactRepository');
    const enquiry = await aairiContactRepository.findByCode(reference);
    if (!enquiry) {
      const err = new Error('Enquiry was not found.');
      err.statusCode = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }
    const organisation = String(enquiry.enquiry_code || '').startsWith('ACL') ? 'acl' : 'aairi';
    const result = await notifyStaff({
      organisation,
      formType: enquiry.category,
      title: `New ${enquiry.category}`,
      reference: enquiry.enquiry_code,
      replyTo: enquiry.email,
      fields: {
        'Full name': enquiry.full_name,
        Organisation: enquiry.organisation,
        'Email address': enquiry.email,
        Category: enquiry.category,
        Message: enquiry.message,
      },
    });
    return { retried: true, ...result };
  }

  if (String(eventType).startsWith('application_submitted:')) {
    const aairiApplicationRepository = require('../repositories/aairiApplicationRepository');
    const application = await aairiApplicationRepository.findByReference(reference);
    if (!application) {
      const err = new Error('Application was not found.');
      err.statusCode = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }
    const payload = application.payload || {};
    const result = await notifyApplication({
      reference: application.referenceNumber,
      applicantName: payload.personalInfo?.fullName || application.applicantEmail,
      organisationName: application.enterpriseName,
      programme: 'AAIRI Call for Applications',
      status: application.status,
      paymentStatus: 'unpaid',
      submittedAt: application.createdAt,
    });
    return { retried: true, ...result };
  }

  const result = await dispatch({
    organisation: 'aairi',
    eventType,
    reference,
    to: recipientFor('payment', 'aairi'),
    subject: existing?.subject || 'AAIRI payment notification',
    heading: existing?.subject || 'Payment notification',
    intro: 'This is a retried payment notification. Check the administration dashboard for the verified payment record.',
    fields: { Reference: reference },
  });
  return { retried: true, ...result };
}

module.exports = {
  alreadySent,
  notifyTo,
  notifyStaff,
  notifyApplication,
  notifyApplicantReceived,
  notifyApplicantStatus,
  notifyApplicantPaid,
  notifyApplicantAccess,
  notifyPayment,
  recipientFor,
  applicationStatusLabel,
  paymentStatusLabel,
  enquirySubject,
  findLatestNotification,
  mapNotifications,
  retryNotification,
};
