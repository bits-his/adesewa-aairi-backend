const analyticsService = require('../../services/analytics/analyticsService');
const { sendSuccess, sendError } = require('../../utils/response');

function handle(err, res, next) {
  if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
  return next(err);
}

async function overview(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.overview(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function traffic(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.traffic(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function pages(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.pages(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function sources(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.sources(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function audience(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.audience(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function realtime(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.realtime(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function content(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.content(req.admin, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function contentOne(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.contentOne(req.admin, req.params.id, req.query));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function combined(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.combined(req.admin));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function privacy(req, res, next) {
  try {
    const property = String(req.query.property || 'aairi');
    return sendSuccess(res, 200, await analyticsService.privacyAdmin(req.admin, property));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function updatePrivacy(req, res, next) {
  try {
    const property = String(req.body.property || req.query.property || 'aairi');
    return sendSuccess(res, 200, { settings: await analyticsService.updatePrivacy(req.admin, property, req.body) });
  } catch (err) {
    return handle(err, res, next);
  }
}

async function exportReport(req, res, next) {
  try {
    const file = await analyticsService.exportReport(req.admin, req.query);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    return res.status(200).send(file.body);
  } catch (err) {
    return handle(err, res, next);
  }
}

module.exports = {
  overview,
  traffic,
  pages,
  sources,
  audience,
  realtime,
  content,
  contentOne,
  combined,
  privacy,
  updatePrivacy,
  exportReport,
};
