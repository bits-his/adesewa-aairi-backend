const crypto = require('crypto');
const { z } = require('zod');
const repo = require('../../repositories/analyticsRepository');
const env = require('../../setup/env');

const PROPERTIES = ['aairi', 'acl'];
const EVENT_TYPES = [
  'page_view',
  'page_ping',
  'session_start',
  'session_end',
  'content_view',
  'content_like',
  'content_unlike',
  'media_download',
  'outbound_click',
  'registration_start',
  'registration_complete',
];

const BOT_UA =
  /bot|crawler|spider|crawling|preview|facebookexternalhit|pingdom|slurp|duckduckbot|bingpreview|ahrefs|semrush|python-requests|curl|wget|headless/i;

function fail(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function pepper() {
  return env.jwtAccessSecret || 'aairi-analytics-dev-pepper';
}

function hashId(property, value) {
  return crypto.createHash('sha256').update(`${property}:${value}:${pepper()}`).digest('hex');
}

function utcDay(date = new Date()) {
  return new Date(date).toISOString().slice(0, 10);
}

function parseUa(ua = '') {
  const value = String(ua || '');
  let device = 'desktop';
  if (/iPad|Tablet|PlayBook/i.test(value)) device = 'tablet';
  else if (/Mobi|Android|iPhone|webOS|BlackBerry/i.test(value)) device = 'mobile';
  let browser = 'Other';
  if (/Edg\//i.test(value)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(value)) browser = 'Opera';
  else if (/Chrome\//i.test(value) && !/Edg\//i.test(value)) browser = 'Chrome';
  else if (/Safari\//i.test(value) && !/Chrome\//i.test(value)) browser = 'Safari';
  else if (/Firefox\//i.test(value)) browser = 'Firefox';
  let os = 'Other';
  if (/Windows/i.test(value)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(value)) os = 'macOS';
  else if (/Android/i.test(value)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(value)) os = 'iOS';
  else if (/Linux/i.test(value)) os = 'Linux';
  return { device, browser, os };
}

function classifySource({ referrer, utmSource, utmMedium }) {
  const medium = String(utmMedium || '').toLowerCase();
  const source = String(utmSource || '').toLowerCase();
  const ref = String(referrer || '').toLowerCase();
  const platformFrom = (value) => {
    if (/facebook|fb\./i.test(value)) return 'Facebook';
    if (/instagram/i.test(value)) return 'Instagram';
    if (/tiktok/i.test(value)) return 'TikTok';
    if (/linkedin/i.test(value)) return 'LinkedIn';
    if (/twitter|x\.com|t\.co/i.test(value)) return 'X';
    if (/youtube/i.test(value)) return 'YouTube';
    if (/whatsapp/i.test(value)) return 'WhatsApp';
    if (/google/i.test(value)) return 'Google';
    if (/bing/i.test(value)) return 'Bing';
    return null;
  };
  if (medium === 'cpc' || medium === 'ppc' || medium === 'paid' || source.includes('ads')) {
    return { trafficSource: 'paid', sourcePlatform: platformFrom(source || ref) };
  }
  if (medium === 'email' || source === 'newsletter' || source === 'email') {
    return { trafficSource: 'email', sourcePlatform: source || 'Email' };
  }
  if (
    medium === 'social' ||
    /facebook|instagram|tiktok|linkedin|twitter|t\.co|youtube|whatsapp/.test(`${source} ${ref}`)
  ) {
    return { trafficSource: 'social', sourcePlatform: platformFrom(`${source} ${ref}`) || source || 'Social' };
  }
  if (/google\.|bing\.|yahoo\.|duckduckgo\./.test(ref) && !utmMedium) {
    return { trafficSource: 'organic', sourcePlatform: platformFrom(ref) || 'Search' };
  }
  if (ref) {
    let host = null;
    try {
      host = new URL(referrer).hostname.replace(/^www\./, '');
    } catch {
      host = ref.slice(0, 80);
    }
    return { trafficSource: 'referral', sourcePlatform: host };
  }
  return { trafficSource: 'direct', sourcePlatform: null };
}

function allowedProperties(admin) {
  const perms = admin.permissions || [];
  const list = [];
  if (perms.includes('analytics.property.aairi')) list.push('aairi');
  if (perms.includes('analytics.property.acl')) list.push('acl');
  if (perms.includes('analytics.read') && list.length === 0 && perms.includes('settings.manage')) {
    list.push('aairi', 'acl');
  }
  return list;
}

function resolveProperties(admin, requested) {
  const allowed = allowedProperties(admin);
  if (!allowed.length) throw fail(403, 'FORBIDDEN', 'You do not have access to analytics.');
  if (!requested || requested === 'combined') return allowed;
  if (!PROPERTIES.includes(requested) || !allowed.includes(requested)) {
    throw fail(403, 'FORBIDDEN', 'You cannot view this analytics property.');
  }
  return [requested];
}

function pctChange(current, previous) {
  const a = Number(current) || 0;
  const b = Number(previous) || 0;
  if (b === 0) return a === 0 ? 0 : 100;
  return Math.round(((a - b) / b) * 1000) / 10;
}

function metricCard(label, current, previous, format = 'number') {
  return {
    label,
    value: current,
    previous,
    changePct: pctChange(current, previous),
    trend: current === previous ? 'flat' : current > previous ? 'up' : 'down',
    format,
  };
}

const trackSchema = z.object({
  property: z.enum(['aairi', 'acl']),
  visitorId: z.string().trim().min(8).max(80),
  sessionId: z.string().trim().min(8).max(80),
  consent: z
    .object({
      analytics: z.boolean().optional(),
      functional: z.boolean().optional(),
      marketing: z.boolean().optional(),
    })
    .optional(),
  events: z
    .array(
      z.object({
        type: z.string().refine((value) => EVENT_TYPES.includes(value)),
        path: z.string().trim().max(500).optional(),
        title: z.string().trim().max(255).optional(),
        contentId: z.coerce.number().int().positive().optional(),
        durationMs: z.coerce.number().int().min(0).max(3_600_000).optional(),
        referrer: z.string().trim().max(500).optional().or(z.literal('')),
        utmSource: z.string().trim().max(120).optional().or(z.literal('')),
        utmMedium: z.string().trim().max(120).optional().or(z.literal('')),
        utmCampaign: z.string().trim().max(180).optional().or(z.literal('')),
        occurredAt: z.string().optional(),
      })
    )
    .min(1)
    .max(20),
});

function isBot(ua) {
  return !ua || BOT_UA.test(ua);
}

async function track(body, meta) {
  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) throw fail(422, 'VALIDATION_ERROR', 'Invalid analytics payload.');
  const data = parsed.data;
  if (isBot(meta.userAgent)) return { recorded: 0, ignored: 'bot' };
  if (!data.consent?.analytics) return { recorded: 0, ignored: 'no_consent' };

  const ua = parseUa(meta.userAgent);
  const visitorHash = hashId(data.property, data.visitorId);
  const sessionHash = hashId(data.property, data.sessionId);
  let recorded = 0;

  for (const event of data.events) {
    const at = event.occurredAt ? new Date(event.occurredAt) : new Date();
    if (Number.isNaN(at.getTime())) continue;
    const day = utcDay(at);
    const path = event.path || '/';
    const existingVisitor = await repo.findVisitor(data.property, visitorHash);
    const firstVisitToday =
      !existingVisitor || utcDay(existingVisitor.last_seen_at) !== day;
    const visitor = await repo.upsertVisitor(data.property, visitorHash, at);

    let session = await repo.findSession(data.property, sessionHash);
    const isNewSession = !session;
    if (!session) {
      const first = data.events.find((item) => item.path) || event;
      const source = classifySource({
        referrer: first.referrer || meta.referrer,
        utmSource: first.utmSource,
        utmMedium: first.utmMedium,
        utmCampaign: first.utmCampaign,
      });
      const sessionId = await repo.createSession({
        property: data.property,
        visitorId: visitor.id,
        sessionHash,
        at,
        entryPath: first.path || path,
        referrer: first.referrer || meta.referrer,
        utmSource: first.utmSource,
        utmMedium: first.utmMedium,
        utmCampaign: first.utmCampaign,
        country: meta.country,
        city: null,
        ...ua,
        ...source,
      });
      session = { id: sessionId, page_count: 0 };
      await repo.bumpDailySummary(data.property, day, {
        sessions: 1,
        visitors: firstVisitToday ? 1 : 0,
        newVisitors: visitor.isNew ? 1 : 0,
        returningVisitors: !visitor.isNew && firstVisitToday ? 1 : 0,
      });
      if (event.type !== 'session_start') {
        await repo.insertEvent({
          property: data.property,
          visitorId: visitor.id,
          sessionId: session.id,
          eventType: 'session_start',
          path,
          title: event.title,
          at,
        });
      }
    }

    const pageView = event.type === 'page_view';
    const uniqueWindow = new Date(at.getTime() - (pageView ? 30 * 60 * 1000 : 6 * 60 * 60 * 1000));
    const duplicate =
      (pageView || event.type === 'content_view') &&
      (await repo.recentEvent({
        property: data.property,
        visitorId: visitor.id,
        eventType: event.type,
        path: pageView ? path : undefined,
        contentId: event.contentId,
        since: uniqueWindow,
      }));

    await repo.touchSession(session.id, {
      at,
      path,
      durationMs: event.durationMs || 0,
      pageView: pageView && !duplicate,
    });

    await repo.insertEvent({
      property: data.property,
      visitorId: visitor.id,
      sessionId: session.id,
      eventType: event.type,
      path,
      title: event.title,
      contentId: event.contentId,
      durationMs: event.durationMs,
      at,
      metadata: event.utmCampaign ? { utmCampaign: event.utmCampaign } : null,
    });

    if (pageView && !duplicate) {
      const isEntry = isNewSession || Number(session.page_count) === 0;
      await repo.bumpPageDaily(data.property, day, path, {
        title: event.title,
        views: 1,
        uniqueViews: 1,
        entries: isEntry ? 1 : 0,
        durationMs: event.durationMs || 0,
      });
      await repo.bumpDailySummary(data.property, day, { pageViews: 1, durationMs: event.durationMs || 0 });
    } else if (pageView && duplicate) {
      await repo.bumpPageDaily(data.property, day, path, {
        title: event.title,
        views: 1,
        durationMs: event.durationMs || 0,
      });
      await repo.bumpDailySummary(data.property, day, { pageViews: 1, durationMs: event.durationMs || 0 });
    } else if (event.type === 'page_ping' && event.durationMs) {
      await repo.bumpPageDaily(data.property, day, path, { durationMs: event.durationMs });
      await repo.bumpDailySummary(data.property, day, { durationMs: event.durationMs });
    }

    if (event.type === 'content_view' && event.contentId) {
      await repo.bumpContentStats(data.property, event.contentId, {
        views: 1,
        uniqueViews: duplicate ? 0 : 1,
        durationMs: event.durationMs || 0,
        at,
      });
      await repo.bumpDailySummary(data.property, day, { contentViews: 1 });
    }
    if (event.type === 'media_download' && event.contentId) {
      const since = new Date(at.getTime() - 2 * 60 * 1000);
      const dupDownload = await repo.recentDownload(data.property, event.contentId, visitorHash, since);
      if (!dupDownload) {
        await repo.addDownload(data.property, event.contentId, visitorHash);
        await repo.bumpContentStats(data.property, event.contentId, { downloads: 1, at });
        await repo.bumpDailySummary(data.property, day, { downloads: 1 });
      }
    }
    recorded += 1;
  }

  if (Math.random() < 0.02) {
    const settings = await repo.getPrivacySettings(data.property);
    void repo.purgeOldEvents(settings?.retentionDays || 365);
  }
  return { recorded };
}

async function saveConsent(body) {
  const parsed = z
    .object({
      property: z.enum(['aairi', 'acl']),
      visitorId: z.string().trim().min(8).max(80),
      choice: z.enum(['all', 'custom', 'necessary']),
      analytics: z.boolean(),
      functional: z.boolean(),
      marketing: z.boolean(),
    })
    .safeParse(body);
  if (!parsed.success) throw fail(422, 'VALIDATION_ERROR', 'Invalid consent payload.');
  const data = parsed.data;
  if (data.choice === 'all') {
    data.analytics = true;
    data.functional = true;
    data.marketing = true;
  }
  if (data.choice === 'necessary') {
    data.analytics = false;
    data.functional = false;
    data.marketing = false;
  }
  await repo.upsertConsent({
    property: data.property,
    visitorHash: hashId(data.property, data.visitorId),
    choice: data.choice,
    analytics: data.analytics,
    functional: data.functional,
    marketing: data.marketing,
  });
  return { saved: true, choice: data.choice };
}

async function like(property, contentId, visitorId, on) {
  if (!PROPERTIES.includes(property)) throw fail(422, 'VALIDATION_ERROR', 'Unknown property.');
  const visitorHash = hashId(property, visitorId);
  const day = utcDay();
  if (on) {
    const added = await repo.addLike(property, contentId, visitorHash);
    if (added) {
      await repo.bumpContentStats(property, contentId, { likes: 1, at: new Date() });
      await repo.bumpDailySummary(property, day, { likes: 1 });
    }
  } else {
    const removed = await repo.removeLike(property, contentId, visitorHash);
    if (removed) {
      await repo.bumpContentStats(property, contentId, { likes: -1, at: new Date() });
      await repo.bumpDailySummary(property, day, { likes: -1 });
    }
  }
  return {
    likes: await repo.countLikes(property, contentId),
    liked: await repo.hasLike(property, contentId, visitorHash),
  };
}

async function engagement(property, contentId, visitorId) {
  const visitorHash = visitorId ? hashId(property, visitorId) : null;
  return {
    likes: await repo.countLikes(property, contentId),
    liked: visitorHash ? await repo.hasLike(property, contentId, visitorHash) : false,
  };
}

async function recordDownload(property, contentId, visitorId) {
  const visitorHash = hashId(property, visitorId);
  const since = new Date(Date.now() - 2 * 60 * 1000);
  if (await repo.recentDownload(property, contentId, visitorHash, since)) {
    return { recorded: false };
  }
  await repo.addDownload(property, contentId, visitorHash);
  await repo.bumpContentStats(property, contentId, { downloads: 1, at: new Date() });
  await repo.bumpDailySummary(property, utcDay(), { downloads: 1 });
  return { recorded: true };
}

function parseRange(query) {
  const preset = query.range || '30d';
  const today = utcDay();
  const to = query.to || today;
  const presets = {
    today: 0,
    yesterday: 1,
    '7d': 6,
    '30d': 29,
    '90d': 89,
    '12m': 364,
  };
  if (preset === 'yesterday') {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    const day = d.toISOString().slice(0, 10);
    return { from: day, to: day, preset, compareDays: 1 };
  }
  if (query.from && query.to) {
    return { from: query.from, to: query.to, preset: 'custom', compareDays: diffDays(query.from, query.to) + 1 };
  }
  const span = presets[preset] ?? 29;
  const fromDate = new Date(`${to}T00:00:00.000Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - span);
  return { from: fromDate.toISOString().slice(0, 10), to, preset, compareDays: span + 1 };
}

function diffDays(from, to) {
  return Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000);
}

function previousRange(range) {
  const days = range.compareDays || 30;
  const fromDate = new Date(`${range.from}T00:00:00.000Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - days);
  const toDate = new Date(`${range.from}T00:00:00.000Z`);
  toDate.setUTCDate(toDate.getUTCDate() - 1);
  return { from: fromDate.toISOString().slice(0, 10), to: toDate.toISOString().slice(0, 10) };
}

async function overview(admin, query) {
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  const prev = previousRange(range);
  const [current, previous, sessions, prevSessions, realtime] = await Promise.all([
    repo.rangeSummary(properties, range.from, range.to),
    repo.rangeSummary(properties, prev.from, prev.to),
    repo.sessionAggregates(properties, range.from, range.to),
    repo.sessionAggregates(properties, prev.from, prev.to),
    repo.realtime(properties),
  ]);
  const unique = Number(sessions.unique_visitors) || 0;
  const prevUnique = Number(prevSessions.unique_visitors) || 0;
  const bounce = Number(sessions.sessions)
    ? Math.round((Number(sessions.bounced_sessions) / Number(sessions.sessions)) * 1000) / 10
    : 0;
  const prevBounce = Number(prevSessions.sessions)
    ? Math.round((Number(prevSessions.bounced_sessions) / Number(prevSessions.sessions)) * 1000) / 10
    : 0;
  const engagementTotal =
    Number(current.content_views || 0) + Number(current.likes || 0) + Number(current.downloads || 0);
  const prevEngagement =
    Number(previous.content_views || 0) + Number(previous.likes || 0) + Number(previous.downloads || 0);

  return {
    properties,
    range,
    previousRange: prev,
    cards: [
      metricCard('Total visitors', Number(current.visitors || 0), Number(previous.visitors || 0)),
      metricCard('Unique visitors', unique, prevUnique),
      metricCard('Page views', Number(current.page_views || 0), Number(previous.page_views || 0)),
      metricCard('Active visitors', realtime.active, realtime.active, 'number'),
      metricCard('Returning visitors', Number(current.returning_visitors || 0), Number(previous.returning_visitors || 0)),
      metricCard('Avg. session duration', Math.round(Number(sessions.avg_duration_ms) || 0), Math.round(Number(prevSessions.avg_duration_ms) || 0), 'duration'),
      metricCard('Bounce rate', bounce, prevBounce, 'percent'),
      metricCard('Content engagement', engagementTotal, prevEngagement),
    ],
    sessions: {
      total: Number(sessions.sessions || 0),
      avgPages: Math.round((Number(sessions.avg_pages) || 0) * 10) / 10,
    },
    empty: Number(current.page_views || 0) === 0 && unique === 0,
  };
}

async function traffic(admin, query) {
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  return { range, series: await repo.trafficSeries(properties, range.from, range.to) };
}

async function pages(admin, query) {
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  const rows = await repo.pageStats(properties, range.from, range.to, query.sort);
  return {
    range,
    items: rows.map((row) => ({
      path: row.path,
      title: row.title || row.path,
      views: Number(row.views),
      uniqueViews: Number(row.unique_views),
      avgTimeMs: Number(row.views) ? Math.round(Number(row.duration_ms) / Number(row.views)) : 0,
      engagement: Number(row.unique_views) + Number(row.entries),
      entries: Number(row.entries),
      exits: Number(row.exits),
    })),
  };
}

async function sources(admin, query) {
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  const rows = await repo.sourceStats(properties, range.from, range.to);
  const grouped = {};
  for (const row of rows) {
    const key = row.source || 'other';
    grouped[key] = (grouped[key] || 0) + Number(row.sessions);
  }
  return { range, grouped, items: rows.map((row) => ({ ...row, sessions: Number(row.sessions) })) };
}

async function audience(admin, query) {
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  const data = await repo.audienceStats(properties, range.from, range.to);
  const map = (rows) => rows.map((row) => ({ label: row.label, total: Number(row.total) }));
  return {
    range,
    countries: map(data.countries),
    devices: map(data.devices),
    browsers: map(data.browsers),
    os: map(data.os),
  };
}

async function realtime(admin, query) {
  const properties = resolveProperties(admin, query.property);
  return repo.realtime(properties);
}

async function content(admin, query) {
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  const rows = await repo.contentStats(properties, range.from, range.to);
  return {
    range,
    items: rows.map((row) => ({
      id: Number(row.content_id),
      property: row.property,
      title: row.title || `Content #${row.content_id}`,
      slug: row.slug,
      contentType: row.content_type,
      status: row.status,
      publishedAt: row.published_at,
      views: Number(row.views),
      uniqueViews: Number(row.unique_views),
      likes: Number(row.likes),
      downloads: Number(row.downloads),
      avgTimeMs: Number(row.views) ? Math.round(Number(row.duration_ms) / Number(row.views)) : 0,
      lastActivityAt: row.last_activity_at,
    })),
  };
}

async function contentOne(admin, id, query) {
  const properties = resolveProperties(admin, query.property);
  const property = properties.includes(query.property) ? query.property : properties[0];
  const range = parseRange(query);
  return { range, ...(await repo.contentDetail(property, Number(id), range.from, range.to)) };
}

async function combined(admin) {
  if (allowedProperties(admin).length < 2) throw fail(403, 'FORBIDDEN', 'Combined analytics requires access to both properties.');
  const rows = await repo.propertyTotals();
  const by = Object.fromEntries(rows.map((row) => [row.property, row]));
  const aairi = by.aairi || { visitors: 0, page_views: 0, sessions: 0 };
  const acl = by.acl || { visitors: 0, page_views: 0, sessions: 0 };
  return {
    combined: {
      visitors: Number(aairi.visitors) + Number(acl.visitors),
      pageViews: Number(aairi.page_views) + Number(acl.page_views),
      sessions: Number(aairi.sessions) + Number(acl.sessions),
    },
    aairi: { visitors: Number(aairi.visitors), pageViews: Number(aairi.page_views), sessions: Number(aairi.sessions) },
    acl: { visitors: Number(acl.visitors), pageViews: Number(acl.page_views), sessions: Number(acl.sessions) },
  };
}

async function privacyPublic(property) {
  if (!PROPERTIES.includes(property)) throw fail(422, 'VALIDATION_ERROR', 'Unknown property.');
  return repo.getPrivacySettings(property);
}

async function privacyAdmin(admin, property) {
  resolveProperties(admin, property);
  const [settings, consents] = await Promise.all([repo.getPrivacySettings(property), repo.consentStats(property)]);
  const total = Number(consents.totals.total || 0);
  return {
    settings,
    consents: {
      total,
      acceptedAll: Number(consents.totals.accepted_all || 0),
      declined: Number(consents.totals.declined || 0),
      custom: Number(consents.totals.custom || 0),
      analyticsOn: Number(consents.totals.analytics_on || 0),
      functionalOn: Number(consents.totals.functional_on || 0),
      marketingOn: Number(consents.totals.marketing_on || 0),
      acceptRate: total ? Math.round((Number(consents.totals.accepted_all || 0) / total) * 1000) / 10 : 0,
      recent: consents.recent,
    },
  };
}

async function updatePrivacy(admin, property, body) {
  if (!(admin.permissions || []).includes('privacy.manage')) {
    throw fail(403, 'FORBIDDEN', 'You cannot change privacy settings.');
  }
  resolveProperties(admin, property);
  const parsed = z
    .object({
      bannerTitle: z.string().trim().min(4).max(180),
      bannerBody: z.string().trim().min(20).max(2000),
      privacyUrl: z.string().trim().min(1).max(400),
      cookieUrl: z.string().trim().min(1).max(400),
      retentionDays: z.coerce.number().int().min(30).max(1825),
    })
    .safeParse(body);
  if (!parsed.success) throw fail(422, 'VALIDATION_ERROR', 'Invalid privacy settings.');
  const current = await repo.getPrivacySettings(property);
  return repo.upsertPrivacySettings(
    property,
    { ...parsed.data, categories: current?.categories || {} },
    admin.id
  );
}

function formatDuration(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m ${s}s`;
}

async function exportReport(admin, query) {
  if (!(admin.permissions || []).includes('analytics.export')) {
    throw fail(403, 'FORBIDDEN', 'You cannot export analytics.');
  }
  const properties = resolveProperties(admin, query.property);
  const range = parseRange(query);
  const [summary, pagesData, trafficData] = await Promise.all([
    overview(admin, query),
    pages(admin, query),
    traffic(admin, query),
  ]);
  const format = query.format === 'pdf' ? 'pdf' : 'csv';
  if (format === 'csv') {
    const lines = [
      ['Metric', 'Value', 'Change %'].join(','),
      ...summary.cards.map((card) => [card.label, card.value, card.changePct].join(',')),
      '',
      ['Path', 'Views', 'Unique views', 'Avg time (ms)'].join(','),
      ...pagesData.items.map((item) =>
        [`"${item.path.replaceAll('"', '""')}"`, item.views, item.uniqueViews, item.avgTimeMs].join(',')
      ),
    ];
    return {
      filename: `analytics-${properties.join('-')}-${range.from}-to-${range.to}.csv`,
      mime: 'text/csv',
      body: lines.join('\n'),
    };
  }
  const text = [
    `Analytics report (${properties.join(', ').toUpperCase()})`,
    `Range: ${range.from} to ${range.to}`,
    '',
    ...summary.cards.map((card) => `${card.label}: ${card.format === 'duration' ? formatDuration(card.value) : card.value} (${card.changePct}%)`),
    '',
    'Top pages',
    ...pagesData.items.slice(0, 20).map((item) => `${item.path} — ${item.views} views`),
    '',
    'Daily traffic',
    ...trafficData.series.map((row) => `${row.day}: ${row.page_views} page views, ${row.visitors} visitors`),
  ].join('\n');
  return {
    filename: `analytics-${properties.join('-')}-${range.from}-to-${range.to}.pdf`,
    mime: 'application/pdf',
    body: buildPdf(text),
  };
}

function buildPdf(text) {
  const lines = text.split('\n').slice(0, 60);
  const escaped = lines.map((line, i) => {
    const safe = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const y = 800 - i * 14;
    return `BT /F1 10 Tf 40 ${y} Td (${safe}) Tj ET`;
  });
  const stream = escaped.join('\n');
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(stream)} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];
  let offset = 9;
  const offsets = [0];
  const chunks = ['%PDF-1.4\n'];
  objects.forEach((obj) => {
    offsets.push(offset);
    chunks.push(`${obj}\n`);
    offset += Buffer.byteLength(`${obj}\n`);
  });
  const xrefPos = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  chunks.push(xref);
  chunks.push(`trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
  return Buffer.concat(chunks.map((part) => Buffer.from(part)));
}

module.exports = {
  PROPERTIES,
  allowedProperties,
  resolveProperties,
  track,
  saveConsent,
  like,
  engagement,
  recordDownload,
  overview,
  traffic,
  pages,
  sources,
  audience,
  realtime,
  content,
  contentOne,
  combined,
  privacyPublic,
  privacyAdmin,
  updatePrivacy,
  exportReport,
  hashId,
};
