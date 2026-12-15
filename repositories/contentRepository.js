const { execute } = require('../setup/db');

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function mapContent(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    contentType: row.content_type,
    categoryId: row.category_id,
    categoryName: row.category_name || null,
    categorySlug: row.category_slug || null,
    authorId: row.author_id,
    authorName: row.author_name || null,
    status: row.status,
    publishedRevisionId: row.published_revision_id,
    draftRevisionId: row.draft_revision_id,
    featuredImageId: row.featured_image_id ? Number(row.featured_image_id) : null,
    featuredImageUrl: row.featured_image_url || null,
    featuredImageAlt: row.featured_image_alt || null,
    isFeatured: Boolean(row.is_featured),
    featuredOrder: row.featured_order,
    homepageVisible: Boolean(row.homepage_visible),
    searchVisible: Boolean(row.search_visible),
    programmeCycle: row.programme_cycle,
    publishedAt: row.published_at,
    scheduledAt: row.scheduled_at,
    rowVersion: Number(row.row_version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    excerpt: row.excerpt || null,
    bodyHtml: row.body_html || null,
    bodyJson: parseJson(row.body_json, null),
    seo: parseJson(row.seo_json, {}),
    payload: parseJson(row.payload_json, {}),
    revisionNumber: row.revision_number || null,
  };
}

const SELECT_BASE = `
  SELECT c.*,
         cat.name AS category_name,
         cat.slug AS category_slug,
         u.full_name AS author_name,
         img.alt_text AS featured_image_alt
  FROM aairi_contents c
  LEFT JOIN aairi_content_categories cat ON cat.id = c.category_id
  LEFT JOIN admin_users u ON u.id = c.author_id
  LEFT JOIN aairi_media_assets img ON img.id = c.featured_image_id
`;

async function createContent(data) {
  const [result] = await execute(
    `INSERT INTO aairi_contents
      (title, slug, content_type, category_id, author_id, status, featured_image_id,
       is_featured, featured_order, homepage_visible, search_visible, programme_cycle, scheduled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title,
      data.slug,
      data.contentType,
      data.categoryId || null,
      data.authorId || null,
      data.status || 'draft',
      data.featuredImageId || null,
      data.isFeatured ? 1 : 0,
      data.featuredOrder || 0,
      data.homepageVisible ? 1 : 0,
      data.searchVisible === false ? 0 : 1,
      data.programmeCycle || null,
      data.scheduledAt || null,
    ]
  );
  return result.insertId;
}

async function updateContent(id, data) {
  const [result] = await execute(
    `UPDATE aairi_contents SET
       title = ?, slug = ?, content_type = ?, category_id = ?, featured_image_id = ?,
       is_featured = ?, featured_order = ?, homepage_visible = ?, search_visible = ?,
       programme_cycle = ?, scheduled_at = ?, row_version = row_version + 1
     WHERE id = ? AND row_version = ?`,
    [
      data.title,
      data.slug,
      data.contentType,
      data.categoryId || null,
      data.featuredImageId || null,
      data.isFeatured ? 1 : 0,
      data.featuredOrder || 0,
      data.homepageVisible ? 1 : 0,
      data.searchVisible === false ? 0 : 1,
      data.programmeCycle || null,
      data.scheduledAt || null,
      id,
      data.rowVersion,
    ]
  );
  if (!result.affectedRows) {
    const error = new Error('This content was updated by someone else. Reload and try again.');
    error.statusCode = 409;
    error.code = 'VERSION_CONFLICT';
    throw error;
  }
}

async function setRevisions(id, { draftRevisionId, publishedRevisionId }) {
  const sets = [];
  const params = [];
  if (draftRevisionId !== undefined) {
    sets.push('draft_revision_id = ?');
    params.push(draftRevisionId);
  }
  if (publishedRevisionId !== undefined) {
    sets.push('published_revision_id = ?');
    params.push(publishedRevisionId);
  }
  if (!sets.length) return;
  params.push(id);
  await execute(`UPDATE aairi_contents SET ${sets.join(', ')} WHERE id = ?`, params);
}

async function setStatus(id, { status, publishedAt, scheduledAt, deletedAt }) {
  await execute(
    `UPDATE aairi_contents
     SET status = ?, published_at = ?, scheduled_at = ?, deleted_at = ?, row_version = row_version + 1
     WHERE id = ?`,
    [status, publishedAt ?? null, scheduledAt ?? null, deletedAt ?? null, id]
  );
}

async function findById(id) {
  const [rows] = await execute(`${SELECT_BASE} WHERE c.id = ? LIMIT 1`, [id]);
  return mapContent(rows[0]);
}

async function findBySlug(slug) {
  const [rows] = await execute(`${SELECT_BASE} WHERE c.slug = ? LIMIT 1`, [slug]);
  return mapContent(rows[0]);
}

async function slugExists(slug, excludeId) {
  const [rows] = await execute(
    `SELECT id FROM aairi_contents WHERE slug = ? AND id <> ? LIMIT 1`,
    [slug, excludeId || 0]
  );
  return Boolean(rows[0]);
}

async function listAdmin({ status, type, categoryId, authorId, search, page, pageSize, trashOnly, sortBy, sortOrder }) {
  const limit = Math.min(Math.max(Number(pageSize) || 20, 1), 100);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = [];
  const params = [];
  if (trashOnly) {
    where.push("c.status = 'trashed'");
  } else if (status) {
    where.push('c.status = ?');
    params.push(status);
  } else {
    where.push("c.status <> 'trashed'");
  }
  if (type) {
    where.push('c.content_type = ?');
    params.push(type);
  }
  if (categoryId) {
    where.push('c.category_id = ?');
    params.push(categoryId);
  }
  if (authorId) {
    where.push('c.author_id = ?');
    params.push(authorId);
  }
  if (search) {
    where.push('(c.title LIKE ? OR c.slug LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [countRows] = await execute(`SELECT COUNT(*) AS total FROM aairi_contents c ${whereSql}`, params);
  const sortMap = { updated_at: 'c.updated_at', title: 'c.title', status: 'c.status', created_at: 'c.created_at' };
  const sortCol = sortMap[String(sortBy || '')] || 'c.updated_at';
  const direction = String(sortOrder || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const [rows] = await execute(
    `${SELECT_BASE} ${whereSql} ORDER BY ${sortCol} ${direction} LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const total = Number(countRows[0].total);
  return {
    items: rows.map(mapContent),
    total,
    totalRecords: total,
    page: Math.max(Number(page) || 1, 1),
    currentPage: Math.max(Number(page) || 1, 1),
    pageSize: limit,
    totalPages: Math.max(1, Math.ceil(total / limit) || 1),
  };
}

async function listPublic({ type, category, search, featured, homepage, page, pageSize }) {
  const limit = Math.min(Math.max(Number(pageSize) || 12, 1), 50);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = ["c.status = 'published'", 'c.published_revision_id IS NOT NULL', 'c.search_visible = 1'];
  const params = [];
  if (type) {
    where.push('c.content_type = ?');
    params.push(type);
  }
  if (category) {
    where.push('cat.slug = ?');
    params.push(category);
  }
  if (featured) {
    where.push('c.is_featured = 1');
  }
  if (homepage) {
    where.push('c.homepage_visible = 1');
  }
  if (search) {
    where.push('(c.title LIKE ? OR rev.excerpt LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const joinRev = `LEFT JOIN aairi_content_revisions rev ON rev.id = c.published_revision_id`;
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [countRows] = await execute(
    `SELECT COUNT(*) AS total FROM aairi_contents c
     LEFT JOIN aairi_content_categories cat ON cat.id = c.category_id
     ${joinRev} ${whereSql}`,
    params
  );
  const [rows] = await execute(
    `${SELECT_BASE}
     ${joinRev}
     ${whereSql}
     ORDER BY c.is_featured DESC, c.featured_order ASC, c.published_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const items = [];
  for (const row of rows) {
    const item = mapContent(row);
    if (row.published_revision_id) {
      const [revs] = await execute(
        'SELECT excerpt, body_html, seo_json, payload_json, revision_number FROM aairi_content_revisions WHERE id = ?',
        [row.published_revision_id]
      );
      if (revs[0]) {
        item.excerpt = revs[0].excerpt;
        item.bodyHtml = revs[0].body_html;
        item.seo = parseJson(revs[0].seo_json, {});
        item.payload = parseJson(revs[0].payload_json, {});
        item.revisionNumber = revs[0].revision_number;
      }
    }
    items.push(item);
  }
  return {
    items,
    total: Number(countRows[0].total),
    page: Math.max(Number(page) || 1, 1),
    pageSize: limit,
  };
}

async function dueScheduled(nowIso) {
  const [rows] = await execute(
    `${SELECT_BASE} WHERE c.status = 'scheduled' AND c.scheduled_at IS NOT NULL AND c.scheduled_at <= ?`,
    [nowIso]
  );
  return rows.map(mapContent);
}

async function overviewCounts() {
  const [rows] = await execute(
    `SELECT
       COUNT(*) AS total,
       SUM(status = 'published') AS published,
       SUM(status = 'draft') AS drafts,
       SUM(status = 'scheduled') AS scheduled,
       SUM(status = 'unpublished') AS unpublished,
       SUM(status = 'pending_review') AS pending_review,
       SUM(status = 'archived') AS archived,
       SUM(status = 'trashed') AS trashed,
       SUM(is_featured = 1 AND status = 'published') AS featured
     FROM aairi_contents`
  );
  const [media] = await execute('SELECT COUNT(*) AS total FROM aairi_media_assets');
  return { ...rows[0], mediaAssets: Number(media[0].total) };
}

async function createRevision(data) {
  const [maxRows] = await execute(
    'SELECT COALESCE(MAX(revision_number), 0) AS current FROM aairi_content_revisions WHERE content_id = ?',
    [data.contentId]
  );
  const revisionNumber = Number(maxRows[0].current) + 1;
  const [result] = await execute(
    `INSERT INTO aairi_content_revisions
      (content_id, revision_number, title, excerpt, body_json, body_html, seo_json, payload_json, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.contentId,
      revisionNumber,
      data.title,
      data.excerpt || null,
      JSON.stringify(data.bodyJson),
      data.bodyHtml,
      JSON.stringify(data.seo || {}),
      JSON.stringify(data.payload || {}),
      data.createdBy || null,
    ]
  );
  return { id: result.insertId, revisionNumber };
}

async function getRevision(id) {
  const [rows] = await execute('SELECT * FROM aairi_content_revisions WHERE id = ?', [id]);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    contentId: row.content_id,
    revisionNumber: row.revision_number,
    title: row.title,
    excerpt: row.excerpt,
    bodyJson: parseJson(row.body_json, { type: 'doc', content: [] }),
    bodyHtml: row.body_html,
    seo: parseJson(row.seo_json, {}),
    payload: parseJson(row.payload_json, {}),
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

async function listRevisions(contentId) {
  const [rows] = await execute(
    `SELECT r.id, r.revision_number, r.title, r.created_at, u.full_name AS created_by_name
     FROM aairi_content_revisions r
     LEFT JOIN admin_users u ON u.id = r.created_by
     WHERE r.content_id = ?
     ORDER BY r.revision_number DESC`,
    [contentId]
  );
  return rows;
}

async function replaceTags(contentId, tagIds) {
  await execute('DELETE FROM aairi_content_tag_relations WHERE content_id = ?', [contentId]);
  for (const tagId of tagIds || []) {
    await execute('INSERT INTO aairi_content_tag_relations (content_id, tag_id) VALUES (?, ?)', [contentId, tagId]);
  }
}

async function listTags(contentId) {
  const [rows] = await execute(
    `SELECT t.id, t.name, t.slug
     FROM aairi_content_tags t
     JOIN aairi_content_tag_relations rel ON rel.tag_id = t.id
     WHERE rel.content_id = ?`,
    [contentId]
  );
  return rows;
}

async function addRedirect(oldSlug, contentId) {
  await execute(
    'INSERT INTO aairi_content_slug_redirects (old_slug, content_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE content_id = VALUES(content_id)',
    [oldSlug, contentId]
  );
}

async function findRedirect(slug) {
  const [rows] = await execute('SELECT content_id FROM aairi_content_slug_redirects WHERE old_slug = ?', [slug]);
  return rows[0] || null;
}

async function addHistory(entry) {
  await execute(
    `INSERT INTO aairi_content_publication_history
      (content_id, previous_status, new_status, revision_id, actor_id, action, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.contentId,
      entry.previousStatus || null,
      entry.newStatus,
      entry.revisionId || null,
      entry.actorId || null,
      entry.action,
      entry.reason || null,
    ]
  );
}

async function replaceContentMedia(contentId, items) {
  await execute('DELETE FROM aairi_content_media WHERE content_id = ?', [contentId]);
  for (const item of items || []) {
    await execute(
      `INSERT INTO aairi_content_media (content_id, asset_id, usage_type, sort_order, caption, alt_text)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        contentId,
        item.assetId,
        item.usageType,
        item.sortOrder || 0,
        item.caption || null,
        item.altText || null,
      ]
    );
  }
}

async function listContentMedia(contentId) {
  const [rows] = await execute(
    `SELECT m.id, m.content_id, m.asset_id, m.usage_type, m.sort_order, m.caption, m.alt_text,
            a.original_filename, a.mime_type, a.visibility, a.storage_key, a.storage_provider
     FROM aairi_content_media m
     JOIN aairi_media_assets a ON a.id = m.asset_id
     WHERE m.content_id = ?
     ORDER BY m.sort_order ASC, m.id ASC`,
    [contentId]
  );
  return rows.map((row) => ({
    id: row.id,
    contentId: row.content_id,
    assetId: row.asset_id,
    usageType: row.usage_type,
    sortOrder: row.sort_order,
    caption: row.caption,
    altText: row.alt_text,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    visibility: row.visibility,
    storageKey: row.storage_key,
    storageProvider: row.storage_provider,
  }));
}

async function countAssetUsage(assetId) {
  const [rows] = await execute(
    `SELECT
       (SELECT COUNT(*) FROM aairi_contents WHERE featured_image_id = ?) +
       (SELECT COUNT(*) FROM aairi_content_media WHERE asset_id = ?) AS total`,
    [assetId, assetId]
  );
  return Number(rows[0].total);
}

module.exports = {
  mapContent,
  createContent,
  updateContent,
  setRevisions,
  setStatus,
  findById,
  findBySlug,
  slugExists,
  listAdmin,
  listPublic,
  dueScheduled,
  overviewCounts,
  createRevision,
  getRevision,
  listRevisions,
  replaceTags,
  listTags,
  addRedirect,
  findRedirect,
  addHistory,
  countAssetUsage,
  replaceContentMedia,
  listContentMedia,
};
