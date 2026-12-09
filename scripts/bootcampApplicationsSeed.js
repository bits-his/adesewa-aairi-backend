const { loadTsMockExports } = require('./loadTsMockExports');

/** Bootcamp application rows for lms_bootcamp_applications (mirrors applications/seed.ts). */
function buildBootcampApplicationRows() {
  const { seedApplications } = loadTsMockExports('src/shared/data/applications/seed.ts', [
    'seedApplications',
  ]);

  return seedApplications.map((app) => ({
    id: app.id,
    userId: app.applicantUserId ?? null,
    email: app.personal.email.trim().toLowerCase(),
    status: app.status,
    payload: app,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  }));
}

module.exports = { buildBootcampApplicationRows };