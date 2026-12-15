const argon2 = require('argon2');
const lmsUserRepository = require('../repositories/lmsUserRepository');
const lmsCohortRepository = require('../repositories/lmsCohortRepository');
const lmsEnrolmentRepository = require('../repositories/lmsEnrolmentRepository');
const lmsTimetableRepository = require('../repositories/lmsTimetableRepository');
const lmsCourseRepository = require('../repositories/lmsCourseRepository');

function lesson(cid, mid, lid, title, type, duration, description, sortOrder, extra = {}) {
  return {
    id: `${cid}-${lid}`,
    module_id: `${cid}-${mid}`,
    title,
    type,
    duration,
    description,
    content:
      type === 'video'
        ? 'Watch this session recording and note three takeaways for your business.'
        : type === 'document'
          ? 'Download and review the reading pack. Highlight sections relevant to your market.'
          : type === 'quiz'
            ? 'Complete the short knowledge check to unlock the next module.'
            : type === 'assignment'
              ? 'Read the brief, prepare your evidence, and submit before the due date.'
              : 'Use these templates and checklists as you prepare your submission.',
    resourceUrl: '#',
    sortOrder,
    ...extra,
  };
}

function buildCourses() {
  const mkMod = (cid, mid, title, summary, sortOrder, lessons) => ({
    id: `${cid}-${mid}`,
    title,
    summary,
    sortOrder,
    lessons: lessons.map((l, i) => ({ ...l, sortOrder: l.sortOrder ?? i })),
  });

  return [
    {
      id: 'crs-1',
      title: 'Business Strategy and Investment Readiness',
      shortTitle: 'Business Strategy',
      description:
        'Define your growth thesis, competitive position, and investment narrative for institutional partners.',
      coverImage:
        'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=1200&h=800&fit=crop',
      facilitator: 'Dr. Ngozi Adeyemi',
      facilitatorTitle: 'Lead Facilitator · Strategy',
      duration: '4 weeks',
      published: true,
      cohortIds: ['cohort-1', 'cohort-2'],
      modules: [
        mkMod('crs-1', 'm1', 'Foundations of strategy', 'Clarify vision, value proposition, and market position.', 0, [
          lesson('crs-1', 'm1', 'l1', 'Welcome & programme orientation', 'video', '12 min', 'How the Bootcamp learning journey is structured.', 0),
          lesson('crs-1', 'm1', 'l2', 'Business model canvas walkthrough', 'document', '25 min', 'Map your current model and identify gaps.', 1),
          lesson('crs-1', 'm1', 'l3', 'Strategy knowledge check', 'quiz', '10 min', 'Confirm understanding of core strategy concepts.', 2),
        ]),
        mkMod('crs-1', 'm2', 'Investment readiness narrative', 'Build a clear story for investors and strategic partners.', 1, [
          lesson('crs-1', 'm2', 'l4', 'What investors look for', 'video', '18 min', 'Signals of readiness across West African SMEs.', 0),
          lesson('crs-1', 'm2', 'l5', 'Narrative template pack', 'resource', '20 min', 'Downloadable templates for your investment story.', 1),
          lesson('crs-1', 'm2', 'l6', 'Draft your growth thesis', 'document', '40 min', 'Write and refine a one-page growth thesis.', 2),
        ]),
        mkMod('crs-1', 'm3', 'Capstone review', 'Peer feedback and facilitator sign-off.', 2, [
          lesson('crs-1', 'm3', 'l7', 'Peer review clinic recording', 'video', '32 min', 'Watch selected peer reviews and facilitator notes.', 0),
          lesson('crs-1', 'm3', 'l8', 'Module completion checklist', 'resource', '8 min', 'Confirm all artefacts are uploaded.', 1),
        ]),
      ],
    },
    {
      id: 'crs-2',
      title: 'Export Readiness and International Trade',
      shortTitle: 'Export Readiness',
      description:
        'Assess export capacity, documentation, logistics, and market-entry pathways.',
      coverImage:
        'https://images.unsplash.com/photo-1578574577315-3aaad07f1ee7?w=1200&h=800&fit=crop',
      facilitator: 'Aisha Mohammed',
      facilitatorTitle: 'Trade & Export Specialist',
      duration: '3 weeks',
      published: true,
      cohortIds: ['cohort-1'],
      modules: [
        mkMod('crs-2', 'm1', 'Export diagnostics', 'Score your current export readiness.', 0, [
          lesson('crs-2', 'm1', 'l1', 'Export readiness overview', 'video', '15 min', 'Framework for diagnosing export capacity.', 0),
          lesson('crs-2', 'm1', 'l2', 'Diagnostics workbook', 'document', '30 min', 'Complete the readiness scorecard for your business.', 1),
          lesson('crs-2', 'm1', 'l3', 'Diagnostics quiz', 'quiz', '8 min', 'Short check on export diagnostics concepts.', 2),
        ]),
        mkMod('crs-2', 'm2', 'Documentation & compliance', 'Certificates, standards, and trade paperwork.', 1, [
          lesson('crs-2', 'm2', 'l4', 'Trade documentation essentials', 'video', '22 min', 'Core documents required for regional and US-bound trade.', 0),
          lesson('crs-2', 'm2', 'l5', 'Document checklist pack', 'resource', '15 min', 'Printable checklist for your compliance folder.', 1),
          lesson('crs-2', 'm2', 'l6', 'Case study: Coastal Spices', 'document', '20 min', 'How a spice exporter prepared for first shipment.', 2),
        ]),
        mkMod('crs-2', 'm3', 'Market entry planning', 'Choose and plan your first export corridor.', 2, [
          lesson('crs-2', 'm3', 'l7', 'Corridor selection workshop', 'video', '28 min', 'Facilitator-led selection of priority markets.', 0),
          lesson(
            'crs-2',
            'm3',
            'l8',
            'Export readiness checklist',
            'assignment',
            '45 min',
            'Submit your completed export readiness checklist for facilitator review.',
            1,
            {
              assignment: {
                dueAt: '2027-02-10',
                maxScore: 100,
                brief:
                  'Complete the export readiness checklist for your primary product line, including compliance, packaging, and logistics notes.',
                allowFileUpload: true,
                instructions:
                  'Answer every question. Upload your completed checklist as supporting evidence.',
                questions: [
                  {
                    id: 'aq-2-1',
                    prompt: 'Which product line are you assessing for export readiness?',
                    type: 'short_text',
                    required: true,
                  },
                  {
                    id: 'aq-2-2',
                    prompt:
                      'List your top three readiness gaps (compliance, packaging, or logistics).',
                    type: 'long_text',
                    required: true,
                  },
                  {
                    id: 'aq-2-3',
                    prompt: 'What is your next concrete action in the next 30 days?',
                    type: 'short_text',
                    required: true,
                  },
                  {
                    id: 'aq-2-4',
                    prompt: 'Upload your completed export readiness checklist.',
                    type: 'file',
                    required: true,
                  },
                ],
              },
            }
          ),
        ]),
      ],
    },
    {
      id: 'crs-3',
      title: 'AGOA and AfCFTA Opportunities',
      shortTitle: 'AGOA & AfCFTA',
      description:
        'Unlock preferential trade frameworks and position your products for regional and US markets.',
      coverImage:
        'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=1200&h=800&fit=crop',
      facilitator: 'Aisha Mohammed',
      facilitatorTitle: 'Trade & Export Specialist',
      duration: '2 weeks',
      published: true,
      cohortIds: ['cohort-1', 'cohort-2'],
      modules: [
        mkMod('crs-3', 'm1', 'Understanding the frameworks', 'Rules, eligibility, and opportunity mapping.', 0, [
          lesson('crs-3', 'm1', 'l1', 'AGOA explained', 'video', '16 min', 'Eligibility, product coverage, and practical steps.', 0),
          lesson('crs-3', 'm1', 'l2', 'AfCFTA opportunity brief', 'document', '20 min', 'How AfCFTA changes regional market access.', 1),
          lesson('crs-3', 'm1', 'l3', 'Framework quiz', 'quiz', '10 min', 'Test your understanding of both frameworks.', 2),
        ]),
        mkMod('crs-3', 'm2', 'Applying the opportunity', 'Map products to preferential pathways.', 1, [
          lesson('crs-3', 'm2', 'l4', 'Product–market mapping session', 'video', '24 min', 'Live mapping of participant products to corridors.', 0),
          lesson('crs-3', 'm2', 'l5', 'Opportunity worksheet', 'resource', '18 min', 'Template to capture your top three trade opportunities.', 1),
          lesson(
            'crs-3',
            'm2',
            'l6',
            'Market access brief — North America',
            'assignment',
            '90 min',
            'Prepare and submit a market access brief for facilitator marking.',
            2,
            {
              assignment: {
                dueAt: '2027-02-14',
                maxScore: 100,
                brief:
                  'Prepare a 2–3 page market access brief covering demand signals, channels, and regulatory considerations for North America.',
                allowFileUpload: true,
                instructions: 'Answer each prompt, then attach your full brief PDF/DOCX.',
                questions: [
                  {
                    id: 'aq-3-1',
                    prompt: 'Which North American segment are you targeting first, and why?',
                    type: 'long_text',
                    required: true,
                  },
                  {
                    id: 'aq-3-2',
                    prompt: 'Name two demand signals that support this corridor.',
                    type: 'long_text',
                    required: true,
                  },
                  {
                    id: 'aq-3-3',
                    prompt:
                      'What regulatory or standards risk is most important for your product?',
                    type: 'short_text',
                    required: true,
                  },
                  {
                    id: 'aq-3-4',
                    prompt: 'Upload your market access brief (PDF or Word).',
                    type: 'file',
                    required: true,
                  },
                ],
              },
            }
          ),
        ]),
      ],
    },
    {
      id: 'crs-4',
      title: 'Investor Pitch Development',
      shortTitle: 'Investor Pitch',
      description:
        'Craft, refine, and rehearse a compelling investor pitch backed by evidence.',
      coverImage:
        'https://images.unsplash.com/photo-1556761175-b413da4baf72?w=1200&h=800&fit=crop',
      facilitator: 'Tunde Bakare',
      facilitatorTitle: 'Investment Readiness Coach',
      duration: '3 weeks',
      published: true,
      cohortIds: ['cohort-1'],
      modules: [
        mkMod('crs-4', 'm1', 'Pitch architecture', 'Structure a clear, evidence-led deck.', 0, [
          lesson('crs-4', 'm1', 'l1', 'Anatomy of a strong pitch', 'video', '19 min', 'What separates fundable pitches from noise.', 0),
          lesson('crs-4', 'm1', 'l2', 'Deck outline template', 'resource', '12 min', 'Slide-by-slide outline for your first draft.', 1),
        ]),
        mkMod('crs-4', 'm2', 'Rehearsal & feedback', 'Practice delivery with facilitator coaching.', 1, [
          lesson('crs-4', 'm2', 'l3', 'Pitch clinic recording', 'video', '35 min', 'Watch clinic feedback from Cohort 1 peers.', 0),
          lesson('crs-4', 'm2', 'l4', 'Self-assessment rubric', 'document', '15 min', 'Score your draft against the investment rubric.', 1),
          lesson(
            'crs-4',
            'm2',
            'l5',
            'Draft investor pitch deck',
            'assignment',
            '120 min',
            'Submit your investor pitch deck for facilitator scoring and feedback.',
            2,
            {
              assignment: {
                dueAt: '2027-02-21',
                maxScore: 100,
                brief:
                  'Submit a 10–12 slide investor pitch deck covering problem, solution, market, traction, and ask.',
                allowFileUpload: true,
                instructions: 'Answer the reflection questions and upload your deck.',
                questions: [
                  {
                    id: 'aq-4-1',
                    prompt: 'In one sentence, what problem does your venture solve?',
                    type: 'short_text',
                    required: true,
                  },
                  {
                    id: 'aq-4-2',
                    prompt: 'What traction evidence will you lead with in the deck?',
                    type: 'long_text',
                    required: true,
                  },
                  {
                    id: 'aq-4-3',
                    prompt: 'What open questions do you want facilitator feedback on?',
                    type: 'long_text',
                    required: false,
                  },
                  {
                    id: 'aq-4-4',
                    prompt: 'Upload your 10–12 slide investor pitch deck.',
                    type: 'file',
                    required: true,
                  },
                ],
              },
            }
          ),
        ]),
      ],
    },
    {
      id: 'crs-5',
      title: 'Financial Management and Investment Preparation',
      shortTitle: 'Financial Management',
      description:
        'Build credible financials, projections, and diligence packs for investors.',
      coverImage:
        'https://images.unsplash.com/photo-1554224155-6726b3ff858f?w=1200&h=800&fit=crop',
      facilitator: 'Tunde Bakare',
      facilitatorTitle: 'Investment Readiness Coach',
      duration: '3 weeks',
      published: false,
      cohortIds: ['cohort-1', 'cohort-2'],
      modules: [
        mkMod('crs-5', 'm1', 'Financial foundations', 'Statements, unit economics, and cash discipline.', 0, [
          lesson('crs-5', 'm1', 'l1', 'Reading your financials', 'video', '21 min', 'P&L, balance sheet, and cash flow for SMEs.', 0),
          lesson('crs-5', 'm1', 'l2', 'Unit economics worksheet', 'resource', '25 min', 'Calculate contribution margin and runway.', 1),
        ]),
        mkMod('crs-5', 'm2', 'Investment pack', 'Assemble diligence-ready projections.', 1, [
          lesson('crs-5', 'm2', 'l3', 'Building three-year projections', 'video', '27 min', 'Assumptions, scenarios, and investor expectations.', 0),
          lesson('crs-5', 'm2', 'l4', 'Diligence checklist', 'document', '12 min', 'Documents investors typically request.', 1),
        ]),
      ],
    },
  ];
}

const facilitatorDirectory = [
  { id: 'fac-1', name: 'Dr. Ngozi Adeyemi', role: 'Lead Facilitator · Strategy', email: 'ngozi@aaiiri.org' },
  { id: 'fac-2', name: 'Aisha Mohammed', role: 'Trade & Export Specialist', email: 'aisha@aaiiri.org' },
  { id: 'fac-3', name: 'Tunde Bakare', role: 'Investment Readiness Coach', email: 'tunde@aaiiri.org' },
  { id: 'fac-4', name: 'Ibrahim Sesay', role: 'Facilitator · Financial Management', email: 'ibrahim@aaiiri.org' },
  { id: 'fac-5', name: 'Ada Okonkwo', role: 'Programme Manager', email: 'admin@aaiiri.org' },
  { id: 'fac-6', name: 'Kofi Asante', role: 'Facilitator · Market Access', email: 'kofi@aaiiri.org' },
  { id: 'fac-7', name: 'Mariam Diallo', role: 'Facilitator · Pitch Development', email: 'mariam@aaiiri.org' },
];

const cohorts = [
  {
    id: 'cohort-1',
    name: '2027 Cohort 1',
    status: 'Active',
    capacity: 45,
    startDate: '9 Feb 2027',
    endDate: '27 Mar 2027',
    programme: '2027 Bootcamp',
    progress: 64,
    timetablePublished: true,
    facilitatorIds: ['fac-1', 'fac-2', 'fac-3'],
  },
  {
    id: 'cohort-2',
    name: '2027 Cohort 2',
    status: 'Onboarding',
    capacity: 40,
    startDate: '2 Mar 2027',
    endDate: '17 Apr 2027',
    programme: '2027 Bootcamp',
    progress: 12,
    timetablePublished: false,
    facilitatorIds: ['fac-2', 'fac-4'],
  },
  {
    id: 'cohort-3',
    name: '2027 Cohort 3',
    status: 'Planning',
    capacity: 40,
    startDate: '5 Apr 2027',
    endDate: '21 May 2027',
    programme: '2027 Bootcamp',
    progress: 0,
    timetablePublished: false,
    facilitatorIds: [],
  },
  {
    id: 'cohort-4',
    name: '2026 Autumn Intake',
    status: 'Alumni',
    capacity: 36,
    startDate: '8 Sep 2026',
    endDate: '24 Oct 2026',
    programme: '2026 Bootcamp',
    progress: 100,
    timetablePublished: false,
    facilitatorIds: ['fac-1'],
  },
  {
    id: 'cohort-5',
    name: 'Export Accelerator — Pilot',
    status: 'Active',
    capacity: 25,
    startDate: '12 Jan 2027',
    endDate: '6 Mar 2027',
    programme: 'Export Accelerator',
    progress: 41,
    timetablePublished: true,
    facilitatorIds: ['fac-2', 'fac-6'],
  },
  {
    id: 'cohort-alumni',
    name: 'Alumni Network',
    status: 'Alumni',
    capacity: 200,
    startDate: '2025',
    endDate: 'Ongoing',
    programme: 'AAIIRI Alumni',
    progress: 100,
    timetablePublished: false,
    facilitatorIds: ['fac-5'],
  },
];

const enrolments = [
  { id: 'enr-1', name: 'Amara Diallo', business: 'Sahel Textiles', country: 'Ghana', sector: 'Manufacturing', email: 'amara@saheltextiles.gh', applicationId: 'APP-2033', score: 86, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started', phone: '+233 24 555 0192', notes: 'Approved after document resubmission.', avatarUrl: 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-2', name: 'Yusuf Bello', business: 'Savanna Foods Ltd', country: 'Nigeria', sector: 'Agro-processing', email: 'yusuf@savannafoods.ng', applicationId: 'APP-2041', score: 82, accountStatus: 'Invited', cohortId: 'cohort-2', onboarding: 'Not started', phone: '+234 803 441 2201', notes: 'Invite sent 20 Nov — awaiting activation.', avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-3', name: 'Fatima Sow', business: 'Coastal Spices Co', country: 'Senegal', sector: 'Agriculture', email: 'fatima@coastalspices.sn', applicationId: 'APP-2029', score: 88, accountStatus: 'Activated', cohortId: 'cohort-1', onboarding: 'Complete', phone: '+221 77 512 8830', avatarUrl: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-4', name: 'Chidi Nwosu', business: 'GreenHarvest Agro', country: 'Nigeria', sector: 'Agriculture', email: 'participant@aaiiri.org', applicationId: 'APP-2012', score: 91, accountStatus: 'Activated', cohortId: 'cohort-1', onboarding: 'Complete', phone: '+234 809 112 7784', userId: 'participant-1', avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-5', name: 'Amina Kone', business: 'Lagos Trade Hub', country: 'Nigeria', sector: 'Export services', email: 'amina@lagostradehub.ng', applicationId: 'APP-2038', score: 91, accountStatus: 'Activated', cohortId: 'cohort-1', onboarding: 'In progress', phone: '+234 701 445 9902', notes: 'Profile incomplete — markets not set.', avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-6', name: 'Kwame Mensah', business: 'Accra Craft Exports', country: 'Ghana', sector: 'Manufacturing', email: 'kwame@accraexports.gh', applicationId: 'APP-2055', score: 79, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started', phone: '+233 20 889 4411', avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-7', name: 'Zainab Musa', business: 'Northern Grain Co-op', country: 'Nigeria', sector: 'Agriculture', email: 'zainab@northerngrain.ng', applicationId: 'APP-2061', score: 84, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started', phone: '+234 806 221 1180', avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-8', name: 'Olivier Nkurunziza', business: 'Kigali Fresh Logistics', country: 'Rwanda', sector: 'Export services', email: 'olivier@kigalifresh.rw', applicationId: 'APP-2068', score: 87, accountStatus: 'Invited', cohortId: 'cohort-2', onboarding: 'Not started', phone: '+250 788 334 221', avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=160&h=160&fit=crop&crop=face' },
  { id: 'enr-9', name: 'Blessing Okeke', business: 'Pearl Cassava Mills', country: 'Nigeria', sector: 'Agro-processing', email: 'blessing@pearlcassava.ng', applicationId: 'APP-2072', score: 83, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started' },
  { id: 'enr-10', name: 'Ibrahim Touré', business: 'Sahel Solar Kits', country: 'Mali', sector: 'Manufacturing', email: 'ibrahim@sahelsolar.ml', applicationId: 'APP-2075', score: 80, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started' },
  { id: 'enr-11', name: 'Grace Wanjiku', business: 'Nairobi Herb Co', country: 'Kenya', sector: 'Agriculture', email: 'grace@nairobiherb.ke', applicationId: 'APP-2079', score: 89, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started' },
  { id: 'enr-12', name: 'Daniel Boateng', business: 'Gold Coast Packaging', country: 'Ghana', sector: 'Manufacturing', email: 'daniel@gcpkg.gh', applicationId: 'APP-2081', score: 85, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started' },
  { id: 'enr-13', name: 'Halima Abdi', business: 'Horn Trade Services', country: 'Ethiopia', sector: 'Export services', email: 'halima@horntrade.et', applicationId: 'APP-2084', score: 81, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started' },
  { id: 'enr-14', name: 'Samuel Adeyemi', business: 'Lagos Cold Chain', country: 'Nigeria', sector: 'Export services', email: 'samuel@lagoscold.ng', applicationId: 'APP-2088', score: 78, accountStatus: 'Pending activation', cohortId: null, onboarding: 'Not started' },
];

const timetable = [
  { id: 'tt-1', cohortId: 'cohort-1', day: 'Monday', time: '09:00 – 10:30 WAT', title: 'Business Strategy kickoff', type: 'Live session', courseId: 'crs-1', lessonId: 'crs-1-l1', facilitator: 'Dr. Ngozi Adeyemi', location: 'Zoom' },
  { id: 'tt-2', cohortId: 'cohort-1', day: 'Monday', time: '11:00 – 12:30 WAT', title: 'Module 1 self-paced lessons', type: 'Self-paced', courseId: 'crs-1', lessonId: 'crs-1-l2', facilitator: 'Self-directed', location: 'Learning hub' },
  { id: 'tt-3', cohortId: 'cohort-1', day: 'Wednesday', time: '09:30 – 11:00 WAT', title: 'Financial Management Clinic', type: 'Clinic', courseId: 'crs-5', facilitator: 'Tunde Bakare', location: 'Microsoft Teams' },
  { id: 'tt-4', cohortId: 'cohort-1', day: 'Thursday', time: '10:00 – 12:00 WAT', title: 'Export Readiness Workshop', type: 'Live session', courseId: 'crs-2', lessonId: 'crs-2-l1', facilitator: 'Aisha Mohammed', location: 'Zoom' },
  { id: 'tt-5', cohortId: 'cohort-1', day: 'Friday', time: '16:00 – 17:00 WAT', title: 'Facilitator office hours', type: 'Office hours', courseId: 'crs-1', facilitator: 'Dr. Ngozi Adeyemi', location: 'Google Meet' },
  { id: 'tt-6', cohortId: 'cohort-1', day: 'Tuesday', time: '14:00 – 16:00 WAT', title: 'AGOA & AfCFTA Briefing', type: 'Live session', courseId: 'crs-3', lessonId: 'crs-3-l1', facilitator: 'Aisha Mohammed', location: 'Zoom' },
  { id: 'tt-7', cohortId: 'cohort-2', day: 'Monday', time: '09:00 – 10:30 WAT', title: 'Cohort 2 orientation', type: 'Live session', courseId: 'crs-1', lessonId: 'crs-1-l1', facilitator: 'Aisha Mohammed', location: 'Zoom' },
  { id: 'tt-8', cohortId: 'cohort-2', day: 'Wednesday', time: '11:00 – 12:30 WAT', title: 'Export diagnostics workshop', type: 'Live session', courseId: 'crs-2', lessonId: 'crs-2-l1', facilitator: 'Aisha Mohammed', location: 'Microsoft Teams' },
];

async function seedLms() {
  const passwordHash = await argon2.hash('password');

  await lmsUserRepository.upsertSeed({
    id: 'admin-1',
    email: 'admin@aaiiri.org',
    passwordHash,
    fullName: 'Ada Okonkwo',
    role: 'admin',
    title: 'Programme Manager',
    organization: 'AAIIRI',
    avatarUrl:
      'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=160&h=160&fit=crop&crop=face',
  });
  await lmsUserRepository.upsertSeed({
    id: 'participant-1',
    email: 'participant@aaiiri.org',
    passwordHash,
    fullName: 'Chidi Nwosu',
    role: 'participant',
    title: 'Founder',
    organization: 'GreenHarvest Agro',
    avatarUrl:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&h=160&fit=crop&crop=face',
  });
  await lmsUserRepository.upsertSeed({
    id: 'mentor-1',
    email: 'mentor@aaiiri.org',
    passwordHash,
    fullName: 'Amina Diallo',
    role: 'mentor',
    title: 'Investment Advisor',
    organization: 'WestBridge Advisory',
    avatarUrl:
      'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=160&h=160&fit=crop&crop=face',
  });

  for (const f of facilitatorDirectory) {
    await lmsCohortRepository.upsertSeedFacilitator(f);
  }

  for (const c of cohorts) {
    await lmsCohortRepository.upsertSeedCohort({ ...c, description: '' });
    for (const fid of c.facilitatorIds) {
      await lmsCohortRepository.linkCohortFacilitator(c.id, fid);
    }
  }

  for (const e of enrolments) {
    await lmsEnrolmentRepository.upsertSeed(e);
  }

  for (const slot of timetable) {
    await lmsTimetableRepository.upsertSeed(slot);
  }

  const courses = buildCourses();
  for (const course of courses) {
    const normalized = {
      ...course,
      modules: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        summary: m.summary,
        sortOrder: m.sortOrder,
        lessons: m.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          type: l.type,
          duration: l.duration,
          description: l.description,
          content: l.content,
          resourceUrl: l.resourceUrl,
          sortOrder: l.sortOrder,
        })),
      })),
    };
    await lmsCourseRepository.upsertSeedCourse(normalized);
  }

  const crs1Lessons = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'];
  for (const lid of crs1Lessons) {
    await lmsCourseRepository.upsertProgress('participant-1', 'crs-1', `crs-1-${lid}`);
  }
  const crs2Done = ['l1', 'l2', 'l3', 'l4', 'l5'];
  for (const lid of crs2Done) {
    await lmsCourseRepository.upsertProgress('participant-1', 'crs-2', `crs-2-${lid}`);
  }

  console.log('LMS seed data applied.');
}

module.exports = { seedLms };

if (require.main === module) {
  seedLms()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}