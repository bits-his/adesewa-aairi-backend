const aairiService = require('../services/aairiService');
const idempotency = require('../services/idempotencyService');
const { sendSuccess, sendError } = require('../utils/response');

async function submitAairiContact(req, res, next) {
  try {
    const doc = await aairiService.createAairiContactEnquiry(req.validatedBody, req.ip);
    return sendSuccess(res, 201, {
      enquiryId: doc.enquiryCode,
      receivedAt: doc.createdAt.toISOString(),
    });
  } catch (err) {
    return next(err);
  }
}

async function submitSponsorship(req, res, next) {
  try {
    const doc = await aairiService.createSponsorshipEnquiry(req.validatedBody, req.ip);
    return sendSuccess(res, 201, {
      sponsorshipId: doc.sponsorshipCode,
      receivedAt: doc.createdAt.toISOString(),
    });
  } catch (err) {
    return next(err);
  }
}

async function submitInvestorInterest(req, res, next) {
  try {
    const doc = await aairiService.createInvestorInterest(req.validatedBody);
    return sendSuccess(res, 201, {
      investorRegistrationId: doc.registrationCode,
      receivedAt: doc.createdAt.toISOString(),
    });
  } catch (err) {
    return next(err);
  }
}

async function submitApplication(req, res, next) {
  try {
    const started = await idempotency.begin('applications', req);
    if (started.replay) {
      return res.status(started.replay.statusCode).json(started.replay.body);
    }
    const doc = await aairiService.createApplication(req.validatedBody);
    const data = {
      referenceNumber: doc.referenceNumber,
      status: doc.status,
      submittedAt: doc.createdAt.toISOString(),
      planName: doc.planName,
      checkoutPath: doc.checkoutPath,
    };
    const body = { success: true, data, requestId: res.locals.requestId };
    await idempotency.store('applications', started.keyHash, 201, body);
    return res.status(201).json(body);
  } catch (err) {
    return next(err);
  }
}

async function getApplicationStatus(req, res, next) {
  try {
    const { referenceNumber } = req.params;
    const { email } = req.query;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Query parameter email is required.', {
        email: 'Please provide the applicant email address.',
      });
    }

    const doc = await aairiService.getApplicationStatus(referenceNumber, email);

    if (!doc) {
      return sendError(res, 404, 'APPLICATION_NOT_FOUND', 'No application matched that reference number and email.');
    }

    return sendSuccess(res, 200, {
      referenceNumber: doc.referenceNumber,
      status: doc.status,
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  submitAairiContact,
  submitSponsorship,
  submitInvestorInterest,
  submitApplication,
  getApplicationStatus,
};
