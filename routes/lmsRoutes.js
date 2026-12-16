const express = require('express');
const { z } = require('zod');
const { validateBody } = require('../middleware/validate');
const { lmsAuthenticate, lmsRequireRole } = require('../middleware/lmsAuthenticate');
const lmsAuthController = require('../controllers/lmsAuthController');
const lmsController = require('../controllers/lmsController');
const lmsDemoController = require('../controllers/lmsDemoController');
const {
  courseCoverUpload,
  lessonMediaUpload,
} = require('../services/lms/uploadService');
const { sendError } = require('../utils/response');

const router = express.Router();

const admin = lmsRequireRole('admin');
const staff = lmsRequireRole('admin', 'mentor');
const learner = lmsRequireRole('admin', 'participant');

function handleCourseCoverUpload(req, res, next) {
  courseCoverUpload(req, res, (err) => {
    if (!err) return next();
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Cover image must be 5MB or smaller.'
        : err.message || 'Cover upload failed.';
    return sendError(res, status, err.code || 'UPLOAD_FAILED', message);
  });
}

function handleLessonMediaUpload(req, res, next) {
  lessonMediaUpload(req, res, (err) => {
    if (!err) return next();
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Lesson file must be 200MB or smaller.'
        : err.message || 'Lesson media upload failed.';
    return sendError(res, status, err.code || 'UPLOAD_FAILED', message);
  });
}

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  role: z.enum(['admin', 'participant', 'mentor', 'applicant']).optional(),
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190),
  password: z.string().min(8).max(128),
});

router.post('/auth/login', validateBody(loginSchema), lmsAuthController.login);
router.post('/auth/register', validateBody(registerSchema), lmsAuthController.register);
router.get('/auth/me', lmsAuthenticate, lmsAuthController.me);
router.post('/auth/logout', lmsAuthenticate, lmsAuthController.logout);

router.get('/bootstrap', lmsAuthenticate, lmsController.bootstrap);

router.get('/collections', lmsAuthenticate, lmsDemoController.listCollections);
router.get('/collections/:key', lmsAuthenticate, lmsDemoController.getCollection);
router.put('/collections/:key', lmsAuthenticate, validateBody(z.object({
  payload: z.unknown(),
})), lmsDemoController.putCollection);
router.post('/collections/mentorship-messages', lmsAuthenticate, validateBody(z.object({
  allocationId: z.string().min(1),
  author: z.enum(['mentor', 'participant']).optional(),
  authorName: z.string().optional(),
  body: z.string().min(1),
  kind: z.enum(['guidance', 'question', 'reply']).optional(),
})), lmsDemoController.postMentorshipMessage);

router.get('/applications', lmsAuthenticate, lmsDemoController.listApplications);
router.get('/applications/:id', lmsAuthenticate, lmsDemoController.getApplication);
router.post('/applications', lmsAuthenticate, validateBody(z.record(z.unknown())), lmsDemoController.createApplication);
router.put('/applications/:id', lmsAuthenticate, validateBody(z.object({
  status: z.string().optional(),
  payload: z.record(z.unknown()).optional(),
})), lmsDemoController.updateApplication);

router.get('/certificates/verify', lmsDemoController.verifyCertificate);

router.get('/facilitators', lmsAuthenticate, staff, lmsController.getFacilitators);

router.get('/cohorts', lmsAuthenticate, staff, lmsController.listCohorts);
router.post('/cohorts', lmsAuthenticate, admin, validateBody(z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  status: z.enum(['Planning', 'Onboarding', 'Active', 'Alumni']).optional(),
  capacity: z.number().int().positive().optional(),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  programme: z.string().min(1),
  progress: z.number().int().min(0).max(100).optional(),
  description: z.string().optional(),
  timetablePublished: z.boolean().optional(),
})), lmsController.createCohort);
router.patch('/cohorts/:id', lmsAuthenticate, admin, validateBody(z.object({
  name: z.string().min(1).optional(),
  status: z.enum(['Planning', 'Onboarding', 'Active', 'Alumni']).optional(),
  capacity: z.number().int().positive().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  programme: z.string().optional(),
  progress: z.number().int().min(0).max(100).optional(),
  description: z.string().optional(),
  timetablePublished: z.boolean().optional(),
})), lmsController.patchCohort);
router.post('/cohorts/:id/facilitators', lmsAuthenticate, admin, validateBody(z.object({
  facilitatorId: z.string().min(1),
})), lmsController.addCohortFacilitator);
router.delete('/cohorts/:id/facilitators/:facilitatorId', lmsAuthenticate, admin, lmsController.removeCohortFacilitator);
router.post('/cohorts/:id/publish-timetable', lmsAuthenticate, admin, lmsController.publishCohortTimetable);

router.get('/enrolments', lmsAuthenticate, staff, lmsController.listEnrolments);
router.post('/enrolments', lmsAuthenticate, admin, validateBody(z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  business: z.string().min(1),
  country: z.string().min(1),
  sector: z.string().min(1),
  email: z.string().email(),
  applicationId: z.string().min(1),
  score: z.number().int().optional(),
  accountStatus: z.enum(['Pending activation', 'Invited', 'Activated']).optional(),
  cohortId: z.string().nullable().optional(),
  onboarding: z.enum(['Not started', 'In progress', 'Complete']).optional(),
  phone: z.string().optional(),
  notes: z.string().optional(),
  avatarUrl: z.string().optional(),
})), lmsController.createEnrolment);
router.post('/enrolments/allocate', lmsAuthenticate, admin, validateBody(z.object({
  candidateIds: z.array(z.string()).min(1),
  cohortId: z.string().min(1),
})), lmsController.allocateEnrolments);
router.post('/enrolments/unallocate', lmsAuthenticate, admin, validateBody(z.object({
  candidateIds: z.array(z.string()).min(1),
})), lmsController.unallocateEnrolments);
router.post('/enrolments/invite', lmsAuthenticate, admin, validateBody(z.object({
  candidateIds: z.array(z.string()).min(1),
})), lmsController.inviteEnrolments);
router.post('/enrolments/activate', lmsAuthenticate, admin, validateBody(z.object({
  candidateIds: z.array(z.string()).min(1),
})), lmsController.activateEnrolments);
router.post('/enrolments/:id/resend-invite', lmsAuthenticate, admin, lmsController.resendInvite);
router.patch('/enrolments/:id/onboarding', lmsAuthenticate, validateBody(z.object({
  status: z.enum(['Not started', 'In progress', 'Complete']),
})), lmsController.patchOnboarding);

router.get('/timetable', lmsAuthenticate, staff, lmsController.listTimetable);
router.post('/timetable', lmsAuthenticate, admin, validateBody(z.object({
  id: z.string().optional(),
  cohortId: z.string().min(1),
  day: z.string().min(1),
  date: z.string().optional(),
  time: z.string().min(1),
  title: z.string().min(1),
  type: z.enum(['Live session', 'Self-paced', 'Clinic', 'Office hours']),
  courseId: z.string().optional(),
  lessonId: z.string().optional(),
  facilitator: z.string().min(1),
  location: z.string().min(1),
})), lmsController.createTimetableSlot);
router.delete('/timetable/:id', lmsAuthenticate, admin, lmsController.deleteTimetableSlot);

router.get('/courses', lmsAuthenticate, lmsController.listCourses);
router.post(
  '/uploads/course-cover',
  lmsAuthenticate,
  admin,
  handleCourseCoverUpload,
  lmsController.uploadCourseCover
);
router.post(
  '/uploads/lesson-media',
  lmsAuthenticate,
  admin,
  handleLessonMediaUpload,
  lmsController.uploadLessonMedia
);
router.post('/courses', lmsAuthenticate, admin, validateBody(z.object({
  id: z.string().optional(),
  title: z.string().min(1),
  shortTitle: z.string().min(1),
  description: z.string().optional(),
  coverImage: z.string().max(512).optional(),
  facilitator: z.string().optional(),
  facilitatorTitle: z.string().optional(),
  duration: z.string().optional(),
  published: z.boolean().optional(),
  cohortIds: z.array(z.string()).optional(),
})), lmsController.createCourse);
router.patch('/courses/:id', lmsAuthenticate, admin, validateBody(z.object({
  title: z.string().optional(),
  shortTitle: z.string().optional(),
  description: z.string().optional(),
  coverImage: z.string().max(512).optional(),
  facilitator: z.string().optional(),
  facilitatorTitle: z.string().optional(),
  duration: z.string().optional(),
  published: z.boolean().optional(),
})), lmsController.patchCourse);
router.post('/courses/:id/publish', lmsAuthenticate, admin, validateBody(z.object({
  published: z.boolean(),
})), lmsController.publishCourse);
router.put('/courses/:id/cohorts', lmsAuthenticate, admin, validateBody(z.object({
  cohortIds: z.array(z.string()),
})), lmsController.putCourseCohorts);
router.post('/courses/:id/modules', lmsAuthenticate, admin, validateBody(z.object({
  id: z.string().optional(),
  title: z.string().min(1),
  summary: z.string().optional(),
  sortOrder: z.number().int().optional(),
})), lmsController.addCourseModule);
router.patch(
  '/courses/:courseId/modules/:moduleId',
  lmsAuthenticate,
  admin,
  validateBody(z.object({
    title: z.string().min(1).optional(),
    summary: z.string().optional(),
  })),
  lmsController.updateCourseModule
);
router.delete(
  '/courses/:courseId/modules/:moduleId',
  lmsAuthenticate,
  admin,
  lmsController.deleteCourseModule
);
router.put(
  '/courses/:courseId/modules/order',
  lmsAuthenticate,
  admin,
  validateBody(z.object({
    moduleIds: z.array(z.string()).min(1),
  })),
  lmsController.reorderCourseModules
);
const assignmentBody = z.object({
  dueAt: z.string().min(1),
  maxScore: z.number().min(1).max(100).optional().default(100),
  brief: z.string().min(1),
  allowFileUpload: z.boolean().optional().default(true),
  instructions: z.string().optional(),
  questions: z.array(z.object({
    id: z.string().min(1),
    prompt: z.string().min(1),
    type: z.enum(['short_text', 'long_text', 'file']),
    required: z.boolean().optional().default(true),
  })).min(1),
});

const lessonBody = z.object({
  id: z.string().optional(),
  title: z.string().min(1),
  type: z.enum(['video', 'document', 'resource', 'quiz', 'assignment']),
  duration: z.string().optional(),
  description: z.string().optional(),
  content: z.string().optional(),
  resourceUrl: z.string().optional(),
  media: z.record(z.unknown()).optional().nullable(),
  quiz: z.record(z.unknown()).optional().nullable(),
  assignment: assignmentBody.optional().nullable(),
  moduleId: z.string().optional(),
  sortOrder: z.number().int().optional(),
});

router.post(
  '/courses/:courseId/modules/:moduleId/lessons',
  lmsAuthenticate,
  admin,
  validateBody(lessonBody),
  lmsController.addCourseLesson
);
router.patch(
  '/courses/:courseId/lessons/:lessonId',
  lmsAuthenticate,
  admin,
  validateBody(lessonBody.partial().extend({
    title: z.string().min(1).optional(),
  })),
  lmsController.updateCourseLesson
);
router.delete(
  '/courses/:courseId/lessons/:lessonId',
  lmsAuthenticate,
  admin,
  lmsController.deleteCourseLesson
);
router.put(
  '/courses/:courseId/modules/:moduleId/lessons/order',
  lmsAuthenticate,
  admin,
  validateBody(z.object({
    lessonIds: z.array(z.string()).min(1),
  })),
  lmsController.reorderCourseLessons
);
router.post('/courses/:courseId/lessons/:lessonId/complete', lmsAuthenticate, learner, validateBody(z.object({
  completed: z.boolean().optional().default(true),
})), lmsController.completeLesson);

module.exports = router;