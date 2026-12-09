const jwt = require('jsonwebtoken');
const env = require('../../setup/env');

const LMS_ISSUER = 'aairi-lms';
const LMS_TTL = '7d';

function signLmsToken(userId, role) {
  return jwt.sign({ sub: String(userId), role, typ: 'lms-access' }, env.jwtAccessSecret, {
    expiresIn: LMS_TTL,
    issuer: LMS_ISSUER,
  });
}

function verifyLmsToken(token) {
  return jwt.verify(token, env.jwtAccessSecret, { issuer: LMS_ISSUER });
}

module.exports = {
  signLmsToken,
  verifyLmsToken,
};