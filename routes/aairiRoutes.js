const express = require('express');
const { z } = require('zod');
const {
  submitAairiContact,
  submitSponsorship,
  submitInvestorInterest,
  submitApplication,
  getApplicationStatus,
} = require('../controllers/aairiController');
const partnerPublicController = require('../controllers/partnerPublicController');
const { validateBody } = require('../middleware/validate');
const { formRateLimiter, applicationRateLimiter, statusRateLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

const aairiContactSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  organisation: z.string().trim().max(150).optional().or(z.literal('')),
  email: z.string().trim().email('Please provide a valid email address').max(190),
  category: z.enum([
    'Agribusiness application',
    'Bootcamp enquiry',
    'Investor enquiry',
    'Awards and recognition',
    'Sponsorship',
    'Strategic partnership',
    'Media enquiry',
    'General enquiry',
  ]),
  message: z.string().trim().min(15, 'Message must be at least 15 characters').max(4000),
  captchaToken: z.string().optional(),
});

const sponsorshipSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  organisation: z.string().trim().min(2, 'Organisation is required').max(150),
  email: z.string().trim().email('Please provide a valid email address').max(190),
  focusArea: z.enum([
    'Programme & Bootcamp Support',
    'Awards & Recognition Conference',
    'Botswana Pre-Investors Forum',
    'Toronto Follow-Up Forum',
    'General Programme Sponsorship',
  ]),
  requestProspectus: z.boolean().optional().default(true),
  message: z.string().trim().min(15, 'Message must be at least 15 characters').max(4000),
  captchaToken: z.string().optional(),
});

const investorInterestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  organisation: z.string().trim().min(2).max(150),
  role: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().email().max(190),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  investorType: z.enum([
    'Impact Investor',
    'Development Finance Institution (DFI)',
    'Financial Institution',
    'Agricultural Investment Fund',
    'Institutional Investor',
    'Private / HNW Investor',
    'International Business Network',
  ]),
  forumInterest: z
    .array(z.enum(['Botswana Forum', 'Toronto Forum', 'Virtual Deal Pipeline']))
    .min(1, 'Select at least one forum of interest'),
  focusValueChains: z.array(z.string().trim()).optional(),
  ticketSizeRange: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  consentToContact: z.literal(true, {
    errorMap: () => ({ message: 'Consent to contact is required' }),
  }),
  captchaToken: z.string().optional(),
});

function maxWords(max) {
  return (value) => {
    const count = value.trim() === '' ? 0 : value.trim().split(/\s+/).length;
    return count >= 1 && count <= max;
  };
}

const applicationSchema = z
  .object({
    personalInfo: z.object({
      fullName: z.string().trim().min(2).max(120),
      title: z.string().trim().min(2).max(80),
      gender: z.string().trim().min(1).max(80),
      age: z.string().trim().min(1).max(10),
      country: z.string().trim().min(2).max(100),
      region: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(190),
      phone: z.string().trim().min(6).max(40),
      highestEducation: z.string().trim().min(2).max(120),
      preferredLanguage: z.string().trim().min(2).max(80),
      ownerStatus: z.enum(['Yes, sole owner', 'Yes, co-owner', 'N/A', 'Other']),
      ownerRoleOther: z.string().trim().max(180).optional().or(z.literal('')),
      inclusiveOwnershipLeadership: z.enum(['Yes', 'No', 'Prefer not to say', 'N/A']),
    }),
    entrepreneurialStory: z.object({
      aboutYourself: z.string().trim().refine(maxWords(300), 'Maximum 300 words.'),
      whyStarted: z.string().trim().refine(maxWords(250), 'Maximum 250 words.'),
      problemSolving: z.string().trim().refine(maxWords(250), 'Maximum 250 words.'),
      motivationWhenDifficult: z.string().trim().refine(maxWords(200), 'Maximum 200 words.'),
      challengeOvercome: z.string().trim().refine(maxWords(300), 'Maximum 300 words.'),
      biggestLesson: z.string().trim().refine(maxWords(250), 'Maximum 250 words.'),
    }),
    businessInfo: z.object({
      enterpriseName: z.string().trim().min(2).max(180),
      location: z.string().trim().min(2).max(180),
      yearStarted: z.string().trim().min(2).max(20),
      registrationStatus: z.enum(['Registered', 'Registration in Progress', 'Not Yet Registered', 'N/A']),
      productsOrServices: z.string().trim().min(2).max(500),
      customers: z.array(z.string().trim()).min(1),
      customersOther: z.string().trim().max(180).optional().or(z.literal('')),
      customerCountEstimate: z.string().trim().min(1).max(40),
      generatingIncome: z.enum(['Yes', 'No', 'N/A']),
      annualRevenueBand: z.string().trim().min(1).max(120),
      annualRevenueAmount: z.string().trim().max(40).optional().or(z.literal('')),
      revenueCurrency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, 'Select a 3-letter currency.'),
      preferredPaymentCurrency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, 'Select a 3-letter currency.'),
      revenuePreferNotToSay: z.boolean().optional(),
      seekingInvestment: z.enum(['Yes', 'Not currently seeking investment', 'N/A']),
      investmentUses: z.array(z.string().trim()).min(1),
      investmentUseOther: z.string().trim().max(180).optional().or(z.literal('')),
    }),
    businessHealth: z.object({
      strengths: z.array(z.string().trim()).min(1).max(5),
      strengthsOther: z.string().trim().max(180).optional().or(z.literal('')),
      helpNeeded: z.array(z.string().trim()).min(1),
      helpNeededOther: z.string().trim().max(180).optional().or(z.literal('')),
    }),
    vision: z.object({
      fiveYearGoal: z.string().trim().refine(maxWords(300), 'Maximum 300 words.'),
      biggestObstacle: z.string().trim().refine(maxWords(250), 'Maximum 250 words.'),
      oneChallengeThisYear: z.string().trim().min(5).max(1000),
    }),
    resourcesAndPartnerships: z.object({
      resourcesHave: z.array(z.string().trim()).min(1),
      resourcesHaveOther: z.string().trim().max(180).optional().or(z.literal('')),
      resourcesNeed: z.array(z.string().trim()).min(1),
      resourcesNeedOther: z.string().trim().max(180).optional().or(z.literal('')),
      canContribute: z.array(z.string().trim()).min(1),
      canContributeOther: z.string().trim().max(180).optional().or(z.literal('')),
      interestedInCollaborating: z.enum(['Yes', 'No', 'N/A']),
      partnerTypes: z.array(z.string().trim()).min(1),
      partnerTypesOther: z.string().trim().max(180).optional().or(z.literal('')),
    }),
    climateAndCommunity: z.object({
      improveLives: z.string().trim().refine(maxWords(250), 'Maximum 250 words.'),
      protectEnvironment: z.string().trim().refine(maxWords(250), 'Maximum 250 words.'),
      climateSmartPractices: z.array(z.string().trim()).min(1),
      climateSmartOther: z.string().trim().max(180).optional().or(z.literal('')),
    }),
    growingAcrossAfrica: z.object({
      soldOutsideCountry: z.enum(['Yes', 'No', 'N/A']),
      exportCountries: z.string().trim().max(500).optional().or(z.literal('')),
      wantToSellInOtherAfricanCountries: z.enum(['Yes', 'No', 'N/A']),
    }),
    readinessSelfAssessment: z.object({
      exportReadiness: z.enum([
        '1 - Not ready at all',
        '2',
        '3',
        '4',
        '5 - Fully ready',
        'N/A (not sure)',
      ]),
      investmentReadiness: z.enum([
        '1 - Not ready at all',
        '2',
        '3',
        '4',
        '5 - Fully ready',
        'N/A (not sure)',
      ]),
      existingMaterials: z.array(z.string().trim()).min(1),
    }),
    commitment: z.object({
      whyJoinBootcamp: z.string().trim().refine(maxWords(300), 'Maximum 300 words.'),
      hopeToAchieve: z.string().trim().refine(maxWords(300), 'Maximum 300 words.'),
      attendAllSessions: z.enum(['Yes', 'No', 'N/A (not sure)']),
      workWithAfricanEntrepreneurs: z.enum(['Yes', 'No', 'N/A']),
      mentoringAndInvestorEngagement: z.enum(['Yes', 'No', 'N/A']),
    }),
    supportingDocumentsInfo: z.object({
      requiredChecklist: z.array(z.string().trim()).min(1),
      optionalChecklist: z.array(z.string().trim()).optional(),
      websiteOrVideoLink: z.string().trim().max(500).optional().or(z.literal('')),
    }),
    supportingDocuments: z
      .array(
        z.object({
          documentType: z.string(),
          fileKey: z.string(),
          fileName: z.string(),
        })
      )
      .optional(),
    consent: z.object({
      accurateInformationDeclared: z.literal(true),
      privacyPolicyAccepted: z.literal(true),
      bootcampFeeAcknowledged: z.literal(true),
      declarationFullName: z.string().trim().min(2).max(120),
      declarationEmail: z.string().trim().email().max(190),
      declarationWhatsapp: z.string().trim().min(6).max(40),
      declarationSignature: z.string().trim().min(2).max(120),
      declarationDate: z.string().trim().min(8).max(20),
      consentFullName: z.string().trim().min(2).max(120),
      consentEmail: z.string().trim().email().max(190),
      consentWhatsapp: z.string().trim().min(6).max(40),
      consentSignature: z.string().trim().min(2).max(120),
      consentDate: z.string().trim().min(8).max(20),
    }),
    captchaToken: z.string().optional(),
    selectedPlanSlug: z.string().trim().max(80).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    if (data.personalInfo.ownerStatus === 'Other' && !data.personalInfo.ownerRoleOther?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please describe your role in the business.',
        path: ['personalInfo', 'ownerRoleOther'],
      });
    }
    if (data.businessInfo.customers.includes('Other') && !data.businessInfo.customersOther?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please specify the other customer group.',
        path: ['businessInfo', 'customersOther'],
      });
    }
    if (
      data.businessInfo.generatingIncome === 'Yes' &&
      !data.businessInfo.revenuePreferNotToSay &&
      !String(data.businessInfo.annualRevenueAmount || '').trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter last year’s revenue in your selected currency.',
        path: ['businessInfo', 'annualRevenueAmount'],
      });
    }
    if (data.businessInfo.investmentUses.includes('Other') && !data.businessInfo.investmentUseOther?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please specify the other investment use.',
        path: ['businessInfo', 'investmentUseOther'],
      });
    }
    if (data.growingAcrossAfrica.soldOutsideCountry === 'Yes' && !data.growingAcrossAfrica.exportCountries?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please list the countries.',
        path: ['growingAcrossAfrica', 'exportCountries'],
      });
    }
    const otherChecks = [
      [data.businessHealth.strengths, data.businessHealth.strengthsOther, ['businessHealth', 'strengthsOther']],
      [data.businessHealth.helpNeeded, data.businessHealth.helpNeededOther, ['businessHealth', 'helpNeededOther']],
      [
        data.resourcesAndPartnerships.resourcesHave,
        data.resourcesAndPartnerships.resourcesHaveOther,
        ['resourcesAndPartnerships', 'resourcesHaveOther'],
      ],
      [
        data.resourcesAndPartnerships.resourcesNeed,
        data.resourcesAndPartnerships.resourcesNeedOther,
        ['resourcesAndPartnerships', 'resourcesNeedOther'],
      ],
      [
        data.resourcesAndPartnerships.canContribute,
        data.resourcesAndPartnerships.canContributeOther,
        ['resourcesAndPartnerships', 'canContributeOther'],
      ],
      [
        data.resourcesAndPartnerships.partnerTypes,
        data.resourcesAndPartnerships.partnerTypesOther,
        ['resourcesAndPartnerships', 'partnerTypesOther'],
      ],
      [
        data.climateAndCommunity.climateSmartPractices,
        data.climateAndCommunity.climateSmartOther,
        ['climateAndCommunity', 'climateSmartOther'],
      ],
    ];
    otherChecks.forEach(([selected, other, path]) => {
      if (selected.includes('Other') && !String(other || '').trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Please specify Other.',
          path,
        });
      }
    });
  });

router.get('/partners', partnerPublicController.listDirectory);
router.get('/partners/about', partnerPublicController.listAbout);
router.get('/partners/catalog', partnerPublicController.catalog);

router.post('/contact', formRateLimiter, validateBody(aairiContactSchema), submitAairiContact);
router.post('/sponsorship', formRateLimiter, validateBody(sponsorshipSchema), submitSponsorship);
router.post('/investors/interest', formRateLimiter, validateBody(investorInterestSchema), submitInvestorInterest);
router.post('/applications', applicationRateLimiter, validateBody(applicationSchema), submitApplication);
router.get('/applications/:referenceNumber/status', statusRateLimiter, getApplicationStatus);

module.exports = router;
