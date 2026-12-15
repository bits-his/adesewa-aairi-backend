const mailService = require('./mailService');
const env = require('../setup/env');

const DEFAULT_NOTIFY = 'ibeere@aairi.africa';

function notifyTo() {
  return String(env.mail.notifyTo || DEFAULT_NOTIFY).trim() || DEFAULT_NOTIFY;
}

function linesFromFields(fields) {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
}

async function notifyStaff({ title, reference, fields, replyTo }) {
  const to = notifyTo();
  const text = `${title}\nReference: ${reference}\n\n${linesFromFields(fields)}\n\nThis submission is also stored in AAIRI Admin → Operations → Enquiries.`;
  const subject = `[AAIRI] ${title} — ${reference}`;
  if (!mailService.isConfigured()) {
    console.warn(`[mail] ${reference}: not emailed to ${to} (set SMTP_HOST and MAIL_FROM)`);
    return { sent: false, to, reason: 'not_configured' };
  }
  try {
    await mailService.sendMail({
      to,
      subject,
      text,
      replyTo: replyTo || undefined,
    });
    return { sent: true, to };
  } catch (err) {
    console.error(`[mail] ${reference}: failed to email ${to}:`, err.message);
    return { sent: false, to, reason: err.message };
  }
}

module.exports = {
  notifyTo,
  notifyStaff,
};
