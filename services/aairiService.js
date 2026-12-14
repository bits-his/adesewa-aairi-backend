const aairiContactRepository = require('../repositories/aairiContactRepository');
const aairiSponsorshipRepository = require('../repositories/aairiSponsorshipRepository');
const aairiInvestorRepository = require('../repositories/aairiInvestorRepository');
const aairiApplicationRepository = require('../repositories/aairiApplicationRepository');
const paymentRepos = require('../repositories/paymentRepositories');
const paymentService = require('./payments/paymentService');
const { createWithUniqueReference } = require('./referenceService');
const { hashIp } = require('../utils/codeGenerator');

async function createAairiContactEnquiry(data, clientIp) {
  const ipHash = hashIp(clientIp);
  return createWithUniqueReference({
    prefix: 'ENQ',
    insertFn: (enquiryCode) =>
      aairiContactRepository.create({
        enquiryCode,
        fullName: data.fullName,
        organisation: data.organisation || null,
        email: data.email,
        category: data.category,
        message: data.message,
        ipHash,
      }),
  });
}

async function createSponsorshipEnquiry(data, clientIp) {
  const ipHash = hashIp(clientIp);
  return createWithUniqueReference({
    prefix: 'SPN',
    insertFn: (sponsorshipCode) =>
      aairiSponsorshipRepository.create({
        sponsorshipCode,
        fullName: data.fullName,
        organisation: data.organisation,
        email: data.email,
        focusArea: data.focusArea,
        requestProspectus: data.requestProspectus !== undefined ? Boolean(data.requestProspectus) : true,
        message: data.message,
        ipHash,
      }),
  });
}

async function createInvestorInterest(data) {
  return createWithUniqueReference({
    prefix: 'INV',
    insertFn: (registrationCode) =>
      aairiInvestorRepository.create({
        registrationCode,
        fullName: data.fullName,
        organisation: data.organisation,
        role: data.role || null,
        email: data.email,
        phone: data.phone || null,
        investorType: data.investorType,
        forumInterest: data.forumInterest,
        focusValueChains: data.focusValueChains || [],
        ticketSizeRange: data.ticketSizeRange || null,
        notes: data.notes || null,
      }),
  });
}

async function createApplication(payload) {
  let selectedFee = await paymentService.resolveCurrentFee();
  if (!selectedFee && payload.selectedPlanSlug) {
    selectedFee = await paymentRepos.findFeeBySlug(payload.selectedPlanSlug);
  }
  if (selectedFee && (!selectedFee.is_published || !selectedFee.is_active)) {
    const err = new Error('The Call for Applications fee is not available.');
    err.statusCode = 422;
    err.code = 'PLAN_UNAVAILABLE';
    throw err;
  }

  const created = await createWithUniqueReference({
    prefix: 'AAIRI',
    insertFn: (referenceNumber) =>
      aairiApplicationRepository.create({
        referenceNumber,
        applicantEmail: payload.personalInfo.email,
        enterpriseName: payload.businessInfo.enterpriseName,
        countryOfOperation: payload.personalInfo.country,
        primaryValueChain: payload.businessInfo.productsOrServices.slice(0, 150),
        capitalNeededUsd: 0,
        selectedFeeId: selectedFee?.id || null,
        payload,
        status: 'received',
      }),
  });

  let checkout = null;
  if (selectedFee) {
    const application = await aairiApplicationRepository.findByReference(created.referenceNumber);
    checkout = await paymentService.issueInvoiceForApplication(application, selectedFee.id, null);
  }

  return {
    ...created,
    planName: selectedFee?.name || null,
    checkoutPath: checkout?.checkoutPath || null,
  };
}

async function getApplicationStatus(referenceNumber, email) {
  return aairiApplicationRepository.findStatusByReferenceAndEmail(referenceNumber, email);
}

module.exports = {
  createAairiContactEnquiry,
  createSponsorshipEnquiry,
  createInvestorInterest,
  createApplication,
  getApplicationStatus,
};
