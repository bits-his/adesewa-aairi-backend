const aclContactRepository = require('../repositories/aclContactRepository');
const aclEoiRepository = require('../repositories/aclEoiRepository');
const aairiContactRepository = require('../repositories/aairiContactRepository');
const { createWithUniqueReference } = require('./referenceService');
const { hashIp } = require('../utils/codeGenerator');
const { notifyStaff } = require('./enquiryNotifyService');

const ACL_CATEGORY_MAP = {
  'Agribusiness Support': 'Agribusiness application',
  'AAIRI Programme': 'Agribusiness application',
  'AVC Community Membership': 'General enquiry',
  'Investor & Financial Partnership': 'Investor enquiry',
  'Development & Donor Collaboration': 'Strategic partnership',
  'Farm Programme Management': 'Agribusiness application',
  'General Inquiries': 'General enquiry',
};

function mapAclCategory(category) {
  return ACL_CATEGORY_MAP[category] || 'General enquiry';
}

async function mirrorAdminEnquiry(payload) {
  try {
    await aairiContactRepository.create(payload);
  } catch (err) {
    console.error('[enquiries] could not mirror into Admin Enquiries:', err.message);
  }
}

async function createAclContactInquiry(data, clientIp) {
  const ipHash = hashIp(clientIp);
  const created = await createWithUniqueReference({
    prefix: 'ACL-INQ',
    insertFn: (inquiryCode) =>
      aclContactRepository.create({
        inquiryCode,
        fullName: data.fullName,
        email: data.email,
        phoneNumber: data.phoneNumber,
        organization: data.organization || null,
        stateOrLocation: data.stateOrLocation || null,
        category: data.category,
        message: data.message,
        consentGiven: Boolean(data.consentGiven),
        ipHash,
      }),
  });
  const message = [
    data.phoneNumber ? `Phone: ${data.phoneNumber}` : null,
    data.stateOrLocation ? `Location: ${data.stateOrLocation}` : null,
    data.category ? `ACL category: ${data.category}` : null,
    '',
    data.message,
  ]
    .filter((line) => line !== null)
    .join('\n');
  await mirrorAdminEnquiry({
    enquiryCode: created.inquiryCode,
    fullName: data.fullName,
    organisation: data.organization || null,
    email: data.email,
    category: mapAclCategory(data.category),
    message,
    ipHash,
  });
  await notifyStaff({
    organisation: 'acl',
    formType: data.category || 'ACL enquiry',
    title: 'New ACL contact enquiry',
    reference: created.inquiryCode,
    replyTo: data.email,
    fields: {
      'Full name': data.fullName,
      Organisation: data.organization,
      'Email address': data.email,
      'Phone number': data.phoneNumber,
      Location: data.stateOrLocation,
      Category: data.category,
      Message: data.message,
      Consent: data.consentGiven ? 'Yes' : 'No',
    },
  });
  return created;
}

async function createAclAairiEoi(data, clientIp) {
  const ipHash = hashIp(clientIp);
  const created = await createWithUniqueReference({
    prefix: 'ACL-EOI',
    insertFn: (eoiCode) =>
      aclEoiRepository.create({
        eoiCode,
        fullName: data.fullName,
        agribusinessName: data.agribusinessName,
        valueChainFocus: data.valueChainFocus,
        email: data.email,
        phoneNumber: data.phoneNumber,
        stateOrLocation: data.stateOrLocation,
        ipHash,
      }),
  });
  const message = [
    `Agribusiness: ${data.agribusinessName}`,
    `Value chain: ${data.valueChainFocus}`,
    data.phoneNumber ? `Phone: ${data.phoneNumber}` : null,
    data.stateOrLocation ? `Location: ${data.stateOrLocation}` : null,
    '',
    'ACL website AAIRI expression of interest.',
  ]
    .filter(Boolean)
    .join('\n');
  await mirrorAdminEnquiry({
    enquiryCode: created.eoiCode,
    fullName: data.fullName,
    organisation: data.agribusinessName,
    email: data.email,
    category: 'Agribusiness application',
    message,
    ipHash,
  });
  await notifyStaff({
    organisation: 'acl',
    formType: 'AAIRI expression of interest',
    title: 'New AAIRI expression of interest (ACL website)',
    reference: created.eoiCode,
    replyTo: data.email,
    fields: {
      'Full name': data.fullName,
      Agribusiness: data.agribusinessName,
      'Value chain': data.valueChainFocus,
      'Email address': data.email,
      'Phone number': data.phoneNumber,
      Location: data.stateOrLocation,
    },
  });
  return created;
}

module.exports = {
  createAclContactInquiry,
  createAclAairiEoi,
};
