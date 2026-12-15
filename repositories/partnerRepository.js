const { execute } = require('../setup/db');
const seed = require('../data/partnerSeed');

function parseProfile(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function mapPartner(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    role: row.role,
    category: row.category,
    description: row.description,
    website: row.website || null,
    logoPath: row.logo_path || null,
    photoPath: row.photo_path || null,
    status: row.status,
    isHidden: Boolean(row.is_hidden),
    showInDirectory: Boolean(row.show_in_directory),
    featuredOnAbout: Boolean(row.featured_on_about),
    sortOrder: Number(row.sort_order) || 0,
    profile: parseProfile(row.profile_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listAll() {
  const [rows] = await execute(
    `SELECT * FROM aairi_partners ORDER BY sort_order ASC, name ASC`
  );
  return rows.map(mapPartner);
}

async function listPublic({ featured = false, directory = false } = {}) {
  const where = ['is_hidden = 0'];
  if (featured) where.push('featured_on_about = 1');
  if (directory) where.push('show_in_directory = 1');
  const [rows] = await execute(
    `SELECT * FROM aairi_partners WHERE ${where.join(' AND ')} ORDER BY sort_order ASC, name ASC`
  );
  return rows.map(mapPartner);
}

async function findById(id) {
  const [rows] = await execute('SELECT * FROM aairi_partners WHERE id = ? LIMIT 1', [id]);
  return mapPartner(rows[0]);
}

async function findBySlug(slug) {
  const [rows] = await execute('SELECT * FROM aairi_partners WHERE slug = ? LIMIT 1', [slug]);
  return mapPartner(rows[0]);
}

async function count() {
  const [rows] = await execute('SELECT COUNT(*) AS total FROM aairi_partners');
  return Number(rows[0].total);
}

async function create(data) {
  const [result] = await execute(
    `INSERT INTO aairi_partners (
      slug, name, role, category, description, website, logo_path, photo_path,
      status, is_hidden, show_in_directory, featured_on_about, sort_order, profile_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.slug,
      data.name,
      data.role,
      data.category,
      data.description,
      data.website || null,
      data.logoPath || null,
      data.photoPath || null,
      data.status,
      data.isHidden ? 1 : 0,
      data.showInDirectory ? 1 : 0,
      data.featuredOnAbout ? 1 : 0,
      data.sortOrder || 0,
      data.profile ? JSON.stringify(data.profile) : null,
    ]
  );
  return findById(result.insertId);
}

async function update(id, data) {
  await execute(
    `UPDATE aairi_partners SET
      slug = ?, name = ?, role = ?, category = ?, description = ?, website = ?,
      logo_path = ?, photo_path = ?, status = ?, is_hidden = ?, show_in_directory = ?,
      featured_on_about = ?, sort_order = ?, profile_json = ?
     WHERE id = ?`,
    [
      data.slug,
      data.name,
      data.role,
      data.category,
      data.description,
      data.website || null,
      data.logoPath || null,
      data.photoPath || null,
      data.status,
      data.isHidden ? 1 : 0,
      data.showInDirectory ? 1 : 0,
      data.featuredOnAbout ? 1 : 0,
      data.sortOrder || 0,
      data.profile ? JSON.stringify(data.profile) : null,
      id,
    ]
  );
  return findById(id);
}

async function setHidden(id, isHidden) {
  await execute('UPDATE aairi_partners SET is_hidden = ? WHERE id = ?', [isHidden ? 1 : 0, id]);
  return findById(id);
}

async function reorder(ids) {
  for (let index = 0; index < ids.length; index += 1) {
    await execute('UPDATE aairi_partners SET sort_order = ? WHERE id = ?', [(index + 1) * 10, ids[index]]);
  }
  return listAll();
}

function seedPayload(item) {
  return {
    slug: item.slug,
    name: item.name,
    role: item.role,
    category: item.category,
    description: item.description,
    website: item.website,
    logoPath: item.logoPath,
    photoPath: item.photoPath,
    status: item.status,
    isHidden: item.isHidden,
    showInDirectory: item.showInDirectory,
    featuredOnAbout: item.featuredOnAbout,
    sortOrder: item.sortOrder,
    profile: item.profile || null,
  };
}

async function seedIfEmpty() {
  if ((await count()) > 0) return;
  for (const item of seed) {
    await create(seedPayload(item));
  }
}

async function syncMissingFromCatalog() {
  const existing = await listAll();
  const slugs = new Set(existing.map((item) => item.slug));
  let inserted = 0;
  for (const item of seed) {
    if (slugs.has(item.slug)) continue;
    await create(seedPayload(item));
    inserted += 1;
  }
  await applyCatalogIdentityPatches();
  return inserted;
}

const FEATURED_PROFILE_SLUGS = ['acbc', 'avcc', 'morrison-group', 'brainstorm-it', 'admin-director'];

async function applyCatalogIdentityPatches() {
  const currentPa = await findBySlug('govt-pennsylvania');
  const catalogPa = seed.find((item) => item.slug === 'govt-pennsylvania');
  if (currentPa && catalogPa) {
    const usingPreviousLogo =
      currentPa.logoPath === '/branding/partners/commonwealth-of-pennsylvania.jpg' ||
      currentPa.name === 'Commonwealth of Pennsylvania (USA)' ||
      currentPa.name === 'Commonwealth of Pennsylvania';
    if (usingPreviousLogo) {
      await update(currentPa.id, {
        ...currentPa,
        name: catalogPa.name,
        description: catalogPa.description,
        logoPath: catalogPa.logoPath,
      });
    }
  }

  for (const slug of FEATURED_PROFILE_SLUGS) {
    const current = await findBySlug(slug);
    const catalog = seed.find((item) => item.slug === slug);
    if (!current || !catalog) continue;
    const refreshCopy = slug === 'acbc' || slug === 'admin-director';
    await update(current.id, {
      ...current,
      name: refreshCopy ? catalog.name : current.name,
      role: refreshCopy ? catalog.role : current.role,
      description: refreshCopy ? catalog.description : current.description,
      logoPath: current.logoPath || catalog.logoPath,
      photoPath: current.photoPath || catalog.photoPath,
      featuredOnAbout: catalog.featuredOnAbout,
      showInDirectory: catalog.showInDirectory,
      sortOrder: catalog.sortOrder,
      profile: refreshCopy && catalog.profile ? { ...(current.profile || {}), ...catalog.profile } : current.profile,
    });
  }
}

module.exports = {
  listAll,
  listPublic,
  findById,
  findBySlug,
  count,
  create,
  update,
  setHidden,
  reorder,
  seedIfEmpty,
  syncMissingFromCatalog,
};
