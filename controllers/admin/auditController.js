const adminAuditRepository = require('../../repositories/admin/adminAuditRepository');
const { sendSuccess } = require('../../utils/response');

async function listAuditLogs(req, res, next) {
  try {
    const result = await adminAuditRepository.list(req.query);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listAuditLogs,
};
