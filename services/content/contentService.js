const contentRepository = require('../../repositories/contentRepository');
const mediaRepository = require('../../repositories/mediaRepository');
const categoryRepository = require('../../repositories/categoryRepository');
const adminAuditRepository = require('../../repositories/admin/adminAuditRepository');
const { execute } = require('../../setup/db');
const { randomToken, sha256 } = require('../../utils/cryptoHash');
const { sanitizeBody, bodyToHtml, readingTimeMinutes, slugify, allowlistedEmbed } = require('./sanitizationService');
const storageService = require('./storageService');

const TRANSITIONS = {
  draft: ['pending_review', 'scheduled', 'published', 'trashed'],
  pending_review: ['draft', 'published', 'scheduled', 'trashed'],
  scheduled: ['draft', 'published', 'trashed'],
  published: ['published', 'unpublished', 'archived', 'trashed'],
  unpublished: ['draft', 'published', 'archived', 'trashed'],
  archived: ['draft', 'trashed'],
  trashed: ['draft'],
};

function fail(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function canEdit(admin, content) {
  const perms = admin.permissions || [];
  if (perms.includes('content.edit.all')) return true;
  return perms.includes('content.edit.own') && Number(content.authorId) === Number(admin.id);
}

function uniqueSlug(base, excludeId) {
  return (async function next(candidate, n) {
    const slug = n === 1 ? candidate : `${candidate}-${n}`;
    if (!(await contentRepository.slugExists(slug, excludeId))) return slug;
    return next(candidate, n + 1);
  })(base, 1);
}

function decorate(content, revision) {
  const featured = content.featuredImageId
    ? null
    : null;
  return {
    ...content,
    excerpt: revision?.excerpt ?? content.excerpt,
    bodyHtml: revision?.bodyHtml ?? content.bodyHtml,
    bodyJson: revision?.bodyJson ?? content.bodyJson,
    seo: revision?.seo ?? content.seo,
    payload: revision?.payload ?? content.payload,
    readingTimeMinutes: readingTimeMinutes(revision?.bodyHtml || content.bodyHtml || ''),
    coverUrl: content.featuredImageId ? `/api/v1/cms-assets/${content.featuredImageId}` : null,
  };
}

async function publicDecorate(content) {
  if (!content || content.status !== 'published' || !content.publishedRevisionId) return null;
  const revision = await contentRepository.getRevision(content.publishedRevisionId);
  const tags = await contentRepository.listTags(content.id);
  let coverUrl = null;
  if (content.featuredImageId) {
    const asset = await mediaRepository.findById(content.featuredImageId);
    coverUrl = storageService.publicUrlFor(asset);
  }
  const attachments = await contentRepository.listContentMedia(content.id);
  const gallery = attachments
    .filter((item) => item.usageType === 'gallery')
    .map((item) => ({
      id: item.assetId,
      url: `/api/v1/cms-assets/${item.assetId}`,
      alt: item.altText || item.originalFilename,
      caption: item.caption || item.altText || '',
    }));
  const videoFile = attachments.find((item) => item.usageType === 'video');
  const documentFile = attachments.find((item) => item.usageType === 'document');
  return {
    ...decorate(content, revision),
    tags,
    coverUrl,
    gallery,
    videoAssetUrl: videoFile ? `/api/v1/cms-assets/${videoFile.assetId}` : null,
    documentAsset: documentFile
      ? {
          id: documentFile.assetId,
          url: `/api/v1/cms-assets/${documentFile.assetId}`,
          filename: documentFile.originalFilename,
          mimeType: documentFile.mimeType,
        }
      : null,
  };
}

async function overview() {
  const counts = await contentRepository.overviewCounts();
  const recent = await contentRepository.listAdmin({ page: 1, pageSize: 8 });
  const scheduled = await contentRepository.listAdmin({ status: 'scheduled', page: 1, pageSize: 6 });
  const pending = await contentRepository.listAdmin({ status: 'pending_review', page: 1, pageSize: 6 });
  return {
    totals: {
      total: Number(counts.total || 0),
      published: Number(counts.published || 0),
      drafts: Number(counts.drafts || 0),
      scheduled: Number(counts.scheduled || 0),
      unpublished: Number(counts.unpublished || 0),
      pendingReview: Number(counts.pending_review || 0),
      archived: Number(counts.archived || 0),
      trashed: Number(counts.trashed || 0),
      featured: Number(counts.featured || 0),
      mediaAssets: Number(counts.mediaAssets || 0),
    },
    recent: recent.items,
    upcoming: scheduled.items,
    awaitingReview: pending.items,
  };
}

async function saveDraft(admin, payload, existingId) {
  const title = payload.title.trim();
  const requestedSlug = slugify(payload.slug || title);
  const slug = await uniqueSlug(requestedSlug, existingId);
  const bodyJson = sanitizeBody(payload.bodyJson);
  const bodyHtml = bodyToHtml(bodyJson);
  const payloadJson = { ...(payload.payload || {}) };
  let featuredImageId = payload.featuredImageId || null;
  const galleryImageIds = [...new Set((payloadJson.galleryImageIds || []).map(Number).filter(Boolean))]
    .filter((id) => id !== featuredImageId)
    .slice(0, featuredImageId ? 19 : 20);
  if (!featuredImageId && galleryImageIds.length && payload.contentType === 'gallery') {
    featuredImageId = galleryImageIds.shift();
  }
  payloadJson.galleryImageIds = galleryImageIds.slice(0, 19);

  const videoAssetId = payloadJson.videoAssetId || null;
  const documentAssetId = payloadJson.documentAssetId || null;
  payloadJson.videoAssetId = videoAssetId;
  payloadJson.documentAssetId = documentAssetId;
  payloadJson.documentNote = String(payloadJson.documentNote || '').slice(0, 500);

  if (payloadJson.videoUrl) {
    const embed = allowlistedEmbed(payloadJson.videoUrl);
    if (!embed && !videoAssetId) {
      throw fail(422, 'INVALID_VIDEO', 'Only YouTube or Vimeo URLs are allowed, or upload an MP4/WebM file.');
    }
    payloadJson.videoUrl = embed || '';
  } else {
    payloadJson.videoUrl = '';
  }

  let content;
  if (existingId) {
    content = await contentRepository.findById(existingId);
    if (!content) throw fail(404, 'NOT_FOUND', 'Content was not found.');
    if (!canEdit(admin, content)) throw fail(403, 'FORBIDDEN', 'You cannot edit this content.');
    if (content.status === 'trashed') throw fail(409, 'TRASHED', 'Restore this item before editing.');
    if (
      payload.rowVersion !== undefined &&
      payload.rowVersion !== null &&
      Number(payload.rowVersion) !== Number(content.rowVersion)
    ) {
      throw fail(409, 'VERSION_CONFLICT', 'This content was updated by someone else. Reload and try again.');
    }
    if (slug !== content.slug && content.status === 'published') {
      await contentRepository.addRedirect(content.slug, content.id);
    }
    await contentRepository.updateContent(content.id, {
      title,
      slug,
      contentType: payload.contentType,
      categoryId: payload.categoryId,
      featuredImageId,
      isFeatured: payload.isFeatured,
      featuredOrder: payload.featuredOrder,
      homepageVisible: payload.homepageVisible,
      searchVisible: payload.searchVisible,
      programmeCycle: payload.programmeCycle,
      scheduledAt: payload.scheduledAt,
      rowVersion: content.rowVersion,
    });
  } else {
    if (!(admin.permissions || []).includes('content.create')) {
      throw fail(403, 'FORBIDDEN', 'You cannot create content.');
    }
    const id = await contentRepository.createContent({
      title,
      slug,
      contentType: payload.contentType,
      categoryId: payload.categoryId,
      authorId: admin.id,
      status: 'draft',
      featuredImageId,
      isFeatured: payload.isFeatured,
      featuredOrder: payload.featuredOrder,
      homepageVisible: payload.homepageVisible,
      searchVisible: payload.searchVisible,
      programmeCycle: payload.programmeCycle,
      scheduledAt: payload.scheduledAt,
    });
    content = await contentRepository.findById(id);
  }

  const mediaLinks = [];
  if (featuredImageId) {
    mediaLinks.push({ assetId: featuredImageId, usageType: 'cover', sortOrder: 0 });
  }
  galleryImageIds.forEach((assetId, index) => {
    mediaLinks.push({ assetId, usageType: 'gallery', sortOrder: index + 1 });
  });
  if (videoAssetId) {
    mediaLinks.push({ assetId: videoAssetId, usageType: 'video', sortOrder: 0 });
  }
  if (documentAssetId) {
    mediaLinks.push({ assetId: documentAssetId, usageType: 'document', sortOrder: 0 });
  }
  await contentRepository.replaceContentMedia(content.id, mediaLinks);

  const revision = await contentRepository.createRevision({
    contentId: content.id,
    title,
    excerpt: payload.excerpt,
    bodyJson,
    bodyHtml,
    seo: payload.seo,
    payload: payloadJson,
    createdBy: admin.id,
  });
  await contentRepository.setRevisions(content.id, { draftRevisionId: revision.id });
  await contentRepository.replaceTags(content.id, payload.tagIds || []);
  await adminAuditRepository.create({
    actorId: admin.id,
    action: existingId ? 'content.update' : 'content.create',
    resourceType: 'aairi_content',
    resourceId: content.id,
    summary: { title, slug, revisionId: revision.id },
  });
  return contentRepository.findById(content.id);
}

async function transition(admin, id, nextStatus, action, extra = {}) {
  const content = await contentRepository.findById(id);
  if (!content) throw fail(404, 'NOT_FOUND', 'Content was not found.');
  const republish = content.status === 'published' && nextStatus === 'published';
  const allowed = TRANSITIONS[content.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw fail(409, 'INVALID_TRANSITION', `Cannot move from ${content.status} to ${nextStatus}.`);
  }
  const perms = admin.permissions || [];
  const need = {
    published: 'content.publish',
    scheduled: 'content.schedule',
    unpublished: 'content.unpublish',
    archived: 'content.archive',
    trashed: 'content.delete',
    pending_review: 'content.create',
    draft: action === 'restore' ? 'content.restore' : 'content.edit.own',
  }[nextStatus];
  if (need && !perms.includes(need) && !perms.includes('content.edit.all') && !perms.includes('content.publish')) {
    if (!(need === 'content.create' && perms.includes('content.create'))) {
      throw fail(403, 'FORBIDDEN', 'You do not have permission for this publication action.');
    }
  }
  if (nextStatus === 'scheduled') {
    const when = extra.scheduledAt ? new Date(extra.scheduledAt) : content.scheduledAt ? new Date(content.scheduledAt) : null;
    if (!when || Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      throw fail(422, 'INVALID_SCHEDULE', 'Schedule a future date and time.');
    }
    extra.scheduledAt = when.toISOString();
  }
  if (nextStatus === 'published') {
    const revisionId = content.draftRevisionId || content.publishedRevisionId;
    if (!revisionId) throw fail(422, 'NO_REVISION', 'Save a draft before publishing.');
    await contentRepository.setRevisions(content.id, { publishedRevisionId: revisionId });
    const attachments = await contentRepository.listContentMedia(content.id);
    const assetIds = [
      content.featuredImageId,
      ...attachments.map((item) => item.assetId),
    ].filter(Boolean);
    for (const assetId of [...new Set(assetIds)]) {
      await mediaRepository.setVisibility(assetId, 'public');
    }
  }
  if (['unpublished', 'archived', 'trashed'].includes(nextStatus) && content.isFeatured) {
    await execute('UPDATE aairi_contents SET is_featured = 0 WHERE id = ?', [content.id]);
  }
  if (republish) {
    await execute('UPDATE aairi_contents SET row_version = row_version + 1 WHERE id = ?', [content.id]);
  } else {
    await contentRepository.setStatus(content.id, {
      status: nextStatus,
      publishedAt: nextStatus === 'published' ? new Date() : nextStatus === 'unpublished' ? content.publishedAt : null,
      scheduledAt: nextStatus === 'scheduled' ? extra.scheduledAt || content.scheduledAt : null,
      deletedAt: nextStatus === 'trashed' ? new Date() : null,
    });
  }
  const historyAction = republish ? 'republish' : action;
  await contentRepository.addHistory({
    contentId: content.id,
    previousStatus: content.status,
    newStatus: nextStatus,
    revisionId: content.draftRevisionId,
    actorId: admin.id,
    action: historyAction,
    reason: extra.reason,
  });
  await adminAuditRepository.create({
    actorId: admin.id,
    action: `content.${historyAction}`,
    resourceType: 'aairi_content',
    resourceId: content.id,
    summary: { from: content.status, to: nextStatus, republish },
  });
  return contentRepository.findById(content.id);
}

async function duplicate(admin, id) {
  const content = await contentRepository.findById(id);
  if (!content) throw fail(404, 'NOT_FOUND', 'Content was not found.');
  const revision = content.draftRevisionId
    ? await contentRepository.getRevision(content.draftRevisionId)
    : content.publishedRevisionId
      ? await contentRepository.getRevision(content.publishedRevisionId)
      : null;
  return saveDraft(admin, {
    title: `${content.title} (Copy)`,
    contentType: content.contentType,
    categoryId: content.categoryId,
    excerpt: revision?.excerpt,
    bodyJson: revision?.bodyJson,
    seo: revision?.seo,
    payload: revision?.payload,
    featuredImageId: content.featuredImageId,
    homepageVisible: false,
    isFeatured: false,
    searchVisible: true,
  });
}

async function permanentDelete(admin, id) {
  const perms = admin.permissions || [];
  if (!perms.includes('content.permanent_delete')) throw fail(403, 'FORBIDDEN', 'Permanent deletion is restricted.');
  const content = await contentRepository.findById(id);
  if (!content) throw fail(404, 'NOT_FOUND', 'Content was not found.');
  if (content.status !== 'trashed') throw fail(409, 'NOT_TRASHED', 'Move the item to trash first.');
  await execute('DELETE FROM aairi_contents WHERE id = ?', [id]);
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'content.permanent_delete',
    resourceType: 'aairi_content',
    resourceId: id,
    summary: { title: content.title },
  });
  return { deleted: true };
}

async function previewToken(admin, id) {
  const content = await contentRepository.findById(id);
  if (!content) throw fail(404, 'NOT_FOUND', 'Content was not found.');
  if (!canEdit(admin, content) && !(admin.permissions || []).includes('content.read')) {
    throw fail(403, 'FORBIDDEN', 'You cannot preview this content.');
  }
  const token = randomToken(24);
  const expires = new Date(Date.now() + 30 * 60 * 1000);
  await execute(
    'INSERT INTO aairi_content_preview_tokens (content_id, token_hash, expires_at, created_by) VALUES (?, ?, ?, ?)',
    [content.id, sha256(token), expires, admin.id]
  );
  return { token, expiresAt: expires.toISOString() };
}

async function loadPreview(token) {
  const [rows] = await execute(
    'SELECT content_id FROM aairi_content_preview_tokens WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP(3)',
    [sha256(token)]
  );
  if (!rows[0]) throw fail(404, 'NOT_FOUND', 'Preview is invalid or expired.');
  const content = await contentRepository.findById(rows[0].content_id);
  const revision = content.draftRevisionId
    ? await contentRepository.getRevision(content.draftRevisionId)
    : null;
  const decorated = await publicDecorate({ ...content, status: 'published', publishedRevisionId: content.draftRevisionId || content.publishedRevisionId });
  return { ...(decorated || decorate(content, revision)), tags: await contentRepository.listTags(content.id), preview: true };
}

async function publicBySlug(slug) {
  const redirect = await contentRepository.findRedirect(slug);
  if (redirect) {
    const target = await contentRepository.findById(redirect.content_id);
    if (target?.status === 'published') return { redirectTo: target.slug };
  }
  const content = await contentRepository.findBySlug(slug);
  const decorated = await publicDecorate(content);
  if (!decorated) throw fail(404, 'NOT_FOUND', 'This update is not available.');
  const related = await contentRepository.listPublic({
    type: content.contentType,
    page: 1,
    pageSize: 4,
  });
  return {
    item: decorated,
    related: related.items.filter((item) => item.id !== content.id).slice(0, 3),
  };
}

async function publishDue() {
  const due = await contentRepository.dueScheduled(new Date());
  const published = [];
  for (const item of due) {
    await contentRepository.setRevisions(item.id, {
      publishedRevisionId: item.draftRevisionId || item.publishedRevisionId,
    });
    await contentRepository.setStatus(item.id, {
      status: 'published',
      publishedAt: new Date(),
      scheduledAt: null,
      deletedAt: null,
    });
    await contentRepository.addHistory({
      contentId: item.id,
      previousStatus: 'scheduled',
      newStatus: 'published',
      revisionId: item.draftRevisionId,
      action: 'auto_publish',
    });
    published.push(item.id);
  }
  return { publishedCount: published.length, ids: published };
}

async function uploadMedia(admin, file, meta = {}) {
  if (!(admin.permissions || []).includes('media.upload')) throw fail(403, 'FORBIDDEN', 'You cannot upload media.');
  const visibility = meta.visibility === 'public' ? 'public' : 'private';
  const stored = await storageService.putObject({
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
    visibility,
  });
  const id = await mediaRepository.create({
    originalFilename: file.originalname,
    storageKey: stored.key,
    storageProvider: stored.provider,
    mimeType: stored.mimeType,
    fileSize: file.size,
    altText: meta.altText,
    caption: meta.caption,
    credit: meta.credit,
    visibility,
    uploadedBy: admin.id,
  });
  try {
    await mediaRepository.saveBlob(id, file.buffer);
  } catch (err) {
    console.error('CMS media blob persist failed:', err.message);
  }
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'media.upload',
    resourceType: 'aairi_media_asset',
    resourceId: id,
    summary: { filename: file.originalname, mimeType: stored.mimeType },
  });
  return mediaRepository.findById(id);
}

async function deleteMedia(admin, id) {
  if (!(admin.permissions || []).includes('media.delete')) throw fail(403, 'FORBIDDEN', 'You cannot delete media.');
  const usage = await contentRepository.countAssetUsage(id);
  if (usage > 0) throw fail(409, 'IN_USE', 'This asset is still referenced by content.');
  await mediaRepository.remove(id);
  await adminAuditRepository.create({
    actorId: admin.id,
    action: 'media.delete',
    resourceType: 'aairi_media_asset',
    resourceId: id,
  });
  return { deleted: true };
}

module.exports = {
  overview,
  saveDraft,
  transition,
  duplicate,
  permanentDelete,
  previewToken,
  loadPreview,
  publicBySlug,
  publicDecorate,
  publishDue,
  uploadMedia,
  deleteMedia,
  listAdmin: contentRepository.listAdmin,
  findById: contentRepository.findById,
  listPublic: contentRepository.listPublic,
  listRevisions: contentRepository.listRevisions,
  getRevision: contentRepository.getRevision,
  listCategories: categoryRepository.listCategories,
  createCategory: categoryRepository.createCategory,
  updateCategory: categoryRepository.updateCategory,
  deleteCategory: categoryRepository.deleteCategory,
  listTags: categoryRepository.listTags,
  createTag: categoryRepository.createTag,
  deleteTag: categoryRepository.deleteTag,
  listMedia: mediaRepository.list,
  getMedia: mediaRepository.findById,
  updateMedia: mediaRepository.update,
};
