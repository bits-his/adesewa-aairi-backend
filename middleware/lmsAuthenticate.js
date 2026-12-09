const { verifyLmsToken } = require('../services/lms/tokenService');
const lmsUserRepository = require('../repositories/lmsUserRepository');
const { sendError } = require('../utils/response');

async function lmsAuthenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) {
      return sendError(res, 401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    let payload;
    try {
      payload = verifyLmsToken(match[1]);
    } catch {
      return sendError(res, 401, 'SESSION_EXPIRED', 'Session expired.');
    }

    const user = await lmsUserRepository.findById(payload.sub);
    if (!user || user.status !== 'active') {
      return sendError(res, 401, 'SESSION_EXPIRED', 'Session expired.');
    }

    req.lmsUser = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

function lmsRequireRole(...roles) {
  const allowed = new Set(roles);
  return (req, res, next) => {
    if (!req.lmsUser || !allowed.has(req.lmsUser.role)) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission for this action.');
    }
    return next();
  };
}

module.exports = {
  lmsAuthenticate,
  lmsRequireRole,
};