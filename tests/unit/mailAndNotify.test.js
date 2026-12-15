const test = require('node:test');
const assert = require('node:assert/strict');
const mailService = require('../../services/mailService');
const { enquirySubject, applicationStatusLabel, paymentStatusLabel } = require('../../services/enquiryNotifyService');

test('sanitizeHeader strips CR/LF to prevent header injection', () => {
  assert.equal(mailService.sanitizeHeader('Hello\r\nBcc: evil@example.com'), 'Hello Bcc: evil@example.com');
});

test('isConfigured is false when SMTP_HOST is empty', () => {
  assert.equal(mailService.isConfigured(), false);
});

test('enquiry subjects distinguish AAIRI and ACL', () => {
  assert.equal(enquirySubject('aairi', 'Partnership enquiries'), '[AAIRI] New Contact Inquiry – Partnership enquiries');
  assert.equal(enquirySubject('acl', 'General Inquiries'), '[ACL] New Contact Inquiry – General Inquiries');
});

test('application HTML is branded and does not include payload secrets', () => {
  const html = mailService.wrapHtml({
    organisation: 'aairi',
    heading: 'New AAIRI programme application received',
    intro: 'Summary only',
    rows: [
      { label: 'Applicant name', value: 'Adaeze' },
      { label: 'Application reference', value: 'AAIRI-2026-00001' },
    ],
    footer: '<a href="https://admin.aairi.africa/login">Open</a>',
  });
  assert.match(html, /AAIRI/);
  assert.match(html, /Adaeze/);
  assert.doesNotMatch(html, /passport|nationalId|password/i);
});

test('ACL HTML uses ACL branding', () => {
  const html = mailService.wrapHtml({
    organisation: 'acl',
    heading: 'New ACL contact enquiry',
    intro: 'A new enquiry',
    rows: [{ label: 'Message', value: '<script>alert(1)</script>' }],
  });
  assert.match(html, /Adesewa Concept Ltd/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
});

test('status labels stay separate for application and payment', () => {
  assert.equal(applicationStatusLabel('received'), 'Submitted');
  assert.equal(paymentStatusLabel('unpaid'), 'Unpaid');
  assert.equal(paymentStatusLabel('awaiting_verification'), 'Awaiting Bank Transfer Verification');
  assert.equal(paymentStatusLabel('paid'), 'Paid');
});
