const nodemailer = require('nodemailer');
const env = require('../setup/env');

function isConfigured() {
  return Boolean(env.mail.host && env.mail.from);
}

function transporter() {
  if (!isConfigured()) return null;
  return nodemailer.createTransport({
    host: env.mail.host,
    port: env.mail.port,
    secure: env.mail.port === 465,
    auth: env.mail.user ? { user: env.mail.user, pass: env.mail.pass } : undefined,
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapHtml({ heading, intro, rows, footer }) {
  const details = (rows || [])
    .filter((row) => row && row.value !== undefined && row.value !== null && String(row.value).trim() !== '')
    .map(
      (row) =>
        `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e6eee9;color:#4a5751;width:180px;vertical-align:top;">${escapeHtml(row.label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e6eee9;color:#141716;white-space:pre-wrap;">${escapeHtml(row.value)}</td>
        </tr>`
    )
    .join('');
  return `<!DOCTYPE html>
<html><body style="margin:0;background:#f4f7f5;font-family:Georgia,serif;">
  <div style="max-width:640px;margin:24px auto;background:#ffffff;border:1px solid #dce3df;border-radius:16px;overflow:hidden;">
    <div style="background:#245240;color:#fff;padding:20px 24px;">
      <p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.8;">AAIRI / Adesewa Concept Ltd</p>
      <h1 style="margin:8px 0 0;font-size:22px;">${escapeHtml(heading)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;color:#4a5751;line-height:1.5;">${escapeHtml(intro)}</p>
      ${details ? `<table style="width:100%;border-collapse:collapse;font-size:14px;">${details}</table>` : ''}
      ${footer ? `<p style="margin:20px 0 0;color:#4a5751;font-size:13px;line-height:1.5;">${footer}</p>` : ''}
    </div>
  </div>
</body></html>`;
}

async function sendMail({ to, subject, text, html, replyTo }) {
  const transport = transporter();
  if (!transport) {
    const err = new Error('Outbound email is not configured. Set SMTP_HOST and MAIL_FROM.');
    err.statusCode = 503;
    err.code = 'MAIL_NOT_CONFIGURED';
    throw err;
  }
  const payload = {
    from: env.mail.from,
    to,
    subject,
    text,
    html: html || undefined,
    replyTo: replyTo || env.mail.from,
  };
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await transport.sendMail(payload);
      return;
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }
  throw lastError;
}

module.exports = {
  isConfigured,
  sendMail,
  escapeHtml,
  wrapHtml,
};
