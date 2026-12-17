const crypto = require('crypto');
const argon2 = require('argon2');
const lmsUserRepository = require('../repositories/lmsUserRepository');
const paymentRepos = require('../repositories/paymentRepositories');
const { alreadySent, notifyApplicantAccess } = require('./enquiryNotifyService');

const ACCEPTED = new Set(['approved', 'shortlisted']);

function isAcceptedStatus(status) {
  return ACCEPTED.has(String(status || ''));
}

function generateTempPassword() {
  return `Aairi-${crypto.randomBytes(4).toString('hex')}`;
}

async function applicationIsPaid(applicationId) {
  const invoices = await paymentRepos.listInvoicesForApplication(applicationId);
  return invoices.some((invoice) => String(invoice.status) === 'paid');
}

async function maybeIssueProgrammeAccess(application) {
  if (!application?.id || !application.referenceNumber) {
    return { issued: false, reason: 'missing_application' };
  }
  if (!isAcceptedStatus(application.status)) {
    return { issued: false, reason: 'not_accepted' };
  }
  const paid = await applicationIsPaid(application.id);
  if (!paid) {
    return { issued: false, reason: 'not_paid' };
  }

  const prior = await alreadySent(`applicant_access:${application.referenceNumber}`, application.referenceNumber);
  if (prior && prior.status === 'sent') {
    return { issued: false, reason: 'already' };
  }

  const email = String(application.applicantEmail || '').trim().toLowerCase();
  const payload = application.payload || {};
  const fullName = payload.personalInfo?.fullName || application.enterpriseName || email;
  const password = generateTempPassword();
  const passwordHash = await argon2.hash(password);

  let user = await lmsUserRepository.findByEmail(email);
  if (!user) {
    try {
      user = await lmsUserRepository.create({
        id: application.referenceNumber,
        email,
        passwordHash,
        fullName,
        role: 'participant',
        organization: application.enterpriseName || null,
      });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY' || err.errno === 1062) {
        user = await lmsUserRepository.findByEmail(email);
      } else {
        throw err;
      }
    }
  }

  if (!user) {
    return { issued: false, reason: 'user_missing' };
  }

  await lmsUserRepository.updatePasswordHash(user.id, passwordHash);
  if (user.role === 'applicant') {
    await lmsUserRepository.updateRole(user.id, 'participant');
  }

  const notified = await notifyApplicantAccess({
    to: email,
    applicantName: fullName,
    reference: application.referenceNumber,
    loginId: user.id,
    password,
  });

  return { issued: Boolean(notified?.sent), userId: user.id, notified };
}

module.exports = {
  isAcceptedStatus,
  applicationIsPaid,
  maybeIssueProgrammeAccess,
};
