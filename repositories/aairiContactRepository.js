const { execute } = require('../setup/db');
const { parseTableQuery, applyDateRange, tableResult } = require('../utils/tableQuery');

async function create({
  enquiryCode,
  fullName,
  organisation = null,
  email,
  category,
  message,
  ipHash = null,
  legacyMongoId = null,
}) {
  const normalizedEmail = email.trim().toLowerCase();
  const [result] = await execute(
    `INSERT INTO aairi_contact_enquiries (
      enquiry_code, full_name, organisation, email, category, message, ip_hash, legacy_mongo_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      enquiryCode,
      fullName,
      organisation || null,
      normalizedEmail,
      category,
      message,
      ipHash || null,
      legacyMongoId || null,
    ]
  );

  const [rows] = await execute(
    'SELECT id, enquiry_code, created_at FROM aairi_contact_enquiries WHERE id = ? LIMIT 1',
    [result.insertId]
  );

  const row = rows[0];
  return {
    id: row.id,
    enquiryCode: row.enquiry_code,
    createdAt: new Date(row.created_at),
  };
}

async function list(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'created_at',
      enquiry_code: 'enquiry_code',
      full_name: 'full_name',
      email: 'email',
      organisation: 'organisation',
      category: 'category',
      status: 'status',
    },
  });
  const where = [];
  const params = [];
  if (query.like) {
    where.push('(enquiry_code LIKE ? OR full_name LIKE ? OR email LIKE ? OR organisation LIKE ? OR message LIKE ?)');
    params.push(query.like, query.like, query.like, query.like, query.like);
  }
  if (query.category || raw.category) {
    where.push('category = ?');
    params.push(query.category || raw.category);
  }
  if (query.status) {
    where.push('status = ?');
    params.push(query.status);
  }
  applyDateRange(where, params, 'created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [countRows] = await execute(`SELECT COUNT(*) AS total FROM aairi_contact_enquiries ${whereSql}`, params);
  const pageSize = raw.exportAll ? Math.min(Number(countRows[0].total) || 0, 5000) || query.pageSize : query.pageSize;
  const offset = raw.exportAll ? 0 : query.offset;
  let rows;
  try {
    [rows] = await execute(
      `SELECT id, enquiry_code, full_name, organisation, email, category, message, status, created_at
       FROM aairi_contact_enquiries ${whereSql} ORDER BY ${query.sortCol} ${query.sortOrder} LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );
  } catch (err) {
    if (err.code !== 'ER_BAD_FIELD_ERROR') throw err;
    [rows] = await execute(
      `SELECT id, enquiry_code, full_name, organisation, email, category, message, created_at
       FROM aairi_contact_enquiries ${whereSql} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );
  }
  return tableResult({
    items: rows,
    total: countRows[0].total,
    query: { ...query, pageSize: raw.exportAll ? pageSize : query.pageSize },
    appliedFilters: { search: query.search, category: query.category, status: query.status, from: query.from, to: query.to },
  });
}

async function bulkSetStatus(ids, status) {
  const clean = (ids || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
  if (!clean.length) return 0;
  await execute(
    `UPDATE aairi_contact_enquiries SET status = ? WHERE id IN (${clean.map(() => '?').join(',')})`,
    [status, ...clean]
  );
  return clean.length;
}

async function findById(id) {
  const [rows] = await execute(
    `SELECT id, enquiry_code, full_name, organisation, email, category, message, status, created_at
     FROM aairi_contact_enquiries WHERE id = ? LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function findByCode(enquiryCode) {
  const [rows] = await execute(
    `SELECT id, enquiry_code, full_name, organisation, email, category, message, status, created_at
     FROM aairi_contact_enquiries WHERE enquiry_code = ? LIMIT 1`,
    [enquiryCode]
  );
  return rows[0] || null;
}

async function setStatus(id, status) {
  await execute('UPDATE aairi_contact_enquiries SET status = ? WHERE id = ?', [status, id]);
}

async function listReplies(enquiryId) {
  const [rows] = await execute(
    `SELECT r.id, r.to_email, r.subject, r.body, r.delivery, r.created_at, u.full_name AS actor_name
     FROM aairi_enquiry_replies r
     LEFT JOIN admin_users u ON u.id = r.actor_id
     WHERE r.enquiry_id = ?
     ORDER BY r.created_at ASC`,
    [enquiryId]
  );
  return rows;
}

async function addReply({ enquiryId, actorId, toEmail, subject, body, delivery, errorMessage }) {
  const [result] = await execute(
    `INSERT INTO aairi_enquiry_replies
      (enquiry_id, actor_id, to_email, subject, body, delivery, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [enquiryId, actorId || null, toEmail, subject, body, delivery, errorMessage || null]
  );
  await execute("UPDATE aairi_contact_enquiries SET status = 'replied' WHERE id = ?", [enquiryId]);
  return result.insertId;
}

module.exports = {
  create,
  list,
  findById,
  findByCode,
  setStatus,
  bulkSetStatus,
  listReplies,
  addReply,
};
