const partnerService = require('../services/partnerService');
const { sendSuccess } = require('../utils/response');

async function listDirectory(req, res, next) {
  try {
    return sendSuccess(res, 200, { items: await partnerService.listDirectory() });
  } catch (err) {
    return next(err);
  }
}

async function listAbout(req, res, next) {
  try {
    return sendSuccess(res, 200, { items: await partnerService.listAbout() });
  } catch (err) {
    return next(err);
  }
}

async function catalog(req, res, next) {
  try {
    return sendSuccess(res, 200, await partnerService.listCatalog());
  } catch (err) {
    return next(err);
  }
}

module.exports = { listDirectory, listAbout, catalog };
