const { execute } = require('../setup/db');
const { mapCohort, mapFacilitator } = require('../utils/lmsMappers');

async function listFacilitators() {
  const [rows] = await execute(
    'SELECT id, name, role_title, email, avatar_url FROM lms_facilitators ORDER BY name ASC'
  );
  return rows.map(mapFacilitator);
}

async function listCohortsWithFacilitators() {
  const [cohortRows] = await execute('SELECT * FROM lms_cohorts ORDER BY name ASC');
  const [linkRows] = await execute(
    `SELECT cf.cohort_id, f.id, f.name, f.role_title, f.email, f.avatar_url
     FROM lms_cohort_facilitators cf
     JOIN lms_facilitators f ON f.id = cf.facilitator_id`
  );
  const facByCohort = new Map();
  for (const row of linkRows) {
    if (!facByCohort.has(row.cohort_id)) facByCohort.set(row.cohort_id, []);
    facByCohort.get(row.cohort_id).push(mapFacilitator(row));
  }
  return cohortRows.map((c) => mapCohort(c, facByCohort.get(c.id) || []));
}

async function findById(id) {
  const [rows] = await execute('SELECT * FROM lms_cohorts WHERE id = ? LIMIT 1', [id]);
  if (!rows[0]) return null;
  const [facRows] = await execute(
    `SELECT f.id, f.name, f.role_title, f.email, f.avatar_url
     FROM lms_cohort_facilitators cf
     JOIN lms_facilitators f ON f.id = cf.facilitator_id
     WHERE cf.cohort_id = ?`,
    [id]
  );
  return mapCohort(rows[0], facRows.map(mapFacilitator));
}

async function create(row) {
  await execute(
    `INSERT INTO lms_cohorts (id, name, status, capacity, start_date, end_date, programme, progress, description, timetable_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.name,
      row.status || 'Planning',
      row.capacity ?? 40,
      row.startDate,
      row.endDate,
      row.programme,
      row.progress ?? 0,
      row.description || '',
      row.timetablePublished ? 1 : 0,
    ]
  );
  return findById(row.id);
}

async function update(id, fields) {
  const sets = [];
  const vals = [];
  const map = {
    name: 'name',
    status: 'status',
    capacity: 'capacity',
    startDate: 'start_date',
    endDate: 'end_date',
    programme: 'programme',
    progress: 'progress',
    description: 'description',
    timetablePublished: 'timetable_published',
  };
  for (const [key, col] of Object.entries(map)) {
    if (fields[key] !== undefined) {
      sets.push(`${col} = ?`);
      vals.push(key === 'timetablePublished' ? (fields[key] ? 1 : 0) : fields[key]);
    }
  }
  if (sets.length === 0) return findById(id);
  vals.push(id);
  await execute(`UPDATE lms_cohorts SET ${sets.join(', ')} WHERE id = ?`, vals);
  return findById(id);
}

async function addFacilitator(cohortId, facilitatorId) {
  await execute(
    'INSERT IGNORE INTO lms_cohort_facilitators (cohort_id, facilitator_id) VALUES (?, ?)',
    [cohortId, facilitatorId]
  );
  return findById(cohortId);
}

async function removeFacilitator(cohortId, facilitatorId) {
  await execute(
    'DELETE FROM lms_cohort_facilitators WHERE cohort_id = ? AND facilitator_id = ?',
    [cohortId, facilitatorId]
  );
  return findById(cohortId);
}

async function publishTimetable(cohortId) {
  await execute('UPDATE lms_cohorts SET timetable_published = 1 WHERE id = ?', [cohortId]);
  return findById(cohortId);
}

async function upsertSeedCohort(c) {
  await execute(
    `INSERT INTO lms_cohorts (id, name, status, capacity, start_date, end_date, programme, progress, description, timetable_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       name = VALUES(name), status = VALUES(status), capacity = VALUES(capacity),
       start_date = VALUES(start_date), end_date = VALUES(end_date), programme = VALUES(programme),
       progress = VALUES(progress), description = VALUES(description), timetable_published = VALUES(timetable_published)`,
    [
      c.id,
      c.name,
      c.status,
      c.capacity,
      c.startDate,
      c.endDate,
      c.programme,
      c.progress,
      c.description || '',
      c.timetablePublished ? 1 : 0,
    ]
  );
}

async function upsertSeedFacilitator(f) {
  await execute(
    `INSERT INTO lms_facilitators (id, name, role_title, email, avatar_url)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), role_title = VALUES(role_title), email = VALUES(email)`,
    [f.id, f.name, f.role, f.email || null, f.avatarUrl || null]
  );
}

async function linkCohortFacilitator(cohortId, facilitatorId) {
  await execute(
    'INSERT IGNORE INTO lms_cohort_facilitators (cohort_id, facilitator_id) VALUES (?, ?)',
    [cohortId, facilitatorId]
  );
}

module.exports = {
  listFacilitators,
  listCohortsWithFacilitators,
  findById,
  create,
  update,
  addFacilitator,
  removeFacilitator,
  publishTimetable,
  upsertSeedCohort,
  upsertSeedFacilitator,
  linkCohortFacilitator,
};