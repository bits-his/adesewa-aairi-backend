const crypto = require('crypto');
const lmsDemoRepository = require('../repositories/lmsDemoRepository');
const lmsApplicationsRepository = require('../repositories/lmsApplicationsRepository');
const { sendSuccess, sendError } = require('../utils/response');

function canPutCollection(user, key) {
  if (user.role === 'admin' || user.role === 'mentor') return true;
  if (user.role !== 'participant') return false;
  if (key === 'mentorshipMessages') return true;
  if (key.startsWith('readiness:')) return true;
  return false;
}

async function listCollections(req, res, next) {
  try {
    const keysParam = req.query.keys;
    const keys =
      typeof keysParam === 'string' && keysParam.trim()
        ? keysParam.split(',').map((k) => k.trim()).filter(Boolean)
        : null;
    const collections = await lmsDemoRepository.getAll(keys);
    return sendSuccess(res, 200, { collections });
  } catch (err) {
    return next(err);
  }
}

async function getCollection(req, res, next) {
  try {
    const payload = await lmsDemoRepository.get(req.params.key);
    if (payload === null) {
      return sendError(res, 404, 'NOT_FOUND', 'Collection not found.');
    }
    return sendSuccess(res, 200, { key: req.params.key, payload });
  } catch (err) {
    return next(err);
  }
}

async function putCollection(req, res, next) {
  try {
    const key = req.params.key;
    const user = req.lmsUser;
    if (!canPutCollection(user, key)) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission to update this collection.');
    }
    if (key.startsWith('readiness:') && user.role === 'participant') {
      const participantId = key.slice('readiness:'.length);
      if (participantId !== user.id) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only update your own readiness checklist.');
      }
    }
    const { payload } = req.validatedBody;
    const saved = await lmsDemoRepository.put(key, payload);
    return sendSuccess(res, 200, { key, payload: saved });
  } catch (err) {
    return next(err);
  }
}

async function postMentorshipMessage(req, res, next) {
  try {
    const user = req.lmsUser;
    if (!['admin', 'mentor', 'participant'].includes(user.role)) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission for this action.');
    }
    const body = req.validatedBody;
    const author =
      body.author ??
      (user.role === 'mentor' || user.role === 'admin' ? 'mentor' : 'participant');
    const authorName = body.authorName || user.fullName || user.name || 'User';
    const message = await lmsDemoRepository.appendMentorshipMessage({
      allocationId: body.allocationId,
      author,
      authorName,
      body: body.body,
      kind: body.kind,
    });
    return sendSuccess(res, 201, { message });
  } catch (err) {
    return next(err);
  }
}

async function listApplications(req, res, next) {
  try {
    const user = req.lmsUser;
    let filter = {};
    if (user.role === 'applicant') {
      filter = { userId: user.id, email: user.email };
    } else if (user.role === 'participant') {
      filter = { email: user.email };
    }
    const applications = await lmsApplicationsRepository.list(filter);
    return sendSuccess(res, 200, { applications });
  } catch (err) {
    return next(err);
  }
}

async function getApplication(req, res, next) {
  try {
    const application = await lmsApplicationsRepository.findById(req.params.id);
    if (!application) return sendError(res, 404, 'NOT_FOUND', 'Application not found.');
    const user = req.lmsUser;
    if (
      user.role === 'applicant' &&
      application.userId &&
      application.userId !== user.id &&
      application.email !== user.email.trim().toLowerCase()
    ) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have access to this application.');
    }
    return sendSuccess(res, 200, { application });
  } catch (err) {
    return next(err);
  }
}

async function createApplication(req, res, next) {
  try {
    const user = req.lmsUser;
    const body = req.validatedBody;
    const id = body.id || `APP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const email = body.personal?.email || user.email;
    const application = await lmsApplicationsRepository.create({
      id,
      userId: user.id,
      email,
      status: body.status || 'draft',
      payload: { ...body, id, applicantUserId: user.id },
    });
    return sendSuccess(res, 201, { application });
  } catch (err) {
    return next(err);
  }
}

async function updateApplication(req, res, next) {
  try {
    const existing = await lmsApplicationsRepository.findById(req.params.id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Application not found.');

    const user = req.lmsUser;
    const isOwner =
      existing.userId === user.id ||
      existing.email === user.email.trim().toLowerCase();
    if (!isOwner && user.role !== 'admin') {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission to update this application.');
    }
    if (user.role === 'applicant' && !isOwner) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission to update this application.');
    }

    const body = req.validatedBody;
    const nextPayload = body.payload
      ? { ...existing.payload, ...body.payload, id: existing.id }
      : existing.payload;
    const application = await lmsApplicationsRepository.update(existing.id, {
      status: body.status ?? existing.status,
      payload: nextPayload,
    });
    return sendSuccess(res, 200, { application });
  } catch (err) {
    return next(err);
  }
}

async function verifyCertificate(req, res, next) {
  try {
    const q = req.query.q;
    const certificate = await lmsDemoRepository.verifyCertificate(q);
    if (!certificate) {
      return sendError(res, 404, 'NOT_FOUND', 'No issued certificate matches that code.');
    }
    return sendSuccess(res, 200, { certificate });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listCollections,
  getCollection,
  putCollection,
  postMentorshipMessage,
  listApplications,
  getApplication,
  createApplication,
  updateApplication,
  verifyCertificate,
};