const https = require('https');

const BASE = 'adesewa-aairi-backend.onrender.com';
const EMAIL = 'ssirdeeq@gmail.com';
const NAME = 'Sadiq Idris Baba';

function request(method, path, body, cookie) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = https.request(
      {
        hostname: BASE,
        port: 443,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
      },
      (res) => {
        let buf = '';
        const set = res.headers['set-cookie'] || [];
        res.on('data', (c) => {
          buf += c;
        });
        res.on('end', () => {
          let parsed = buf;
          try {
            parsed = JSON.parse(buf);
          } catch {
            /* keep */
          }
          resolve({
            status: res.statusCode,
            cookie: set.map((s) => s.split(';')[0]).join('; '),
            body: parsed,
          });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function applicationBody() {
  const para = 'This is a live production SMTP test submission for the AAIRI programme email workflow.';
  return {
    personalInfo: {
      fullName: NAME,
      title: 'Founder',
      gender: 'Male',
      age: '35',
      country: 'Nigeria',
      region: 'Abuja',
      email: EMAIL,
      phone: '+2348034923516',
      highestEducation: 'Masters',
      preferredLanguage: 'English',
      ownerStatus: 'Yes, sole owner',
      ownerRoleOther: '',
      inclusiveOwnershipLeadership: 'Yes',
    },
    entrepreneurialStory: {
      aboutYourself: para,
      whyStarted: para,
      problemSolving: para,
      motivationWhenDifficult: para,
      challengeOvercome: para,
      biggestLesson: para,
    },
    businessInfo: {
      enterpriseName: 'Live SMTP Email Test Enterprise',
      location: 'Abuja, Nigeria',
      yearStarted: '2018',
      registrationStatus: 'Registered',
      productsOrServices: 'Agribusiness software testing',
      customers: ['Smallholder farmers'],
      customersOther: '',
      customerCountEstimate: '100',
      generatingIncome: 'Yes',
      annualRevenueBand: 'Under $10,000',
      seekingInvestment: 'Not currently seeking investment',
      investmentUses: ['Working capital'],
      investmentUseOther: '',
    },
    businessHealth: {
      strengths: ['Strong local networks'],
      strengthsOther: '',
      helpNeeded: ['Investment readiness'],
      helpNeededOther: '',
    },
    vision: {
      fiveYearGoal: para,
      biggestObstacle: para,
      oneChallengeThisYear: 'Confirm live SMTP delivery for enquiry and application notices.',
    },
    resourcesAndPartnerships: {
      resourcesHave: ['Land'],
      resourcesHaveOther: '',
      resourcesNeed: ['Finance'],
      resourcesNeedOther: '',
      canContribute: ['Knowledge sharing'],
      canContributeOther: '',
      interestedInCollaborating: 'Yes',
      partnerTypes: ['Development partners'],
      partnerTypesOther: '',
    },
    climateAndCommunity: {
      improveLives: para,
      protectEnvironment: para,
      climateSmartPractices: ['Soil conservation'],
      climateSmartOther: '',
    },
    growingAcrossAfrica: {
      soldOutsideCountry: 'No',
      exportCountries: '',
      wantToSellInOtherAfricanCountries: 'Yes',
    },
    readinessSelfAssessment: {
      exportReadiness: '3',
      investmentReadiness: '3',
      existingMaterials: ['Business plan'],
    },
    commitment: {
      whyJoinBootcamp: para,
      hopeToAchieve: para,
      attendAllSessions: 'Yes',
      workWithAfricanEntrepreneurs: 'Yes',
      mentoringAndInvestorEngagement: 'Yes',
    },
    supportingDocumentsInfo: {
      requiredChecklist: ['I will upload supporting documents if requested'],
      optionalChecklist: [],
      websiteOrVideoLink: '',
    },
    consent: {
      accurateInformationDeclared: true,
      privacyPolicyAccepted: true,
      bootcampFeeAcknowledged: true,
      declarationFullName: NAME,
      declarationEmail: EMAIL,
      declarationWhatsapp: '+2348034923516',
      declarationSignature: NAME,
      declarationDate: '2026-12-17',
      consentFullName: NAME,
      consentEmail: EMAIL,
      consentWhatsapp: '+2348034923516',
      consentSignature: NAME,
      consentDate: '2026-12-17',
    },
  };
}

(async () => {
  const health = await request('GET', '/api/v1/health');
  console.log('health', health.status, JSON.stringify(health.body?.data?.mail || health.body));

  const enquiry = await request('POST', '/api/v1/contact', {
    fullName: NAME,
    organisation: 'Live SMTP email flow test',
    email: EMAIL,
    category: 'General enquiry',
    message:
      'Please reply to this live enquiry from AAIRI Admin so we can confirm production SMTP to ssirdeeq@gmail.com.',
  });
  console.log('enquiry', enquiry.status, JSON.stringify(enquiry.body?.data || enquiry.body?.error || enquiry.body));

  const application = await request('POST', '/api/v1/applications', applicationBody());
  console.log(
    'application',
    application.status,
    JSON.stringify(application.body?.data || application.body?.error || application.body)
  );

  const login = await request('POST', '/api/v1/admin/auth/login', {
    email: 'admin@aairi.local',
    password: 'AairiAdmin2026!',
  });
  console.log('login', login.status, login.body?.data?.user?.email || login.body?.error || 'no user');
  if (login.status !== 200) process.exit(1);

  const code = enquiry.body?.data?.enquiryId;
  const list = await request(
    'GET',
    `/api/v1/admin/enquiries?search=${encodeURIComponent(code || EMAIL)}`,
    null,
    login.cookie
  );
  const item = list.body?.data?.items?.[0];
  console.log(
    'enquiry_row',
    item
      ? { id: item.id, code: item.enquiry_code, email: item.email, notify: item.notification }
      : JSON.stringify(list.body?.error || list.body)
  );
  if (!item) process.exit(1);

  const reply = await request(
    'POST',
    `/api/v1/admin/enquiries/${item.id}/reply`,
    {
      subject: `Response to Your Enquiry (${item.enquiry_code})`,
      body: `Hello ${NAME},\n\nThis is a live test reply from AAIRI Admin confirming production SMTP. Your enquiry ${item.enquiry_code} was received.\n\nKind regards,\nAAIRI Secretariat`,
    },
    login.cookie
  );
  console.log('reply', reply.status, JSON.stringify(reply.body?.data || reply.body?.error || reply.body));

  const apps = await request(
    'GET',
    `/api/v1/admin/applications?search=${encodeURIComponent(application.body?.data?.referenceNumber || EMAIL)}`,
    null,
    login.cookie
  );
  const appItem = apps.body?.data?.items?.[0];
  console.log(
    'application_row',
    appItem
      ? {
          ref: appItem.referenceNumber || appItem.reference_number,
          email: appItem.applicantEmail || appItem.applicant_email,
          notify: appItem.notification,
        }
      : JSON.stringify(apps.body?.error || { keys: Object.keys(apps.body?.data || {}) })
  );
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
