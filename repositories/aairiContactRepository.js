const { execute } = require('../setup/db');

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

async function list({ search, category, status, from, to, page = 1, pageSize = 20 } = {}) {
  const limit = Math.min(Math.max(Number(pageSize) || 20, 1), 100);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = [];
  const params = [];
  if (search) {
    where.push('(enquiry_code LIKE ? OR full_name LIKE ? OR email LIKE ? OR organisation LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (category) {
    where.push('category = ?');
    params.push(category);
  }
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (from) {
    where.push('created_at >= ?');
    params.push(`${String(from).slice(0, 10)} 00:00:00`);
  }
  if (to) {
    where.push('created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    params.push(`${String(to).slice(0, 10)}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [countRows] = await execute(`SELECT COUNT(*) AS total FROM aairi_contact_enquiries ${whereSql}`, params);
  let rows;
  try {
    [rows] = await execute(
      `SELECT id, enquiry_code, full_name, organisation, email, category, message, status, created_at
       FROM aairi_contact_enquiries ${whereSql} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );
  } catch (err) {
    if (err.code !== 'ER_BAD_FIELD_ERROR') throw err;
    [rows] = await execute(
      `SELECT id, enquiry_code, full_name, organisation, email, category, message, created_at
       FROM aairi_contact_enquiries ${whereSql} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );
  }
  return { items: rows, total: Number(countRows[0].total), page: Math.max(Number(page) || 1, 1), pageSize: limit };
}

async function findById(id) {
  const [rows] = await execute(
    `SELECT id, enquiry_code, full_name, organisation, email, category, message, status, created_at
     FROM aairi_contact_enquiries WHERE id = ? LIMIT 1`,
    [id]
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
  setStatus,
  listReplies,
  addReply,
};
