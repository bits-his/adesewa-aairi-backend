const nodemailer = require('nodemailer');
const env = require('../setup/env');

let lastVerify = { configured: false, verified: null, at: null };

function isConfigured() {
  return Boolean(env.mail.host && env.mail.from);
}

function sanitizeHeader(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function transporter() {
  if (!isConfigured()) return null;
  const port = Number(env.mail.port) || 587;
  return nodemailer.createTransport({
    host: env.mail.host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: env.mail.user ? { user: env.mail.user, pass: env.mail.pass } : undefined,
    tls: { minVersion: 'TLSv1.2' },
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function brandFor(organisation) {
  const publicSite = String(env.payments?.publicSiteUrl || 'https://www.aairi.africa').replace(/\/+$/, '');
  if (organisation === 'acl') {
    return {
      name: 'Adesewa Concept Ltd',
      short: 'ACL',
      color: '#1b4332',
      logo: `${publicSite}/branding/acl-logo-primary.png`,
    };
  }
  return {
    name: 'African Agribusiness Investment-Readiness & Recognition Initiative',
    short: 'AAIRI',
    color: '#245240',
    logo: `${publicSite}/branding/aairi-logo.jpeg`,
  };
}

function wrapHtml({ organisation = 'aairi', heading, intro, rows, footer }) {
  const brand = brandFor(organisation);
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
<html><body style="margin:0;background:#f4f7f5;font-family:Georgia,'Times New Roman',serif;">
  <div style="max-width:640px;margin:24px auto;background:#ffffff;border:1px solid #dce3df;border-radius:16px;overflow:hidden;">
    <div style="background:${brand.color};color:#fff;padding:20px 24px;">
      <img src="${escapeHtml(brand.logo)}" alt="${escapeHtml(brand.short)}" width="120" style="display:block;max-height:48px;width:auto;margin-bottom:12px;background:#fff;padding:6px;border-radius:8px;" />
      <p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.85;">${escapeHtml(brand.name)}</p>
      <h1 style="margin:8px 0 0;font-size:22px;">${escapeHtml(heading)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;color:#4a5751;line-height:1.5;">${escapeHtml(intro)}</p>
      ${details ? `<table style="width:100%;border-collapse:collapse;font-size:14px;">${details}</table>` : ''}
      ${footer ? `<p style="margin:20px 0 0;color:#4a5751;font-size:13px;line-height:1.5;">${footer}</p>` : ''}
    </div>
    <div style="padding:14px 24px;background:#f7faf8;color:#6b7873;font-size:11px;">
      ${escapeHtml(brand.short)} notification. Do not reply to this message with confidential application documents.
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
    from: sanitizeHeader(env.mail.from),
    to: sanitizeHeader(to),
    subject: sanitizeHeader(subject),
    text,
    html: html || undefined,
    replyTo: sanitizeHeader(replyTo || env.mail.from),
  };
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await transport.sendMail(payload);
      return;
    } catch (err) {
      lastError = err;
      console.error(`[mail] send attempt ${attempt} failed:`, err.message);
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }
  throw lastError;
}

async function verifyOnStartup() {
  lastVerify.configured = isConfigured();
  lastVerify.at = new Date().toISOString();
  if (!isConfigured()) {
    lastVerify.verified = null;
    console.warn('[mail] SMTP is not configured (set SMTP_HOST and MAIL_FROM). Form submissions still save.');
    return lastVerify;
  }
  if (!env.mail.user) {
    console.warn('[mail] SMTP_USER is empty; STARTTLS will be attempted without authentication.');
  }
  try {
    await transporter().verify();
    lastVerify.verified = true;
    console.log('[mail] SMTP connection verified for outbound notifications.');
  } catch (err) {
    lastVerify.verified = false;
    console.error('[mail] SMTP connection failed:', err.message);
  }
  return lastVerify;
}

function getPublicStatus() {
  return {
    configured: isConfigured(),
    verified: lastVerify.verified,
  };
}

module.exports = {
  isConfigured,
  sendMail,
  escapeHtml,
  wrapHtml,
  sanitizeHeader,
  verifyOnStartup,
  getPublicStatus,
};
