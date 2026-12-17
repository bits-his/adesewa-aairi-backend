const aairiContactRepository = require('../repositories/aairiContactRepository');
const aairiSponsorshipRepository = require('../repositories/aairiSponsorshipRepository');
const aairiInvestorRepository = require('../repositories/aairiInvestorRepository');
const aairiApplicationRepository = require('../repositories/aairiApplicationRepository');
const paymentRepos = require('../repositories/paymentRepositories');
const paymentService = require('./payments/paymentService');
const { createWithUniqueReference } = require('./referenceService');
const { allocateApplicationReference } = require('./sequenceService');
const { hashIp } = require('../utils/codeGenerator');
const { notifyStaff, notifyApplication, notifyApplicantReceived } = require('./enquiryNotifyService');

async function createAairiContactEnquiry(data, clientIp) {
  const ipHash = hashIp(clientIp);
  const created = await createWithUniqueReference({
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
  await notifyStaff({
    organisation: 'aairi',
    formType: data.category,
    title: `New ${data.category}`,
    reference: created.enquiryCode,
    replyTo: data.email,
    fields: {
      'Full name': data.fullName,
      Organisation: data.organisation,
      'Email address': data.email,
      Category: data.category,
      Message: data.message,
    },
  });
  return created;
}

async function createSponsorshipEnquiry(data, clientIp) {
  const ipHash = hashIp(clientIp);
  const created = await createWithUniqueReference({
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
  await aairiContactRepository.create({
    enquiryCode: created.sponsorshipCode,
    fullName: data.fullName,
    organisation: data.organisation,
    email: data.email,
    category: 'Sponsorship',
    message: `Focus: ${data.focusArea}\nProspectus requested: ${data.requestProspectus !== false ? 'Yes' : 'No'}\n\n${data.message}`,
    ipHash,
  }).catch((err) => console.error('[enquiries] could not mirror sponsorship into Enquiries:', err.message));
  await notifyStaff({
    organisation: 'aairi',
    formType: 'Sponsorship enquiry',
    title: 'New sponsorship enquiry',
    reference: created.sponsorshipCode,
    replyTo: data.email,
    fields: {
      'Full name': data.fullName,
      Organisation: data.organisation,
      'Email address': data.email,
      'Focus area': data.focusArea,
      Prospectus: data.requestProspectus !== false ? 'Yes' : 'No',
      Message: data.message,
    },
  });
  return created;
}

async function createInvestorInterest(data) {
  const created = await createWithUniqueReference({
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
  await aairiContactRepository.create({
    enquiryCode: created.registrationCode,
    fullName: data.fullName,
    organisation: data.organisation,
    email: data.email,
    category: 'Investor enquiry',
    message: [
      data.role ? `Role: ${data.role}` : null,
      data.phone ? `Phone: ${data.phone}` : null,
      `Investor type: ${data.investorType}`,
      `Forum interest: ${data.forumInterest}`,
      data.focusValueChains?.length ? `Value chains: ${data.focusValueChains.join(', ')}` : null,
      data.ticketSizeRange ? `Ticket size: ${data.ticketSizeRange}` : null,
      data.notes ? `\n${data.notes}` : null,
    ]
      .filter(Boolean)
      .join('\n'),
  }).catch((err) => console.error('[enquiries] could not mirror investor interest into Enquiries:', err.message));
  await notifyStaff({
    organisation: 'aairi',
    formType: 'Investor enquiry',
    title: 'New investor enquiry',
    reference: created.registrationCode,
    replyTo: data.email,
    fields: {
      'Full name': data.fullName,
      Organisation: data.organisation,
      Role: data.role,
      'Email address': data.email,
      'Phone number': data.phone,
      'Investor type': data.investorType,
      'Forum interest': data.forumInterest,
      'Focus value chains': (data.focusValueChains || []).join(', '),
      'Ticket size range': data.ticketSizeRange,
      Message: data.notes,
    },
  });
  return created;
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

  const referenceNumber = await allocateApplicationReference();
  const created = await aairiApplicationRepository.create({
    referenceNumber,
    applicantEmail: payload.personalInfo.email,
    enterpriseName: payload.businessInfo.enterpriseName,
    countryOfOperation: payload.personalInfo.country,
    primaryValueChain: payload.businessInfo.productsOrServices.slice(0, 150),
    capitalNeededUsd: 0,
    selectedFeeId: selectedFee?.id || null,
    payload,
    status: 'received',
  });

  let checkout = null;
  if (selectedFee) {
    const application = await aairiApplicationRepository.findByReference(created.referenceNumber);
    checkout = await paymentService.issueInvoiceForApplication(application, selectedFee.id, null);
  }

  const applicantName = payload.personalInfo?.fullName || payload.personalInfo?.email || created.referenceNumber;
  await notifyApplication({
    reference: created.referenceNumber,
    applicantName,
    organisationName: payload.businessInfo?.enterpriseName || created.enterpriseName,
    programme: selectedFee?.name ? `AAIRI Call for Applications — ${selectedFee.name}` : 'AAIRI Call for Applications',
    status: created.status || 'received',
    paymentStatus: checkout ? 'unpaid' : 'unpaid',
    submittedAt: created.createdAt,
  });
  await notifyApplicantReceived({
    to: payload.personalInfo.email,
    applicantName,
    reference: created.referenceNumber,
    organisationName: payload.businessInfo?.enterpriseName || created.enterpriseName,
    programme: selectedFee?.name ? `AAIRI Call for Applications — ${selectedFee.name}` : 'AAIRI Call for Applications',
    checkoutPath: checkout?.checkoutPath || null,
  });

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
