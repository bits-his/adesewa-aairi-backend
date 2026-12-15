const { z } = require('zod');
const partnerService = require('../../services/partnerService');
const { sendSuccess, sendError } = require('../../utils/response');

const CATEGORIES = [
  'Government institutions',
  'Academic and research institutions',
  'International networks',
  'Technical collaborators',
  'Media partners',
  'Country stakeholders',
];
const STATUSES = ['Confirmed', 'Proposed', 'Tentative', 'Pending endorsement'];

const partnerSchema = z.object({
  slug: z.string().trim().max(80).optional().or(z.literal('')),
  name: z.string().trim().min(2).max(180),
  role: z.string().trim().min(2).max(255),
  category: z.enum(CATEGORIES),
  description: z.string().trim().min(8).max(4000),
  website: z.string().trim().max(400).optional().or(z.literal('')),
  logoPath: z.string().trim().max(400).optional().nullable().or(z.literal('')),
  photoPath: z.string().trim().max(400).optional().nullable().or(z.literal('')),
  status: z.enum(STATUSES),
  isHidden: z.coerce.boolean().optional(),
  showInDirectory: z.coerce.boolean().optional(),
  featuredOnAbout: z.coerce.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
  profile: z
    .object({
      summary: z.string().max(2000).optional().or(z.literal('')),
      address: z.string().max(400).optional().or(z.literal('')),
      phone: z.string().max(40).optional().or(z.literal('')),
      training: z.string().max(2000).optional().or(z.literal('')),
      consulting: z.string().max(4000).optional().or(z.literal('')),
      success: z.string().max(4000).optional().or(z.literal('')),
      skills: z.string().max(4000).optional().or(z.literal('')),
      awards: z.string().max(2000).optional().or(z.literal('')),
      education: z.string().max(800).optional().or(z.literal('')),
    })
    .optional(),
});

function handle(err, res, next) {
  if (err.statusCode) return sendError(res, err.statusCode, err.code, err.message);
  return next(err);
}

async function list(req, res, next) {
  try {
    return sendSuccess(res, 200, { items: await partnerService.listAdmin() });
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const parsed = partnerSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid partner payload.', parsed.error.flatten().fieldErrors);
    }
    const item = await partnerService.create(parsed.data);
    return sendSuccess(res, 201, { item });
  } catch (err) {
    return handle(err, res, next);
  }
}

async function update(req, res, next) {
  try {
    const parsed = partnerSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 422, 'VALIDATION_ERROR', 'Invalid partner payload.', parsed.error.flatten().fieldErrors);
    }
    const item = await partnerService.update(Number(req.params.id), parsed.data);
    return sendSuccess(res, 200, { item });
  } catch (err) {
    return handle(err, res, next);
  }
}

async function hide(req, res, next) {
  try {
    const hidden = req.body.hidden === undefined ? true : Boolean(req.body.hidden);
    const item = await partnerService.hide(Number(req.params.id), hidden);
    return sendSuccess(res, 200, { item });
  } catch (err) {
    return handle(err, res, next);
  }
}

async function reorder(req, res, next) {
  try {
    const items = await partnerService.reorder(req.body.orderedIds || req.body.ids);
    return sendSuccess(res, 200, { items });
  } catch (err) {
    return handle(err, res, next);
  }
}

async function upload(req, res, next) {
  try {
    if (!req.file) return sendError(res, 422, 'VALIDATION_ERROR', 'An image file is required.');
    const item = await partnerService.uploadImage(req.admin, req.file);
    return sendSuccess(res, 201, item);
  } catch (err) {
    return handle(err, res, next);
  }
}

module.exports = { list, create, update, hide, reorder, upload };
