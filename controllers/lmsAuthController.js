const argon2 = require('argon2');
const crypto = require('crypto');
const lmsUserRepository = require('../repositories/lmsUserRepository');
const { signLmsToken } = require('../services/lms/tokenService');
const { sendSuccess, sendError } = require('../utils/response');
function publicUser(user) {
  const { passwordHash, status, ...publicFields } = user;
  return publicFields;
}

async function login(req, res, next) {
  try {
    const { email, password, role } = req.validatedBody;
    const user = await lmsUserRepository.findByEmail(email);
    if (!user) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    if (role && user.role !== role) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    const token = signLmsToken(user.id, user.role);
    return sendSuccess(res, 200, { token, user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
}

async function register(req, res, next) {
  try {
    const { name, email, password } = req.validatedBody;
    const existing = await lmsUserRepository.findByEmail(email);
    if (existing) {
      return sendError(res, 409, 'EMAIL_IN_USE', 'An account with this email already exists.');
    }
    const id = `applicant-${crypto.randomBytes(4).toString('hex')}`;
    const passwordHash = await argon2.hash(password);
    const user = await lmsUserRepository.create({
      id,
      email,
      passwordHash,
      fullName: name,
      role: 'applicant',
    });
    const token = signLmsToken(user.id, user.role);
    return sendSuccess(res, 201, { token, user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    return sendSuccess(res, 200, { user: publicUser(req.lmsUser) });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    return sendSuccess(res, 200, { ok: true });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  login,
  register,
  me,
  logout,
};