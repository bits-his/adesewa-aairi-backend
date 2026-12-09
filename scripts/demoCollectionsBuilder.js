const { loadTsMockExports } = require('./loadTsMockExports');

function buildParticipantEligibility(participantId, issuedCertificates) {
  if (participantId === 'participant-3') {
    const checks = issuedCertificates[0].eligibilitySnapshot;
    return {
      checks,
      eligible: true,
      progressLabel: 'All required rules met — certificate issued',
    };
  }

  const checks = [
    {
      ruleId: 'rule-1',
      label: 'Course completion',
      met: false,
      actual: '62%',
      required: '≥ 80%',
    },
    {
      ruleId: 'rule-2',
      label: 'Assessment performance',
      met: true,
      actual: '78',
      required: '≥ 70',
    },
    {
      ruleId: 'rule-3',
      label: 'Business readiness',
      met: false,
      actual: '71',
      required: '≥ 75',
    },
    {
      ruleId: 'rule-4',
      label: 'Final pitch approval',
      met: false,
      actual: 'In review',
      required: 'Approved',
    },
    {
      ruleId: 'rule-5',
      label: 'Mentorship engagement',
      met: true,
      actual: '1 session',
      required: '≥ 1',
    },
  ];

  const requiredMet = checks
    .filter((item) => item.ruleId !== 'rule-5')
    .every((item) => item.met);
  const metCount = checks.filter((item) => item.met).length;

  return {
    checks,
    eligible: requiredMet,
    progressLabel: `${metCount} of ${checks.length} criteria met`,
  };
}

function cloneReadinessTemplate(template) {
  return template.map((item) => ({ ...item }));
}

function buildDemoCollections() {
  const assessment = loadTsMockExports('src/shared/data/mock-assessment.ts', [
    'quizzes',
    'assignments',
    'assignmentSubmissions',
    'quizAttempts',
    'participantPerformance',
  ]);

  const mentorship = loadTsMockExports('src/shared/data/mock-mentorship.ts', [
    'mentorProfiles',
    'mentorshipAllocations',
    'mentorshipSessions',
    'mentorReports',
    'seedMentorshipMessages',
    'mentorGuidancePrompts',
    'participantQuestionPrompts',
  ]);

  const matchmaking = loadTsMockExports('src/shared/data/mock-matchmaking.ts', [
    'partnerProfiles',
    'enterpriseProfiles',
    'readinessItemsForParticipant',
    'matchRequests',
    'matchMeetings',
    'matchOutcomes',
  ]);

  const certification = loadTsMockExports('src/shared/data/mock-certification.ts', [
    'certificationRules',
    'issuedCertificates',
  ]);

  const admin = loadTsMockExports('src/shared/data/mock-admin.ts', [
    'adminStats',
    'adminApplications',
    'adminCohorts',
    'adminSessions',
  ]);

  const participant = loadTsMockExports('src/shared/data/mock-participant.ts', [
    'participantStats',
    'participantCourses',
    'participantAssignments',
    'participantSessions',
    'readinessChecklist',
  ]);

  const courses = loadTsMockExports('src/shared/data/mock-courses.ts', ['mockCourses']);
  const learning = loadTsMockExports('src/shared/data/mock-learning.ts', [
    'onboardingSteps',
    'enrolmentStats',
    'learningHubStats',
  ]);

  const applicationsSeed = loadTsMockExports('src/shared/data/applications/seed.ts', [
    'seedState',
  ]);

  const readinessTemplate = cloneReadinessTemplate(matchmaking.readinessItemsForParticipant);

  const certificationEligibility = {
    'participant-1': buildParticipantEligibility('participant-1', certification.issuedCertificates),
    'participant-2': buildParticipantEligibility('participant-2', certification.issuedCertificates),
    'participant-3': buildParticipantEligibility('participant-3', certification.issuedCertificates),
  };

  return {
    quizzes: assessment.quizzes,
    assignments: assessment.assignments,
    assignmentSubmissions: assessment.assignmentSubmissions,
    quizAttempts: assessment.quizAttempts,
    participantPerformance: assessment.participantPerformance,
    mentorProfiles: mentorship.mentorProfiles,
    mentorshipAllocations: mentorship.mentorshipAllocations,
    mentorshipSessions: mentorship.mentorshipSessions,
    mentorReports: mentorship.mentorReports,
    mentorshipMessages: mentorship.seedMentorshipMessages,
    mentorGuidancePrompts: mentorship.mentorGuidancePrompts,
    participantQuestionPrompts: mentorship.participantQuestionPrompts,
    partnerProfiles: matchmaking.partnerProfiles,
    enterpriseProfiles: matchmaking.enterpriseProfiles,
    readinessTemplate,
    matchRequests: matchmaking.matchRequests,
    matchMeetings: matchmaking.matchMeetings,
    matchOutcomes: matchmaking.matchOutcomes,
    certificationRules: certification.certificationRules,
    issuedCertificates: certification.issuedCertificates,
    certificationEligibility,
    adminStats: admin.adminStats,
    adminApplications: admin.adminApplications,
    adminCohorts: admin.adminCohorts,
    adminSessions: admin.adminSessions,
    participantStats: participant.participantStats,
    participantCourses: participant.participantCourses,
    participantAssignments: participant.participantAssignments,
    participantSessions: participant.participantSessions,
    readinessChecklist: participant.readinessChecklist,
    catalogCourses: courses.mockCourses,
    onboardingSteps: learning.onboardingSteps,
    enrolmentStats: learning.enrolmentStats,
    learningHubStats: learning.learningHubStats,
    'readiness:participant-1': cloneReadinessTemplate(readinessTemplate),
    'readiness:participant-2': cloneReadinessTemplate(readinessTemplate),
    'readiness:participant-3': cloneReadinessTemplate(readinessTemplate).map((item) => {
      if (item.id === 'ready-3') return { ...item, status: 'Completed', detail: 'Projections validated with mentor.' };
      if (item.id === 'ready-5') return { ...item, status: 'Completed', detail: 'LOIs signed from two buyers.' };
      if (item.id === 'ready-6') return { ...item, status: 'In progress', detail: 'Investor one-pager in review.' };
      return item;
    }),
    applicationsState: {
      criteria: applicationsSeed.seedState.criteria,
      deadline: applicationsSeed.seedState.deadline,
      audit: applicationsSeed.seedState.audit,
    },
  };
}

module.exports = { buildDemoCollections, buildParticipantEligibility };