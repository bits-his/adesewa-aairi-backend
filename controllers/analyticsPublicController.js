const analyticsService = require('../services/analytics/analyticsService');
const { sendSuccess, sendError } = require('../utils/response');

function handle(err, res, next) {
  if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
  return next(err);
}

function countryFrom(req) {
  return req.get('cf-ipcountry') || req.get('x-vercel-ip-country') || req.get('x-country-code') || null;
}

async function track(req, res, next) {
  try {
    const result = await analyticsService.track(req.body, {
      userAgent: req.get('user-agent') || '',
      referrer: req.get('referer') || '',
      country: countryFrom(req),
    });
    return sendSuccess(res, 202, result);
  } catch (err) {
    return handle(err, res, next);
  }
}

async function consent(req, res, next) {
  try {
    return sendSuccess(res, 200, await analyticsService.saveConsent(req.body));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function privacyConfig(req, res, next) {
  try {
    const property = String(req.query.property || 'aairi');
    return sendSuccess(res, 200, { settings: await analyticsService.privacyPublic(property) });
  } catch (err) {
    return handle(err, res, next);
  }
}

async function like(req, res, next) {
  try {
    const property = String(req.body.property || req.query.property || 'aairi');
    const visitorId = String(req.body.visitorId || '');
    const data = await analyticsService.like(property, Number(req.params.id), visitorId, true);
    return sendSuccess(res, 200, data);
  } catch (err) {
    return handle(err, res, next);
  }
}

async function unlike(req, res, next) {
  try {
    const property = String(req.body.property || req.query.property || 'aairi');
    const visitorId = String(req.body.visitorId || req.query.visitorId || '');
    const data = await analyticsService.like(property, Number(req.params.id), visitorId, false);
    return sendSuccess(res, 200, data);
  } catch (err) {
    return handle(err, res, next);
  }
}

async function engagement(req, res, next) {
  try {
    const property = String(req.query.property || 'aairi');
    const visitorId = String(req.query.visitorId || '');
    return sendSuccess(res, 200, await analyticsService.engagement(property, Number(req.params.id), visitorId));
  } catch (err) {
    return handle(err, res, next);
  }
}

async function download(req, res, next) {
  try {
    const property = String(req.body.property || 'aairi');
    const visitorId = String(req.body.visitorId || '');
    return sendSuccess(res, 200, await analyticsService.recordDownload(property, Number(req.params.id), visitorId));
  } catch (err) {
    return handle(err, res, next);
  }
}

module.exports = { track, consent, privacyConfig, like, unlike, engagement, download };
