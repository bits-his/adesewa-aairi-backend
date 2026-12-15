const { z } = require('zod');
const contentService = require('../../services/content/contentService');
const { sendSuccess, sendError } = require('../../utils/response');

const contentTypes = ['article', 'announcement', 'press_release', 'gallery', 'video', 'document'];

const optionalPositiveInt = z.preprocess((value) => {
  if (value === '' || value === undefined || value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}, z.number().int().positive().nullable().optional());

const draftSchema = z.object({
  title: z.string().trim().min(3).max(220),
  slug: z.string().trim().max(240).optional().or(z.literal('')),
  excerpt: z.string().trim().max(500).optional().or(z.literal('')),
  contentType: z.enum(contentTypes),
  categoryId: optionalPositiveInt,
  tagIds: z.array(z.number().int().positive()).optional(),
  bodyJson: z.any().optional(),
  seo: z.preprocess((value) => {
    if (!value || typeof value !== 'object') return {};
    return {
      title: String(value.title || '').slice(0, 70),
      description: String(value.description || '').slice(0, 180),
      canonicalUrl: String(value.canonicalUrl || '').slice(0, 400),
    };
  }, z.object({
    title: z.string().max(70).optional(),
    description: z.string().max(180).optional(),
    canonicalUrl: z.string().max(400).optional(),
  })).optional(),
  payload: z
    .object({
      videoUrl: z.string().max(800).optional().or(z.literal('')),
      videoAssetId: optionalPositiveInt,
      documentNote: z.string().max(500).optional().or(z.literal('')),
      documentAssetId: optionalPositiveInt,
      galleryImageIds: z.array(z.coerce.number().int().positive()).max(20).optional(),
    })
    .passthrough()
    .optional(),
  featuredImageId: optionalPositiveInt,
  isFeatured: z.coerce.boolean().optional(),
  featuredOrder: z.coerce.number().int().optional(),
  homepageVisible: z.coerce.boolean().optional(),
  searchVisible: z.coerce.boolean().optional(),
  programmeCycle: z.string().max(40).optional().nullable().or(z.literal('')),
  scheduledAt: z.preprocess((value) => (value === '' ? null : value), z.string().optional().nullable()),
  rowVersion: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().optional(),
  ),
});

function handle(err, next) {
  if (err.statusCode) {
    return sendError(
      arguments[2] || arguments[1],
      err.statusCode,
      err.code || 'CMS_ERROR',
      err.message
    );
  }
  return next(err);
}

async function overview(req, res, next) {
  try {
    return sendSuccess(res, 200, await contentService.overview());
  } catch (err) {
    return next(err);
  }
}

async function list(req, res, next) {
  try {
    const data = await contentService.listAdmin({
      status: req.query.status,
      type: req.query.type,
      categoryId: req.query.categoryId ? Number(req.query.categoryId) : undefined,
      authorId: req.query.authorId ? Number(req.query.authorId) : undefined,
      search: req.query.search,
      page: req.query.page,
      pageSize: req.query.pageSize,
      trashOnly: req.query.trash === '1',
      sortBy: req.query.sortBy,
      sortOrder: req.query.sortOrder,
    });
    return sendSuccess(res, 200, data);
  } catch (err) {
    return next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const item = await contentService.findById(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Content was not found.');
    const contentRepository = require('../../repositories/contentRepository');
    const [tags, revisions, attachments] = await Promise.all([
      contentRepository.listTags(item.id),
      contentService.listRevisions(item.id),
      contentRepository.listContentMedia(item.id),
    ]);
    const draft = item.draftRevisionId ? await contentService.getRevision(item.draftRevisionId) : null;
    return sendSuccess(res, 200, { item, tags, revisions, draft, attachments });
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const parsed = draftSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid content payload.', parsed.error.flatten().fieldErrors);
    }
    const item = await contentService.saveDraft(req.admin, parsed.data);
    return sendSuccess(res, 201, { item });
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const parsed = draftSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid content payload.', parsed.error.flatten().fieldErrors);
    }
    const item = await contentService.saveDraft(req.admin, parsed.data, Number(req.params.id));
    return sendSuccess(res, 200, { item });
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

function actionHandler(action) {
  return async (req, res, next) => {
    try {
      let item;
      if (action === 'duplicate') item = await contentService.duplicate(req.admin, Number(req.params.id));
      else if (action === 'restore') item = await contentService.transition(req.admin, Number(req.params.id), 'draft', 'restore');
      else if (action === 'publish') item = await contentService.transition(req.admin, Number(req.params.id), 'published', 'publish');
      else if (action === 'unpublish') item = await contentService.transition(req.admin, Number(req.params.id), 'unpublished', 'unpublish');
      else if (action === 'archive') item = await contentService.transition(req.admin, Number(req.params.id), 'archived', 'archive');
      else if (action === 'submit-review') item = await contentService.transition(req.admin, Number(req.params.id), 'pending_review', 'submit_review');
      else if (action === 'schedule') {
        item = await contentService.transition(req.admin, Number(req.params.id), 'scheduled', 'schedule', {
          scheduledAt: req.body.scheduledAt,
        });
      }
      return sendSuccess(res, 200, { item });
    } catch (err) {
      if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
      return next(err);
    }
  };
}

async function trash(req, res, next) {
  try {
    const item = await contentService.transition(req.admin, Number(req.params.id), 'trashed', 'trash');
    return sendSuccess(res, 200, { item });
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function permanent(req, res, next) {
  try {
    const data = await contentService.permanentDelete(req.admin, Number(req.params.id));
    return sendSuccess(res, 200, data);
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function preview(req, res, next) {
  try {
    const data = await contentService.previewToken(req.admin, Number(req.params.id));
    return sendSuccess(res, 200, data);
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

async function revisions(req, res, next) {
  try {
    return sendSuccess(res, 200, { items: await contentService.listRevisions(Number(req.params.id)) });
  } catch (err) {
    return next(err);
  }
}

async function restoreRevision(req, res, next) {
  try {
    const revision = await contentService.getRevision(Number(req.params.revisionId));
    if (!revision || Number(revision.contentId) !== Number(req.params.id)) {
      return sendError(res, 404, 'NOT_FOUND', 'Revision was not found.');
    }
    const current = await contentService.findById(req.params.id);
    const item = await contentService.saveDraft(
      req.admin,
      {
        title: revision.title,
        excerpt: revision.excerpt,
        contentType: current.contentType,
        categoryId: current.categoryId,
        bodyJson: revision.bodyJson,
        seo: revision.seo,
        payload: revision.payload,
        featuredImageId: current.featuredImageId,
        rowVersion: current.rowVersion,
      },
      current.id
    );
    return sendSuccess(res, 200, { item });
  } catch (err) {
    if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
    return next(err);
  }
}

module.exports = {
  overview,
  list,
  getOne,
  create,
  update,
  publish: actionHandler('publish'),
  unpublish: actionHandler('unpublish'),
  schedule: actionHandler('schedule'),
  submitReview: actionHandler('submit-review'),
  archive: actionHandler('archive'),
  duplicate: actionHandler('duplicate'),
  restore: actionHandler('restore'),
  trash,
  permanent,
  preview,
  revisions,
  restoreRevision,
  handle,
};
