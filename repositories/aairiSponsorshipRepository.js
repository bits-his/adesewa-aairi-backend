const { execute } = require('../setup/db');
const { parseTableQuery, applyDateRange, tableResult } = require('../utils/tableQuery');

async function create({
  sponsorshipCode,
  fullName,
  organisation,
  email,
  focusArea,
  requestProspectus = true,
  message,
  ipHash = null,
  legacyMongoId = null,
}) {
  const normalizedEmail = email.trim().toLowerCase();
  const [result] = await execute(
    `INSERT INTO aairi_sponsorship_enquiries (
      sponsorship_code, full_name, organisation, email, focus_area,
      request_prospectus, message, ip_hash, legacy_mongo_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sponsorshipCode,
      fullName,
      organisation,
      normalizedEmail,
      focusArea,
      requestProspectus ? 1 : 0,
      message,
      ipHash || null,
      legacyMongoId || null,
    ]
  );

  const [rows] = await execute(
    'SELECT id, sponsorship_code, created_at FROM aairi_sponsorship_enquiries WHERE id = ? LIMIT 1',
    [result.insertId]
  );

  const row = rows[0];
  return {
    id: row.id,
    sponsorshipCode: row.sponsorship_code,
    createdAt: new Date(row.created_at),
  };
}

async function list(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'created_at',
      sponsorship_code: 'sponsorship_code',
      full_name: 'full_name',
      email: 'email',
      organisation: 'organisation',
      focus_area: 'focus_area',
    },
  });
  const where = [];
  const params = [];
  if (query.like) {
    where.push('(sponsorship_code LIKE ? OR full_name LIKE ? OR email LIKE ? OR organisation LIKE ? OR focus_area LIKE ?)');
    params.push(query.like, query.like, query.like, query.like, query.like);
  }
  applyDateRange(where, params, 'created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [countRows] = await execute(`SELECT COUNT(*) AS total FROM aairi_sponsorship_enquiries ${whereSql}`, params);
  const pageSize = raw.exportAll ? Math.min(Number(countRows[0].total) || 0, 5000) || query.pageSize : query.pageSize;
  const [rows] = await execute(
    `SELECT id, sponsorship_code, full_name, organisation, email, focus_area, request_prospectus, message, created_at
     FROM aairi_sponsorship_enquiries ${whereSql} ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${pageSize} OFFSET ${raw.exportAll ? 0 : query.offset}`,
    params
  );
  return tableResult({
    items: rows,
    total: countRows[0].total,
    query,
    appliedFilters: { search: query.search, from: query.from, to: query.to },
  });
}

module.exports = {
  create,
  list,
};
