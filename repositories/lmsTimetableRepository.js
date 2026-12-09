const { execute } = require('../setup/db');
const { mapTimetableSlot } = require('../utils/lmsMappers');

async function listAll() {
  const [rows] = await execute('SELECT * FROM lms_timetable_slots ORDER BY cohort_id, day, time_label');
  return rows.map(mapTimetableSlot);
}

async function listByCohort(cohortId) {
  const [rows] = await execute(
    'SELECT * FROM lms_timetable_slots WHERE cohort_id = ? ORDER BY day, time_label',
    [cohortId]
  );
  return rows.map(mapTimetableSlot);
}

async function create(row) {
  await execute(
    `INSERT INTO lms_timetable_slots (
      id, cohort_id, day, date_label, time_label, title, type,
      course_id, lesson_id, facilitator, location
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.cohortId,
      row.day,
      row.date || '',
      row.time,
      row.title,
      row.type,
      row.courseId || null,
      row.lessonId || null,
      row.facilitator,
      row.location,
    ]
  );
  const [rows] = await execute('SELECT * FROM lms_timetable_slots WHERE id = ?', [row.id]);
  return mapTimetableSlot(rows[0]);
}

async function remove(id) {
  await execute('DELETE FROM lms_timetable_slots WHERE id = ?', [id]);
}

async function upsertSeed(slot) {
  await execute(
    `INSERT INTO lms_timetable_slots (
      id, cohort_id, day, date_label, time_label, title, type,
      course_id, lesson_id, facilitator, location
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      cohort_id = VALUES(cohort_id), day = VALUES(day), date_label = VALUES(date_label),
      time_label = VALUES(time_label), title = VALUES(title), type = VALUES(type),
      course_id = VALUES(course_id), lesson_id = VALUES(lesson_id),
      facilitator = VALUES(facilitator), location = VALUES(location)`,
    [
      slot.id,
      slot.cohortId,
      slot.day,
      slot.date || '',
      slot.time,
      slot.title,
      slot.type,
      slot.courseId || null,
      slot.lessonId || null,
      slot.facilitator,
      slot.location,
    ]
  );
}

module.exports = {
  listAll,
  listByCohort,
  create,
  remove,
  upsertSeed,
};