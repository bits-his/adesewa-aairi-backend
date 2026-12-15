const { execute } = require('../setup/db');
const { parseTableQuery, applyDateRange, tableResult } = require('../utils/tableQuery');

async function create({
  registrationCode,
  fullName,
  organisation,
  role = null,
  email,
  phone = null,
  investorType,
  forumInterest,
  focusValueChains = [],
  ticketSizeRange = null,
  notes = null,
  legacyMongoId = null,
}) {
  const normalizedEmail = email.trim().toLowerCase();
  const [result] = await execute(
    `INSERT INTO aairi_investor_interests (
      registration_code, full_name, organisation, role, email, phone,
      investor_type, forum_interest, focus_value_chains, ticket_size_range, notes, legacy_mongo_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      registrationCode,
      fullName,
      organisation,
      role || null,
      normalizedEmail,
      phone || null,
      investorType,
      JSON.stringify(forumInterest),
      JSON.stringify(focusValueChains || []),
      ticketSizeRange || null,
      notes || null,
      legacyMongoId || null,
    ]
  );

  const [rows] = await execute(
    'SELECT id, registration_code, created_at FROM aairi_investor_interests WHERE id = ? LIMIT 1',
    [result.insertId]
  );

  const row = rows[0];
  return {
    id: row.id,
    registrationCode: row.registration_code,
    createdAt: new Date(row.created_at),
  };
}

async function list(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'created_at',
      registration_code: 'registration_code',
      full_name: 'full_name',
      email: 'email',
      organisation: 'organisation',
      investor_type: 'investor_type',
    },
  });
  const where = [];
  const params = [];
  if (query.like) {
    where.push(
      '(registration_code LIKE ? OR full_name LIKE ? OR email LIKE ? OR organisation LIKE ? OR IFNULL(phone, "") LIKE ?)'
    );
    params.push(query.like, query.like, query.like, query.like, query.like);
  }
  if (query.status) {
    where.push('investor_type = ?');
    params.push(query.status);
  }
  applyDateRange(where, params, 'created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [countRows] = await execute(`SELECT COUNT(*) AS total FROM aairi_investor_interests ${whereSql}`, params);
  const pageSize = raw.exportAll ? Math.min(Number(countRows[0].total) || 0, 5000) || query.pageSize : query.pageSize;
  const [rows] = await execute(
    `SELECT id, registration_code, full_name, organisation, role, email, phone, investor_type,
            forum_interest, focus_value_chains, ticket_size_range, notes, created_at
     FROM aairi_investor_interests ${whereSql} ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${pageSize} OFFSET ${raw.exportAll ? 0 : query.offset}`,
    params
  );
  return tableResult({
    items: rows.map((row) => ({
      ...row,
      forum_interest: typeof row.forum_interest === 'string' ? JSON.parse(row.forum_interest) : row.forum_interest,
      focus_value_chains:
        typeof row.focus_value_chains === 'string' ? JSON.parse(row.focus_value_chains) : row.focus_value_chains,
    })),
    total: countRows[0].total,
    query,
    appliedFilters: { search: query.search, from: query.from, to: query.to },
  });
}

module.exports = {
  create,
  list,
};
