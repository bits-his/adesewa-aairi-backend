const contentService = require('../services/content/contentService');
const mediaRepository = require('../repositories/mediaRepository');
const contentRepository = require('../repositories/contentRepository');
const storageService = require('../services/content/storageService');
const { sendSuccess, sendError } = require('../utils/response');
const env = require('../setup/env');

function mapGallery(attachments) {
  return (attachments || [])
    .filter((item) => item.usageType === 'gallery')
    .map((item) => ({
      id: item.assetId,
      url: `/api/v1/cms-assets/${item.assetId}`,
      alt: item.altText || item.originalFilename,
      caption: item.caption || item.altText || '',
    }));
}

function mapPublicItem(item) {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    contentType: item.contentType,
    excerpt: item.excerpt,
    categoryName: item.categoryName,
    categorySlug: item.categorySlug,
    authorName: item.authorName,
    publishedAt: item.publishedAt,
    isFeatured: item.isFeatured,
    coverUrl: item.coverUrl || (item.featuredImageId ? `/api/v1/cms-assets/${item.featuredImageId}` : null),
    readingTimeMinutes: item.readingTimeMinutes,
    payload: item.payload || {},
    gallery: item.gallery || [],
    videoAssetUrl: item.videoAssetUrl || null,
    documentAsset: item.documentAsset || null,
  };
}

async function decorateListItem(item) {
  const mapped = mapPublicItem(item);
  if (item.contentType === 'gallery' && !mapped.gallery.length) {
    mapped.gallery = mapGallery(await contentRepository.listContentMedia(item.id));
  }
  return mapped;
}

async function list(req, res, next) {
  try {
    const data = await contentService.listPublic({
      type: req.query.type,
      category: req.query.category,
      search: req.query.search,
      featured: req.query.featured === '1',
      homepage: req.query.homepage === '1',
      page: req.query.page,
      pageSize: req.query.pageSize || req.query.limit,
    });
    return sendSuccess(res, 200, {
      ...data,
      items: await Promise.all(data.items.map(decorateListItem)),
    });
  } catch (err) {
    return next(err);
  }
}

async function featured(req, res, next) {
  try {
    const data = await contentService.listPublic({ featured: true, page: 1, pageSize: 6 });
    return sendSuccess(res, 200, { items: data.items.map(mapPublicItem) });
  } catch (err) {
    return next(err);
  }
}

async function latest(req, res, next) {
  try {
    const data = await contentService.listPublic({ page: 1, pageSize: req.query.limit || 6 });
    return sendSuccess(res, 200, { items: data.items.map(mapPublicItem) });
  } catch (err) {
    return next(err);
  }
}

async function categories(req, res, next) {
  try {
    return sendSuccess(res, 200, { items: await contentService.listCategories() });
  } catch (err) {
    return next(err);
  }
}

async function bySlug(req, res, next) {
  try {
    const result = await contentService.publicBySlug(req.params.slug);
    if (result.redirectTo) {
      return sendSuccess(res, 200, { redirectTo: result.redirectTo });
    }
    return sendSuccess(res, 200, {
      item: {
        ...mapPublicItem(result.item),
        bodyHtml: result.item.bodyHtml,
        seo: result.item.seo,
        tags: result.item.tags,
        payload: result.item.payload,
      },
      related: result.related.map(mapPublicItem),
    });
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function preview(req, res, next) {
  try {
    const item = await contentService.loadPreview(req.params.token);
    res.set('X-Robots-Tag', 'noindex, nofollow');
    return sendSuccess(res, 200, { item: { ...mapPublicItem(item), bodyHtml: item.bodyHtml, preview: true } });
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function asset(req, res, next) {
  try {
    const media = await mediaRepository.findById(Number(req.params.id));
    if (!media) return sendError(res, 404, 'NOT_FOUND', 'Asset was not found.');
    const publishedUse = media.visibility !== 'public' ? await mediaRepository.isUsedByPublishedContent(media.id) : true;
    if (media.visibility !== 'public' && !publishedUse && !req.admin) {
      return sendError(res, 404, 'NOT_FOUND', 'Asset was not found.');
    }
    const remoteUrl = storageService.publicUrlFor(media);
    if (
      remoteUrl &&
      (media.storageProvider === 's3' || media.storageProvider === 'r2') &&
      (remoteUrl.startsWith('http://') || remoteUrl.startsWith('https://'))
    ) {
      return res.redirect(remoteUrl);
    }
    const buffer = await storageService.readStored(media);
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Type', media.mimeType || 'application/octet-stream');
    res.setHeader('Cache-Control', media.visibility === 'public' ? 'public, max-age=86400' : 'private, no-store');
    if (!String(media.mimeType || '').startsWith('image/')) {
      const safeName = String(media.originalFilename || 'download').replace(/["\r\n]/g, '');
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(safeName)}"`);
    }
    return res.send(buffer);
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function sitemap(req, res, next) {
  try {
    const data = await contentService.listPublic({ page: 1, pageSize: 50 });
    const urls = data.items
      .map((item) => `<url><loc>${env.payments.publicSiteUrl}/media/${item.slug}</loc></url>`)
      .join('');
    res.set('Content-Type', 'application/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
  } catch (err) {
    return next(err);
  }
}

async function runScheduled(req, res, next) {
  try {
    if (!env.cms.jobSecret || req.get('x-job-secret') !== env.cms.jobSecret) {
      return sendError(res, 403, 'FORBIDDEN', 'Invalid job secret.');
    }
    return sendSuccess(res, 200, await contentService.publishDue());
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  featured,
  latest,
  categories,
  bySlug,
  preview,
  asset,
  sitemap,
  runScheduled,
};
