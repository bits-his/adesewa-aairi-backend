function mapFacilitator(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role_title,
    email: row.email || undefined,
  };
}

function mapEnrolment(row) {
  return {
    id: row.id,
    name: row.name,
    business: row.business,
    country: row.country,
    sector: row.sector,
    email: row.email,
    applicationId: row.application_id,
    score: row.score,
    accountStatus: row.account_status,
    cohortId: row.cohort_id,
    onboarding: row.onboarding,
    avatar: row.avatar_url || undefined,
    phone: row.phone || undefined,
    notes: row.notes || undefined,
  };
}

function mapCohort(row, facilitators = []) {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    capacity: row.capacity,
    startDate: row.start_date,
    endDate: row.end_date,
    programme: row.programme,
    progress: row.progress,
    description: row.description || '',
    timetablePublished: Boolean(row.timetable_published),
    facilitators,
  };
}

function mapTimetableSlot(row) {
  return {
    id: row.id,
    cohortId: row.cohort_id,
    day: row.day,
    date: row.date_label,
    time: row.time_label,
    title: row.title,
    type: row.type,
    courseId: row.course_id || undefined,
    lessonId: row.lesson_id || undefined,
    facilitator: row.facilitator,
    location: row.location,
  };
}

function mapLmsUser(row) {
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    role: row.role,
    title: row.title || undefined,
    organization: row.organization || undefined,
    avatar: row.avatar_url || undefined,
  };
}

function mapLesson(row, completed = false) {
  const lesson = {
    id: row.id,
    title: row.title,
    type: row.type,
    duration: row.duration,
    completed,
    description: row.description,
  };
  if (row.content) lesson.content = row.content;
  if (row.resource_url) lesson.resourceUrl = row.resource_url;
  if (row.media_json) {
    lesson.media = typeof row.media_json === 'string' ? JSON.parse(row.media_json) : row.media_json;
  }
  if (row.quiz_json) {
    lesson.quiz = typeof row.quiz_json === 'string' ? JSON.parse(row.quiz_json) : row.quiz_json;
  }
  if (row.assignment_json) {
    lesson.assignment =
      typeof row.assignment_json === 'string'
        ? JSON.parse(row.assignment_json)
        : row.assignment_json;
  }
  return lesson;
}

function participantCourseStatus(progress) {
  if (progress <= 0) return 'Not started';
  if (progress >= 100) return 'Completed';
  return 'In progress';
}

function assembleCourse(courseRow, modules, lessonsByModule, cohortIds, progressMap, options = {}) {
  const { forAdmin = false } = options;
  const courseModules = modules
    .filter((m) => m.course_id === courseRow.id)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order || String(a.id).localeCompare(String(b.id))
    )
    .map((mod) => ({
      id: mod.id,
      title: mod.title,
      summary: mod.summary,
      lessons: (lessonsByModule.get(mod.id) || [])
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            String(a.id).localeCompare(String(b.id))
        )
        .map((les) => mapLesson(les, Boolean(progressMap.get(les.id)))),
    }));

  const allLessons = courseModules.flatMap((m) => m.lessons);
  const done = allLessons.filter((l) => l.completed).length;
  const progress = allLessons.length === 0 ? 0 : Math.round((done / allLessons.length) * 100);

  const status = forAdmin
    ? courseRow.published
      ? 'Published'
      : 'Draft'
    : participantCourseStatus(progress);

  return {
    id: courseRow.id,
    title: courseRow.title,
    shortTitle: courseRow.short_title,
    description: courseRow.description,
    coverImage: courseRow.cover_image,
    facilitator: courseRow.facilitator,
    facilitatorTitle: courseRow.facilitator_title,
    duration: courseRow.duration,
    moduleCount: courseModules.length,
    lessonCount: allLessons.length,
    progress,
    status,
    cohortIds: cohortIds.filter((c) => c.course_id === courseRow.id).map((c) => c.cohort_id),
    published: Boolean(courseRow.published),
    modules: courseModules,
  };
}

module.exports = {
  mapFacilitator,
  mapEnrolment,
  mapCohort,
  mapTimetableSlot,
  mapLmsUser,
  mapLesson,
  participantCourseStatus,
  assembleCourse,
};