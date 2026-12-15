const db = require('../setup/db');
const mailService = require('../services/mailService');
const { sendSuccess, sendError } = require('../utils/response');

function applyNoStore(res) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
}

async function getHealth(req, res) {
  applyNoStore(res);
  const connected = await db.isDbConnected(3000);
  if (!connected) {
    return sendError(res, 503, 'DB_UNAVAILABLE', 'Database is not connected.');
  }

  return sendSuccess(res, 200, {
    status: 'ready',
    database: 'connected',
    mail: mailService.getPublicStatus(),
    timestamp: new Date().toISOString(),
  });
}

module.exports = {
  getHealth,
};
