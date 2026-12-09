const crypto = require('crypto');
const lmsCohortRepository = require('../repositories/lmsCohortRepository');
const lmsEnrolmentRepository = require('../repositories/lmsEnrolmentRepository');
const lmsTimetableRepository = require('../repositories/lmsTimetableRepository');
const lmsCourseRepository = require('../repositories/lmsCourseRepository');
const { sendSuccess, sendError } = require('../utils/response');

function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

async function bootstrap(req, res, next) {
  try {
    const user = req.lmsUser;
    if (user.role === 'participant') {
      const enrolment = await lmsEnrolmentRepository.findByUserId(user.id);
      const cohortId = enrolment?.cohortId || null;
      const [courses, timetable, cohorts] = await Promise.all([
        cohortId
          ? lmsCourseRepository.listCoursesForCohort(cohortId, user.id)
          : Promise.resolve([]),
        cohortId ? lmsTimetableRepository.listByCohort(cohortId) : Promise.resolve([]),
        cohortId
          ? lmsCohortRepository.listCohortsWithFacilitators().then((all) =>
              all.filter((c) => c.id === cohortId)
            )
          : Promise.resolve([]),
      ]);
      return sendSuccess(res, 200, { courses, enrolment, timetable, cohorts });
    }

    const [candidates, cohorts, timetable, courses, facilitators] = await Promise.all([
      lmsEnrolmentRepository.listAll(),
      lmsCohortRepository.listCohortsWithFacilitators(),
      lmsTimetableRepository.listAll(),
      lmsCourseRepository.listCoursesForAdmin(user.id),
      lmsCohortRepository.listFacilitators(),
    ]);
    return sendSuccess(res, 200, { candidates, cohorts, timetable, courses, facilitators });
  } catch (err) {
    return next(err);
  }
}

async function getFacilitators(req, res, next) {
  try {
    const facilitators = await lmsCohortRepository.listFacilitators();
    return sendSuccess(res, 200, { facilitators });
  } catch (err) {
    return next(err);
  }
}

async function listCohorts(req, res, next) {
  try {
    const cohorts = await lmsCohortRepository.listCohortsWithFacilitators();
    return sendSuccess(res, 200, { cohorts });
  } catch (err) {
    return next(err);
  }
}

async function createCohort(req, res, next) {
  try {
    const body = req.validatedBody;
    const id = body.id || newId('cohort');
    const cohort = await lmsCohortRepository.create({ ...body, id });
    return sendSuccess(res, 201, { cohort });
  } catch (err) {
    return next(err);
  }
}

async function patchCohort(req, res, next) {
  try {
    const cohort = await lmsCohortRepository.update(req.params.id, req.validatedBody);
    if (!cohort) return sendError(res, 404, 'NOT_FOUND', 'Cohort not found.');
    return sendSuccess(res, 200, { cohort });
  } catch (err) {
    return next(err);
  }
}

async function addCohortFacilitator(req, res, next) {
  try {
    const { facilitatorId } = req.validatedBody;
    const cohort = await lmsCohortRepository.addFacilitator(req.params.id, facilitatorId);
    if (!cohort) return sendError(res, 404, 'NOT_FOUND', 'Cohort not found.');
    return sendSuccess(res, 200, { cohort });
  } catch (err) {
    return next(err);
  }
}

async function removeCohortFacilitator(req, res, next) {
  try {
    const cohort = await lmsCohortRepository.removeFacilitator(
      req.params.id,
      req.params.facilitatorId
    );
    if (!cohort) return sendError(res, 404, 'NOT_FOUND', 'Cohort not found.');
    return sendSuccess(res, 200, { cohort });
  } catch (err) {
    return next(err);
  }
}

async function publishCohortTimetable(req, res, next) {
  try {
    const cohort = await lmsCohortRepository.publishTimetable(req.params.id);
    if (!cohort) return sendError(res, 404, 'NOT_FOUND', 'Cohort not found.');
    return sendSuccess(res, 200, { cohort });
  } catch (err) {
    return next(err);
  }
}

async function listEnrolments(req, res, next) {
  try {
    const candidates = await lmsEnrolmentRepository.listAll();
    return sendSuccess(res, 200, { candidates });
  } catch (err) {
    return next(err);
  }
}

async function createEnrolment(req, res, next) {
  try {
    const body = req.validatedBody;
    const id = body.id || newId('enr');
    const candidate = await lmsEnrolmentRepository.create({ ...body, id });
    return sendSuccess(res, 201, { candidate });
  } catch (err) {
    return next(err);
  }
}

async function allocateEnrolments(req, res, next) {
  try {
    const { candidateIds, cohortId } = req.validatedBody;
    const candidates = await lmsEnrolmentRepository.allocate(candidateIds, cohortId);
    return sendSuccess(res, 200, { candidates });
  } catch (err) {
    return next(err);
  }
}

async function unallocateEnrolments(req, res, next) {
  try {
    const { candidateIds } = req.validatedBody;
    const candidates = await lmsEnrolmentRepository.unallocate(candidateIds);
    return sendSuccess(res, 200, { candidates });
  } catch (err) {
    return next(err);
  }
}

async function inviteEnrolments(req, res, next) {
  try {
    const { candidateIds } = req.validatedBody;
    const candidates = await lmsEnrolmentRepository.invite(candidateIds);
    return sendSuccess(res, 200, { candidates });
  } catch (err) {
    return next(err);
  }
}

async function activateEnrolments(req, res, next) {
  try {
    const { candidateIds } = req.validatedBody;
    const candidates = await lmsEnrolmentRepository.activate(candidateIds);
    return sendSuccess(res, 200, { candidates });
  } catch (err) {
    return next(err);
  }
}

async function resendInvite(req, res, next) {
  try {
    const candidate = await lmsEnrolmentRepository.findById(req.params.id);
    if (!candidate) return sendError(res, 404, 'NOT_FOUND', 'Candidate not found.');
    return sendSuccess(res, 200, { candidate, resent: true });
  } catch (err) {
    return next(err);
  }
}

async function patchOnboarding(req, res, next) {
  try {
    const { status } = req.validatedBody;
    const existing = await lmsEnrolmentRepository.findById(req.params.id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Candidate not found.');

    const user = req.lmsUser;
    if (user.role === 'participant') {
      const mine = await lmsEnrolmentRepository.findByUserId(user.id);
      if (!mine || mine.id !== existing.id) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only update your own onboarding.');
      }
    } else if (user.role !== 'admin' && user.role !== 'mentor') {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission for this action.');
    }

    const candidate = await lmsEnrolmentRepository.updateOnboarding(req.params.id, status);
    return sendSuccess(res, 200, { candidate });
  } catch (err) {
    return next(err);
  }
}

async function listTimetable(req, res, next) {
  try {
    const cohortId = req.query.cohortId;
    const timetable = cohortId
      ? await lmsTimetableRepository.listByCohort(String(cohortId))
      : await lmsTimetableRepository.listAll();
    return sendSuccess(res, 200, { timetable });
  } catch (err) {
    return next(err);
  }
}

async function createTimetableSlot(req, res, next) {
  try {
    const body = req.validatedBody;
    const id = body.id || newId('tt');
    const slot = await lmsTimetableRepository.create({ ...body, id });
    return sendSuccess(res, 201, { slot });
  } catch (err) {
    return next(err);
  }
}

async function deleteTimetableSlot(req, res, next) {
  try {
    await lmsTimetableRepository.remove(req.params.id);
    return sendSuccess(res, 200, { deleted: true });
  } catch (err) {
    return next(err);
  }
}

async function listCourses(req, res, next) {
  try {
    const user = req.lmsUser;
    const forAdmin = user.role === 'admin' || user.role === 'mentor';
    const courses = forAdmin
      ? await lmsCourseRepository.listCoursesForAdmin(user.id)
      : await lmsCourseRepository.listCoursesForCohort(
          (await lmsEnrolmentRepository.findByUserId(user.id))?.cohortId,
          user.id
        );
    return sendSuccess(res, 200, { courses });
  } catch (err) {
    return next(err);
  }
}

async function createCourse(req, res, next) {
  try {
    const body = req.validatedBody;
    const id = body.id || newId('crs');
    const course = await lmsCourseRepository.createCourse({ ...body, id });
    return sendSuccess(res, 201, { course });
  } catch (err) {
    return next(err);
  }
}

async function patchCourse(req, res, next) {
  try {
    const course = await lmsCourseRepository.updateCourse(req.params.id, req.validatedBody);
    if (!course) return sendError(res, 404, 'NOT_FOUND', 'Course not found.');
    return sendSuccess(res, 200, { course });
  } catch (err) {
    return next(err);
  }
}

async function publishCourse(req, res, next) {
  try {
    const { published } = req.validatedBody;
    const course = await lmsCourseRepository.setPublished(req.params.id, published);
    if (!course) return sendError(res, 404, 'NOT_FOUND', 'Course not found.');
    return sendSuccess(res, 200, { course });
  } catch (err) {
    return next(err);
  }
}

async function putCourseCohorts(req, res, next) {
  try {
    const { cohortIds } = req.validatedBody;
    const course = await lmsCourseRepository.setCourseCohorts(req.params.id, cohortIds);
    if (!course) return sendError(res, 404, 'NOT_FOUND', 'Course not found.');
    return sendSuccess(res, 200, { course });
  } catch (err) {
    return next(err);
  }
}

async function addCourseModule(req, res, next) {
  try {
    const body = req.validatedBody;
    const modId = body.id || newId(`${req.params.id}-m`);
    const course = await lmsCourseRepository.addModule(req.params.id, { ...body, id: modId });
    if (!course) return sendError(res, 404, 'NOT_FOUND', 'Course not found.');
    return sendSuccess(res, 201, { course });
  } catch (err) {
    return next(err);
  }
}

async function addCourseLesson(req, res, next) {
  try {
    const body = req.validatedBody;
    const lessonId = body.id || newId(`${req.params.id}-l`);
    const course = await lmsCourseRepository.addLesson(req.params.courseId, req.params.moduleId, {
      ...body,
      id: lessonId,
    });
    if (!course) return sendError(res, 404, 'NOT_FOUND', 'Course not found.');
    return sendSuccess(res, 201, { course });
  } catch (err) {
    return next(err);
  }
}

async function completeLesson(req, res, next) {
  try {
    const { completed } = req.validatedBody;
    const userId = req.lmsUser.id;
    const course = await lmsCourseRepository.setLessonProgress({
      userId,
      courseId: req.params.courseId,
      lessonId: req.params.lessonId,
      completed: completed !== false,
    });
    if (!course) return sendError(res, 404, 'NOT_FOUND', 'Course not found.');
    return sendSuccess(res, 200, { course });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  bootstrap,
  getFacilitators,
  listCohorts,
  createCohort,
  patchCohort,
  addCohortFacilitator,
  removeCohortFacilitator,
  publishCohortTimetable,
  listEnrolments,
  createEnrolment,
  allocateEnrolments,
  unallocateEnrolments,
  inviteEnrolments,
  activateEnrolments,
  resendInvite,
  patchOnboarding,
  listTimetable,
  createTimetableSlot,
  deleteTimetableSlot,
  listCourses,
  createCourse,
  patchCourse,
  publishCourse,
  putCourseCohorts,
  addCourseModule,
  addCourseLesson,
  completeLesson,
};