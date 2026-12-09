const { execute } = require('../setup/db');
const { mapEnrolment } = require('../utils/lmsMappers');

async function listAll() {
  const [rows] = await execute('SELECT * FROM lms_enrolments ORDER BY name ASC');
  return rows.map(mapEnrolment);
}

async function findById(id) {
  const [rows] = await execute('SELECT * FROM lms_enrolments WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? mapEnrolment(rows[0]) : null;
}

async function findByUserId(userId) {
  const [rows] = await execute('SELECT * FROM lms_enrolments WHERE user_id = ? LIMIT 1', [userId]);
  return rows[0] ? mapEnrolment(rows[0]) : null;
}

async function create(row) {
  await execute(
    `INSERT INTO lms_enrolments (
      id, name, business, country, sector, email, application_id, score,
      account_status, cohort_id, onboarding, phone, notes, avatar_url, user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.name,
      row.business,
      row.country,
      row.sector,
      row.email.trim().toLowerCase(),
      row.applicationId,
      row.score ?? 0,
      row.accountStatus || 'Pending activation',
      row.cohortId || null,
      row.onboarding || 'Not started',
      row.phone || null,
      row.notes || null,
      row.avatarUrl || null,
      row.userId || null,
    ]
  );
  return findById(row.id);
}

async function allocate(candidateIds, cohortId) {
  if (candidateIds.length === 0) return listAll();
  const placeholders = candidateIds.map(() => '?').join(',');
  await execute(
    `UPDATE lms_enrolments SET cohort_id = ? WHERE id IN (${placeholders})`,
    [cohortId, ...candidateIds]
  );
  return listAll();
}

async function unallocate(candidateIds) {
  if (candidateIds.length === 0) return listAll();
  const placeholders = candidateIds.map(() => '?').join(',');
  await execute(`UPDATE lms_enrolments SET cohort_id = NULL WHERE id IN (${placeholders})`, candidateIds);
  return listAll();
}

async function invite(candidateIds) {
  if (candidateIds.length === 0) return listAll();
  const placeholders = candidateIds.map(() => '?').join(',');
  await execute(
    `UPDATE lms_enrolments SET account_status = 'Invited' WHERE id IN (${placeholders}) AND cohort_id IS NOT NULL`,
    candidateIds
  );
  return listAll();
}

async function activate(candidateIds) {
  if (candidateIds.length === 0) return listAll();
  const placeholders = candidateIds.map(() => '?').join(',');
  await execute(
    `UPDATE lms_enrolments
     SET account_status = 'Activated',
         onboarding = CASE WHEN onboarding = 'Complete' THEN onboarding ELSE 'In progress' END
     WHERE id IN (${placeholders}) AND cohort_id IS NOT NULL`,
    candidateIds
  );
  return listAll();
}

async function updateOnboarding(id, status) {
  await execute('UPDATE lms_enrolments SET onboarding = ? WHERE id = ?', [status, id]);
  return findById(id);
}

async function upsertSeed(e) {
  await execute(
    `INSERT INTO lms_enrolments (
      id, name, business, country, sector, email, application_id, score,
      account_status, cohort_id, onboarding, phone, notes, avatar_url, user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      name = VALUES(name), business = VALUES(business), country = VALUES(country),
      sector = VALUES(sector), email = VALUES(email), application_id = VALUES(application_id),
      score = VALUES(score), account_status = VALUES(account_status), cohort_id = VALUES(cohort_id),
      onboarding = VALUES(onboarding), phone = VALUES(phone), notes = VALUES(notes),
      avatar_url = VALUES(avatar_url), user_id = VALUES(user_id)`,
    [
      e.id,
      e.name,
      e.business,
      e.country,
      e.sector,
      e.email.trim().toLowerCase(),
      e.applicationId,
      e.score,
      e.accountStatus,
      e.cohortId || null,
      e.onboarding,
      e.phone || null,
      e.notes || null,
      e.avatarUrl || null,
      e.userId || null,
    ]
  );
}

module.exports = {
  listAll,
  findById,
  findByUserId,
  create,
  allocate,
  unallocate,
  invite,
  activate,
  updateOnboarding,
  upsertSeed,
};