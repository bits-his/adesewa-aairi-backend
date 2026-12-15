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
  const html = mailService.wrapHtml({ heading, intro, rows, footer: footerHtml || '' });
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
    subject: `New ${formType || title} — ${organisation === 'acl' ? 'ACL' : 'AAIRI'} Website`,
    heading: title,
    intro: `A new ${String(formType || 'enquiry').toLowerCase()} has been submitted through the ${site}. A copy is stored in the administration dashboard.`,
    fields: {
      ...fields,
      'Submission date': new Date().toISOString(),
      'Reference ID': reference,
    },
    footerHtml: 'A copy of this submission has also been saved in the administrative dashboard.',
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
    subject: 'New AAIRI Application Received — Action Required',
    heading: 'New AAIRI application received',
    intro:
      'A new application has been successfully submitted through the AAIRI website. A new applicant requires administrative review. For security reasons, the complete application information is not included in this email.',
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

module.exports = {
  notifyTo,
  notifyStaff,
  notifyApplication,
  notifyPayment,
  recipientFor,
  applicationStatusLabel,
  paymentStatusLabel,
};
