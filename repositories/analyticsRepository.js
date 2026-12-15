const { execute } = require('../setup/db');

function parseJson(value, fallback = null) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

async function getPrivacySettings(property) {
  const [rows] = await execute('SELECT * FROM analytics_privacy_settings WHERE property = ? LIMIT 1', [property]);
  const row = rows[0];
  if (!row) return null;
  return {
    property: row.property,
    bannerTitle: row.banner_title,
    bannerBody: row.banner_body,
    privacyUrl: row.privacy_url,
    cookieUrl: row.cookie_url,
    retentionDays: Number(row.retention_days) || 365,
    categories: parseJson(row.categories_json, {}),
    updatedAt: row.updated_at,
  };
}

async function upsertPrivacySettings(property, data, updatedBy) {
  await execute(
    `INSERT INTO analytics_privacy_settings
      (property, banner_title, banner_body, privacy_url, cookie_url, retention_days, categories_json, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
      banner_title = VALUES(banner_title),
      banner_body = VALUES(banner_body),
      privacy_url = VALUES(privacy_url),
      cookie_url = VALUES(cookie_url),
      retention_days = VALUES(retention_days),
      categories_json = VALUES(categories_json),
      updated_by = VALUES(updated_by)`,
    [
      property,
      data.bannerTitle,
      data.bannerBody,
      data.privacyUrl,
      data.cookieUrl,
      data.retentionDays || 365,
      JSON.stringify(data.categories || {}),
      updatedBy || null,
    ]
  );
  return getPrivacySettings(property);
}

async function findVisitor(property, visitorHash) {
  const [rows] = await execute(
    'SELECT * FROM analytics_visitors WHERE property = ? AND visitor_hash = ? LIMIT 1',
    [property, visitorHash]
  );
  return rows[0] || null;
}

async function upsertVisitor(property, visitorHash, at) {
  const existing = await findVisitor(property, visitorHash);
  if (!existing) {
    const [result] = await execute(
      `INSERT INTO analytics_visitors (property, visitor_hash, first_seen_at, last_seen_at, is_returning)
       VALUES (?, ?, ?, ?, 0)`,
      [property, visitorHash, at, at]
    );
    return { id: result.insertId, isNew: true, isReturning: false };
  }
  const returning = 1;
  await execute(
    'UPDATE analytics_visitors SET last_seen_at = ?, is_returning = ? WHERE id = ?',
    [at, returning, existing.id]
  );
  return { id: existing.id, isNew: false, isReturning: true };
}

async function findSession(property, sessionHash) {
  const [rows] = await execute(
    'SELECT * FROM analytics_sessions WHERE property = ? AND session_hash = ? LIMIT 1',
    [property, sessionHash]
  );
  return rows[0] || null;
}

async function createSession(data) {
  const [result] = await execute(
    `INSERT INTO analytics_sessions (
      property, visitor_id, session_hash, started_at, last_activity_at, entry_path, exit_path,
      page_count, duration_ms, bounced, referrer, traffic_source, source_platform,
      utm_source, utm_medium, utm_campaign, device, browser, os, country, city
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.property,
      data.visitorId,
      data.sessionHash,
      data.at,
      data.at,
      data.entryPath,
      data.entryPath,
      data.referrer || null,
      data.trafficSource || 'direct',
      data.sourcePlatform || null,
      data.utmSource || null,
      data.utmMedium || null,
      data.utmCampaign || null,
      data.device || 'desktop',
      data.browser || null,
      data.os || null,
      data.country || null,
      data.city || null,
    ]
  );
  return result.insertId;
}

async function touchSession(id, { at, path, durationMs, pageView }) {
  if (pageView) {
    await execute(
      `UPDATE analytics_sessions
       SET last_activity_at = ?, exit_path = ?, page_count = page_count + 1,
           bounced = IF(page_count + 1 > 1, 0, bounced),
           duration_ms = duration_ms + ?
       WHERE id = ?`,
      [at, path || null, durationMs || 0, id]
    );
  } else {
    await execute(
      `UPDATE analytics_sessions
       SET last_activity_at = ?, duration_ms = duration_ms + ?,
           exit_path = COALESCE(?, exit_path)
       WHERE id = ?`,
      [at, durationMs || 0, path || null, id]
    );
  }
}

async function insertEvent(data) {
  const [result] = await execute(
    `INSERT INTO analytics_events
      (property, visitor_id, session_id, event_type, path, title, content_id, duration_ms, metadata_json, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.property,
      data.visitorId,
      data.sessionId,
      data.eventType,
      data.path || null,
      data.title || null,
      data.contentId || null,
      data.durationMs || null,
      data.metadata ? JSON.stringify(data.metadata) : null,
      data.at,
    ]
  );
  return result.insertId;
}

async function recentEvent({ property, visitorId, eventType, path, contentId, since }) {
  const clauses = ['property = ?', 'visitor_id = ?', 'event_type = ?', 'occurred_at >= ?'];
  const params = [property, visitorId, eventType, since];
  if (path) {
    clauses.push('path = ?');
    params.push(path);
  }
  if (contentId) {
    clauses.push('content_id = ?');
    params.push(contentId);
  }
  const [rows] = await execute(
    `SELECT id FROM analytics_events WHERE ${clauses.join(' AND ')} LIMIT 1`,
    params
  );
  return Boolean(rows[0]);
}

async function bumpDailySummary(property, day, fields) {
  await execute(
    `INSERT INTO analytics_daily_summary (
      property, day, visitors, new_visitors, returning_visitors, sessions, page_views,
      bounced_sessions, duration_ms, content_views, likes, downloads
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      visitors = visitors + VALUES(visitors),
      new_visitors = new_visitors + VALUES(new_visitors),
      returning_visitors = returning_visitors + VALUES(returning_visitors),
      sessions = sessions + VALUES(sessions),
      page_views = page_views + VALUES(page_views),
      duration_ms = duration_ms + VALUES(duration_ms),
      content_views = content_views + VALUES(content_views),
      likes = likes + VALUES(likes),
      downloads = downloads + VALUES(downloads)`,
    [
      property,
      day,
      fields.visitors || 0,
      fields.newVisitors || 0,
      fields.returningVisitors || 0,
      fields.sessions || 0,
      fields.pageViews || 0,
      fields.durationMs || 0,
      fields.contentViews || 0,
      fields.likes || 0,
      fields.downloads || 0,
    ]
  );
}

async function bumpPageDaily(property, day, path, fields) {
  const truncated = String(path || '/').slice(0, 500);
  await execute(
    `INSERT INTO analytics_page_daily
      (property, day, path, title, views, unique_views, entries, exits, duration_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
      title = COALESCE(VALUES(title), title),
      views = views + VALUES(views),
      unique_views = unique_views + VALUES(unique_views),
      entries = entries + VALUES(entries),
      exits = exits + VALUES(exits),
      duration_ms = duration_ms + VALUES(duration_ms)`,
    [
      property,
      day,
      truncated,
      fields.title || null,
      fields.views || 0,
      fields.uniqueViews || 0,
      fields.entries || 0,
      fields.exits || 0,
      fields.durationMs || 0,
    ]
  );
}

async function bumpContentStats(property, contentId, fields) {
  await execute(
    `INSERT INTO analytics_content_stats
      (property, content_id, views, unique_views, likes, downloads, duration_ms, last_activity_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
      views = views + VALUES(views),
      unique_views = unique_views + VALUES(unique_views),
      likes = likes + VALUES(likes),
      downloads = downloads + VALUES(downloads),
      duration_ms = duration_ms + VALUES(duration_ms),
      last_activity_at = VALUES(last_activity_at)`,
    [
      property,
      contentId,
      fields.views || 0,
      fields.uniqueViews || 0,
      fields.likes || 0,
      fields.downloads || 0,
      fields.durationMs || 0,
      fields.at || new Date(),
    ]
  );
}

async function addLike(property, contentId, visitorHash) {
  try {
    await execute(
      'INSERT INTO analytics_content_likes (property, content_id, visitor_hash) VALUES (?, ?, ?)',
      [property, contentId, visitorHash]
    );
    return true;
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') return false;
    throw err;
  }
}

async function removeLike(property, contentId, visitorHash) {
  const [result] = await execute(
    'DELETE FROM analytics_content_likes WHERE property = ? AND content_id = ? AND visitor_hash = ?',
    [property, contentId, visitorHash]
  );
  return result.affectedRows > 0;
}

async function hasLike(property, contentId, visitorHash) {
  const [rows] = await execute(
    'SELECT id FROM analytics_content_likes WHERE property = ? AND content_id = ? AND visitor_hash = ? LIMIT 1',
    [property, contentId, visitorHash]
  );
  return Boolean(rows[0]);
}

async function countLikes(property, contentId) {
  const [rows] = await execute(
    'SELECT COUNT(*) AS total FROM analytics_content_likes WHERE property = ? AND content_id = ?',
    [property, contentId]
  );
  return Number(rows[0].total);
}

async function addDownload(property, contentId, visitorHash) {
  await execute(
    'INSERT INTO analytics_media_downloads (property, content_id, visitor_hash) VALUES (?, ?, ?)',
    [property, contentId, visitorHash]
  );
}

async function recentDownload(property, contentId, visitorHash, since) {
  const [rows] = await execute(
    `SELECT id FROM analytics_media_downloads
     WHERE property = ? AND content_id = ? AND visitor_hash = ? AND downloaded_at >= ?
     LIMIT 1`,
    [property, contentId, visitorHash, since]
  );
  return Boolean(rows[0]);
}

async function upsertConsent(data) {
  await execute(
    `INSERT INTO analytics_consents
      (property, visitor_hash, choice, analytics, functional, marketing)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
      choice = VALUES(choice),
      analytics = VALUES(analytics),
      functional = VALUES(functional),
      marketing = VALUES(marketing)`,
    [data.property, data.visitorHash, data.choice, data.analytics ? 1 : 0, data.functional ? 1 : 0, data.marketing ? 1 : 0]
  );
}

function inList(properties) {
  return properties.map(() => '?').join(',');
}

async function sessionAggregates(properties, from, to) {
  const [rows] = await execute(
    `SELECT
      COUNT(*) AS sessions,
      SUM(bounced) AS bounced_sessions,
      COALESCE(AVG(duration_ms), 0) AS avg_duration_ms,
      COALESCE(AVG(page_count), 0) AS avg_pages,
      COUNT(DISTINCT visitor_id) AS unique_visitors
     FROM analytics_sessions
     WHERE property IN (${inList(properties)}) AND started_at BETWEEN ? AND ?`,
    [...properties, from, `${to} 23:59:59.999`]
  );
  return rows[0];
}

async function rangeSummary(properties, from, to) {
  const [rows] = await execute(
    `SELECT
      COALESCE(SUM(visitors), 0) AS visitors,
      COALESCE(SUM(new_visitors), 0) AS new_visitors,
      COALESCE(SUM(returning_visitors), 0) AS returning_visitors,
      COALESCE(SUM(sessions), 0) AS sessions,
      COALESCE(SUM(page_views), 0) AS page_views,
      COALESCE(SUM(bounced_sessions), 0) AS bounced_sessions,
      COALESCE(SUM(duration_ms), 0) AS duration_ms,
      COALESCE(SUM(content_views), 0) AS content_views,
      COALESCE(SUM(likes), 0) AS likes,
      COALESCE(SUM(downloads), 0) AS downloads
     FROM analytics_daily_summary
     WHERE property IN (${inList(properties)}) AND day BETWEEN ? AND ?`,
    [...properties, from, to]
  );
  return rows[0];
}

async function trafficSeries(properties, from, to) {
  const [rows] = await execute(
    `SELECT day,
      SUM(visitors) AS visitors,
      SUM(new_visitors) AS unique_visitors,
      SUM(page_views) AS page_views,
      SUM(sessions) AS sessions
     FROM analytics_daily_summary
     WHERE property IN (${inList(properties)}) AND day BETWEEN ? AND ?
     GROUP BY day
     ORDER BY day ASC`,
    [...properties, from, to]
  );
  return rows;
}

async function pageStats(properties, from, to, sort = 'views') {
  const order =
    sort === 'time'
      ? 'duration_ms / GREATEST(views, 1) DESC'
      : sort === 'engagement'
        ? '(unique_views + entries) DESC'
        : 'views DESC';
  const [rows] = await execute(
    `SELECT path, MAX(title) AS title,
      SUM(views) AS views,
      SUM(unique_views) AS unique_views,
      SUM(entries) AS entries,
      SUM(exits) AS exits,
      SUM(duration_ms) AS duration_ms
     FROM analytics_page_daily
     WHERE property IN (${inList(properties)}) AND day BETWEEN ? AND ?
     GROUP BY path
     ORDER BY ${order}
     LIMIT 50`,
    [...properties, from, to]
  );
  return rows;
}

async function sourceStats(properties, from, to) {
  const [rows] = await execute(
    `SELECT traffic_source AS source, source_platform AS platform, COUNT(*) AS sessions
     FROM analytics_sessions
     WHERE property IN (${inList(properties)}) AND started_at BETWEEN ? AND ?
     GROUP BY traffic_source, source_platform
     ORDER BY sessions DESC`,
    [...properties, from, `${to} 23:59:59.999`]
  );
  return rows;
}

async function audienceStats(properties, from, to) {
  const params = [...properties, from, `${to} 23:59:59.999`];
  const where = `property IN (${inList(properties)}) AND started_at BETWEEN ? AND ?`;
  const [devices] = await execute(
    `SELECT device AS label, COUNT(*) AS total FROM analytics_sessions WHERE ${where} GROUP BY device ORDER BY total DESC`,
    params
  );
  const [browsers] = await execute(
    `SELECT COALESCE(browser, 'Unknown') AS label, COUNT(*) AS total FROM analytics_sessions WHERE ${where} GROUP BY browser ORDER BY total DESC LIMIT 12`,
    params
  );
  const [os] = await execute(
    `SELECT COALESCE(os, 'Unknown') AS label, COUNT(*) AS total FROM analytics_sessions WHERE ${where} GROUP BY os ORDER BY total DESC LIMIT 12`,
    params
  );
  const [countries] = await execute(
    `SELECT COALESCE(country, 'Unknown') AS label, COUNT(*) AS total FROM analytics_sessions WHERE ${where} GROUP BY country ORDER BY total DESC LIMIT 20`,
    params
  );
  return { devices, browsers, os, countries };
}

async function realtime(properties) {
  const [active] = await execute(
    `SELECT COUNT(*) AS total FROM analytics_sessions
     WHERE property IN (${inList(properties)}) AND last_activity_at >= (UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE)`,
    properties
  );
  const [pages] = await execute(
    `SELECT exit_path AS path, COUNT(*) AS visitors
     FROM analytics_sessions
     WHERE property IN (${inList(properties)}) AND last_activity_at >= (UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE)
     GROUP BY exit_path
     ORDER BY visitors DESC
     LIMIT 12`,
    properties
  );
  const [devices] = await execute(
    `SELECT device AS label, COUNT(*) AS total
     FROM analytics_sessions
     WHERE property IN (${inList(properties)}) AND last_activity_at >= (UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE)
     GROUP BY device`,
    properties
  );
  const [recent] = await execute(
    `SELECT event_type, path, title, occurred_at
     FROM analytics_events
     WHERE property IN (${inList(properties)}) AND occurred_at >= (UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE)
     ORDER BY occurred_at DESC
     LIMIT 20`,
    properties
  );
  return { active: Number(active[0].total), pages, devices, recent };
}

async function contentStats(properties, from, to) {
  const [rows] = await execute(
    `SELECT s.property, s.content_id, s.views, s.unique_views, s.likes, s.downloads, s.duration_ms, s.last_activity_at,
            c.title, c.content_type, c.status, c.published_at, c.slug
     FROM analytics_content_stats s
     LEFT JOIN aairi_contents c ON c.id = s.content_id
     WHERE s.property IN (${inList(properties)})
     ORDER BY s.views DESC
     LIMIT 100`,
    properties
  );
  return rows;
}

async function contentDetail(property, contentId, from, to) {
  const [stats] = await execute(
    'SELECT * FROM analytics_content_stats WHERE property = ? AND content_id = ? LIMIT 1',
    [property, contentId]
  );
  const [series] = await execute(
    `SELECT DATE(occurred_at) AS day,
      SUM(event_type = 'content_view') AS views,
      SUM(event_type IN ('content_like', 'content_unlike')) AS likes,
      SUM(event_type = 'media_download') AS downloads
     FROM analytics_events
     WHERE property = ? AND content_id = ? AND occurred_at BETWEEN ? AND ?
     GROUP BY DATE(occurred_at)
     ORDER BY day ASC`,
    [property, contentId, from, `${to} 23:59:59.999`]
  );
  return { stats: stats[0] || null, series };
}

async function consentStats(property) {
  const [totals] = await execute(
    `SELECT
      COUNT(*) AS total,
      SUM(choice = 'all') AS accepted_all,
      SUM(choice = 'necessary') AS declined,
      SUM(choice = 'custom') AS custom,
      SUM(analytics = 1) AS analytics_on,
      SUM(functional = 1) AS functional_on,
      SUM(marketing = 1) AS marketing_on
     FROM analytics_consents
     WHERE property = ?`,
    [property]
  );
  const [recent] = await execute(
    `SELECT choice, analytics, functional, marketing, updated_at
     FROM analytics_consents
     WHERE property = ?
     ORDER BY updated_at DESC
     LIMIT 25`,
    [property]
  );
  return { totals: totals[0], recent };
}

async function propertyTotals() {
  const [rows] = await execute(
    `SELECT property,
      COALESCE(SUM(visitors), 0) AS visitors,
      COALESCE(SUM(page_views), 0) AS page_views,
      COALESCE(SUM(sessions), 0) AS sessions
     FROM analytics_daily_summary
     GROUP BY property`
  );
  return rows;
}

async function purgeOldEvents(days) {
  const retain = Math.max(30, Number(days) || 365);
  await execute('DELETE FROM analytics_events WHERE occurred_at < (UTC_TIMESTAMP(3) - INTERVAL ? DAY)', [retain]);
}

module.exports = {
  getPrivacySettings,
  upsertPrivacySettings,
  findVisitor,
  upsertVisitor,
  findSession,
  createSession,
  touchSession,
  insertEvent,
  recentEvent,
  bumpDailySummary,
  bumpPageDaily,
  bumpContentStats,
  addLike,
  removeLike,
  hasLike,
  countLikes,
  addDownload,
  recentDownload,
  upsertConsent,
  sessionAggregates,
  rangeSummary,
  trafficSeries,
  pageStats,
  sourceStats,
  audienceStats,
  realtime,
  contentStats,
  contentDetail,
  consentStats,
  propertyTotals,
  purgeOldEvents,
};
