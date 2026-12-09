const { execute } = require('../setup/db');
const { assembleCourse } = require('../utils/lmsMappers');

async function fetchProgressMap(userId) {
  const map = new Map();
  if (!userId) return map;
  const [rows] = await execute(
    'SELECT lesson_id, completed FROM lms_lesson_progress WHERE user_id = ? AND completed = 1',
    [userId]
  );
  for (const row of rows) map.set(row.lesson_id, true);
  return map;
}

async function loadCourseGraph({ cohortIdsFilter, includeUnpublished, userId, forAdmin }) {
  let courseSql = 'SELECT * FROM lms_courses';
  const params = [];
  if (!includeUnpublished) {
    courseSql += ' WHERE published = 1';
  }
  courseSql += ' ORDER BY title ASC';
  const [courseRows] = await execute(courseSql, params);

  let filteredCourses = courseRows;
  if (cohortIdsFilter && cohortIdsFilter.length > 0) {
    const placeholders = cohortIdsFilter.map(() => '?').join(',');
    const [ccRows] = await execute(
      `SELECT DISTINCT course_id FROM lms_course_cohorts WHERE cohort_id IN (${placeholders})`,
      cohortIdsFilter
    );
    const allowed = new Set(ccRows.map((r) => r.course_id));
    filteredCourses = courseRows.filter((c) => allowed.has(c.id));
    if (!includeUnpublished) {
      filteredCourses = filteredCourses.filter((c) => c.published);
    }
  }

  if (filteredCourses.length === 0) return [];

  const courseIds = filteredCourses.map((c) => c.id);
  const cPlaceholders = courseIds.map(() => '?').join(',');
  const [moduleRows] = await execute(
    `SELECT * FROM lms_modules WHERE course_id IN (${cPlaceholders}) ORDER BY sort_order ASC`,
    courseIds
  );
  const moduleIds = moduleRows.map((m) => m.id);
  let lessonRows = [];
  if (moduleIds.length > 0) {
    const mPlaceholders = moduleIds.map(() => '?').join(',');
    const [lr] = await execute(
      `SELECT * FROM lms_lessons WHERE module_id IN (${mPlaceholders}) ORDER BY sort_order ASC`,
      moduleIds
    );
    lessonRows = lr;
  }
  const [cohortLinkRows] = await execute(
    `SELECT course_id, cohort_id FROM lms_course_cohorts WHERE course_id IN (${cPlaceholders})`,
    courseIds
  );

  const lessonsByModule = new Map();
  for (const les of lessonRows) {
    if (!lessonsByModule.has(les.module_id)) lessonsByModule.set(les.module_id, []);
    lessonsByModule.get(les.module_id).push(les);
  }

  const progressMap = await fetchProgressMap(userId);

  return filteredCourses.map((courseRow) =>
    assembleCourse(courseRow, moduleRows, lessonsByModule, cohortLinkRows, progressMap, { forAdmin })
  );
}

async function listCoursesForAdmin(userId) {
  return loadCourseGraph({ includeUnpublished: true, userId, forAdmin: true });
}

async function listCoursesForCohort(cohortId, userId) {
  return loadCourseGraph({
    cohortIdsFilter: cohortId ? [cohortId] : [],
    includeUnpublished: false,
    userId,
    forAdmin: false,
  });
}

async function findCourseById(courseId, userId, { forAdmin = false } = {}) {
  const courses = await loadCourseGraph({
    includeUnpublished: forAdmin,
    userId,
    forAdmin,
  });
  return courses.find((c) => c.id === courseId) || null;
}

async function createCourse(row) {
  await execute(
    `INSERT INTO lms_courses (
      id, title, short_title, description, cover_image, facilitator, facilitator_title, duration, published
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.title,
      row.shortTitle,
      row.description || '',
      row.coverImage || '',
      row.facilitator || '',
      row.facilitatorTitle || '',
      row.duration || '',
      row.published ? 1 : 0,
    ]
  );
  if (row.cohortIds?.length) {
    for (const cohortId of row.cohortIds) {
      await execute('INSERT IGNORE INTO lms_course_cohorts (course_id, cohort_id) VALUES (?, ?)', [
        row.id,
        cohortId,
      ]);
    }
  }
  return findCourseById(row.id, null, { forAdmin: true });
}

async function updateCourse(id, fields) {
  const sets = [];
  const vals = [];
  const map = {
    title: 'title',
    shortTitle: 'short_title',
    description: 'description',
    coverImage: 'cover_image',
    facilitator: 'facilitator',
    facilitatorTitle: 'facilitator_title',
    duration: 'duration',
    published: 'published',
  };
  for (const [key, col] of Object.entries(map)) {
    if (fields[key] !== undefined) {
      sets.push(`${col} = ?`);
      vals.push(key === 'published' ? (fields[key] ? 1 : 0) : fields[key]);
    }
  }
  if (sets.length > 0) {
    vals.push(id);
    await execute(`UPDATE lms_courses SET ${sets.join(', ')} WHERE id = ?`, vals);
  }
  return findCourseById(id, null, { forAdmin: true });
}

async function setPublished(id, published) {
  await execute('UPDATE lms_courses SET published = ? WHERE id = ?', [published ? 1 : 0, id]);
  return findCourseById(id, null, { forAdmin: true });
}

async function setCourseCohorts(courseId, cohortIds) {
  await execute('DELETE FROM lms_course_cohorts WHERE course_id = ?', [courseId]);
  for (const cohortId of cohortIds) {
    await execute('INSERT INTO lms_course_cohorts (course_id, cohort_id) VALUES (?, ?)', [
      courseId,
      cohortId,
    ]);
  }
  return findCourseById(courseId, null, { forAdmin: true });
}

async function addModule(courseId, mod) {
  await execute(
    'INSERT INTO lms_modules (id, course_id, title, summary, sort_order) VALUES (?, ?, ?, ?, ?)',
    [mod.id, courseId, mod.title, mod.summary || '', mod.sortOrder ?? 0]
  );
  return findCourseById(courseId, null, { forAdmin: true });
}

async function addLesson(courseId, moduleId, lesson) {
  await execute(
    `INSERT INTO lms_lessons (
      id, module_id, title, type, duration, description, content, resource_url, media_json, quiz_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      lesson.id,
      moduleId,
      lesson.title,
      lesson.type,
      lesson.duration || '',
      lesson.description || '',
      lesson.content || null,
      lesson.resourceUrl || null,
      lesson.media ? JSON.stringify(lesson.media) : null,
      lesson.quiz ? JSON.stringify(lesson.quiz) : null,
      lesson.sortOrder ?? 0,
    ]
  );
  return findCourseById(courseId, null, { forAdmin: true });
}

async function setLessonProgress({ userId, courseId, lessonId, completed }) {
  if (completed) {
    await execute(
      `INSERT INTO lms_lesson_progress (user_id, lesson_id, course_id, completed, completed_at)
       VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE completed = 1, completed_at = CURRENT_TIMESTAMP(3), course_id = VALUES(course_id)`,
      [userId, lessonId, courseId]
    );
  } else {
    await execute(
      `INSERT INTO lms_lesson_progress (user_id, lesson_id, course_id, completed, completed_at)
       VALUES (?, ?, ?, 0, NULL)
       ON DUPLICATE KEY UPDATE completed = 0, completed_at = NULL`,
      [userId, lessonId, courseId]
    );
  }
  return findCourseById(courseId, userId, { forAdmin: false });
}

async function upsertSeedCourse(course) {
  await execute(
    `INSERT INTO lms_courses (
      id, title, short_title, description, cover_image, facilitator, facilitator_title, duration, published
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      title = VALUES(title), short_title = VALUES(short_title), description = VALUES(description),
      cover_image = VALUES(cover_image), facilitator = VALUES(facilitator),
      facilitator_title = VALUES(facilitator_title), duration = VALUES(duration), published = VALUES(published)`,
    [
      course.id,
      course.title,
      course.shortTitle,
      course.description,
      course.coverImage,
      course.facilitator,
      course.facilitatorTitle,
      course.duration,
      course.published ? 1 : 0,
    ]
  );
  await execute('DELETE FROM lms_course_cohorts WHERE course_id = ?', [course.id]);
  for (const cohortId of course.cohortIds || []) {
    await execute('INSERT INTO lms_course_cohorts (course_id, cohort_id) VALUES (?, ?)', [
      course.id,
      cohortId,
    ]);
  }
  for (const mod of course.modules || []) {
    await execute(
      `INSERT INTO lms_modules (id, course_id, title, summary, sort_order)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), summary = VALUES(summary), sort_order = VALUES(sort_order)`,
      [mod.id, course.id, mod.title, mod.summary, mod.sortOrder ?? 0]
    );
    for (const les of mod.lessons || []) {
      await execute(
        `INSERT INTO lms_lessons (
          id, module_id, title, type, duration, description, content, resource_url, media_json, quiz_json, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          title = VALUES(title), type = VALUES(type), duration = VALUES(duration),
          description = VALUES(description), content = VALUES(content), resource_url = VALUES(resource_url),
          media_json = VALUES(media_json), quiz_json = VALUES(quiz_json), sort_order = VALUES(sort_order)`,
        [
          les.id,
          mod.id,
          les.title,
          les.type,
          les.duration,
          les.description,
          les.content || null,
          les.resourceUrl || null,
          les.media ? JSON.stringify(les.media) : null,
          les.quiz ? JSON.stringify(les.quiz) : null,
          les.sortOrder ?? 0,
        ]
      );
    }
  }
}

async function upsertProgress(userId, courseId, lessonId) {
  await execute(
    `INSERT INTO lms_lesson_progress (user_id, lesson_id, course_id, completed, completed_at)
     VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE completed = 1, completed_at = CURRENT_TIMESTAMP(3)`,
    [userId, lessonId, courseId]
  );
}

module.exports = {
  listCoursesForAdmin,
  listCoursesForCohort,
  findCourseById,
  createCourse,
  updateCourse,
  setPublished,
  setCourseCohorts,
  addModule,
  addLesson,
  setLessonProgress,
  upsertSeedCourse,
  upsertProgress,
};