const partnerRepository = require('../repositories/partnerRepository');

function fail(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function toPublic(item) {
  return {
    id: item.slug,
    numericId: item.id,
    name: item.name,
    role: item.role,
    category: item.category,
    description: item.description,
    website: item.website,
    logoPath: item.logoPath,
    photoPath: item.photoPath,
    status: item.status,
    publicationApproved: item.showInDirectory && !item.isHidden,
    featuredOnAbout: item.featuredOnAbout && !item.isHidden,
    profile: item.profile,
  };
}

async function ensureSeeded() {
  await partnerRepository.seedIfEmpty();
  await partnerRepository.syncMissingFromCatalog();
}

async function listCatalog() {
  await ensureSeeded();
  const all = await partnerRepository.listAll();
  const directory = all.filter((item) => !item.isHidden && item.showInDirectory).map(toPublic);
  const about = all.filter((item) => !item.isHidden && item.featuredOnAbout).map(toPublic);
  const categoryCounts = {};
  all.forEach((item) => {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  });
  return { directory, about, categoryCounts, total: all.length };
}

async function listAdmin() {
  await ensureSeeded();
  return partnerRepository.listAll();
}

async function listDirectory() {
  await ensureSeeded();
  return (await partnerRepository.listPublic({ directory: true })).map(toPublic);
}

async function listAbout() {
  await ensureSeeded();
  return (await partnerRepository.listPublic({ featured: true })).map(toPublic);
}

async function create(payload) {
  await ensureSeeded();
  const slug = slugify(payload.slug || payload.name);
  if (!slug) throw fail(422, 'VALIDATION_ERROR', 'A name or slug is required.');
  if (await partnerRepository.findBySlug(slug)) {
    throw fail(409, 'DUPLICATE_SLUG', 'A partner with this slug already exists.');
  }
  const existing = await partnerRepository.listAll();
  const sortOrder = payload.sortOrder != null ? Number(payload.sortOrder) : (existing.length + 1) * 10;
  return partnerRepository.create({ ...payload, slug, sortOrder });
}

async function update(id, payload) {
  const current = await partnerRepository.findById(id);
  if (!current) throw fail(404, 'NOT_FOUND', 'Partner was not found.');
  const slug = slugify(payload.slug || payload.name || current.slug);
  if (slug !== current.slug) {
    const clash = await partnerRepository.findBySlug(slug);
    if (clash && clash.id !== current.id) {
      throw fail(409, 'DUPLICATE_SLUG', 'A partner with this slug already exists.');
    }
  }
  return partnerRepository.update(id, {
    ...current,
    ...payload,
    slug,
    profile: payload.profile !== undefined ? payload.profile : current.profile,
  });
}

async function hide(id, isHidden) {
  const current = await partnerRepository.findById(id);
  if (!current) throw fail(404, 'NOT_FOUND', 'Partner was not found.');
  return partnerRepository.setHidden(id, isHidden);
}

async function reorder(orderedIds) {
  const ids = (orderedIds || []).map(Number).filter((id) => Number.isFinite(id) && id > 0);
  if (ids.length < 2) throw fail(422, 'VALIDATION_ERROR', 'Provide at least two partner ids in order.');
  return partnerRepository.reorder(ids);
}

module.exports = {
  listAdmin,
  listDirectory,
  listAbout,
  listCatalog,
  create,
  update,
  hide,
  reorder,
  toPublic,
};
