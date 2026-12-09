const { execute } = require('../setup/db');

function parsePayload(row) {
  const payload =
    typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  return payload;
}

function mapRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    email: row.email,
    status: row.status,
    payload: parsePayload(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function list({ userId, email } = {}) {
  let sql = 'SELECT * FROM lms_bootcamp_applications WHERE 1=1';
  const params = [];
  if (userId) {
    sql += ' AND user_id = ?';
    params.push(userId);
  }
  if (email) {
    sql += ' AND email = ?';
    params.push(email.trim().toLowerCase());
  }
  sql += ' ORDER BY updated_at DESC';
  const [rows] = await execute(sql, params);
  return rows.map(mapRow);
}

async function findById(id) {
  const [rows] = await execute(
    'SELECT * FROM lms_bootcamp_applications WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

async function create({ id, userId, email, status, payload }) {
  await execute(
    `INSERT INTO lms_bootcamp_applications (id, user_id, email, status, payload)
     VALUES (?, ?, ?, ?, ?)`,
    [id, userId || null, email.trim().toLowerCase(), status, JSON.stringify(payload)]
  );
  return findById(id);
}

async function update(id, { status, payload, userId, email }) {
  const existing = await findById(id);
  if (!existing) return null;

  const nextStatus = status ?? existing.status;
  const nextPayload = payload ?? existing.payload;
  const nextUserId = userId !== undefined ? userId : existing.userId;
  const nextEmail = (email ?? existing.email).trim().toLowerCase();

  await execute(
    `UPDATE lms_bootcamp_applications
     SET status = ?, payload = ?, user_id = ?, email = ?
     WHERE id = ?`,
    [nextStatus, JSON.stringify(nextPayload), nextUserId, nextEmail, id]
  );
  return findById(id);
}

async function upsertSeedRow(row) {
  await execute(
    `INSERT INTO lms_bootcamp_applications (id, user_id, email, status, payload, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       email = VALUES(email),
       status = VALUES(status),
       payload = VALUES(payload),
       updated_at = VALUES(updated_at)`,
    [
      row.id,
      row.userId,
      row.email,
      row.status,
      JSON.stringify(row.payload),
      row.createdAt ? new Date(row.createdAt) : new Date(),
      row.updatedAt ? new Date(row.updatedAt) : new Date(),
    ]
  );
}

module.exports = {
  list,
  findById,
  create,
  update,
  upsertSeedRow,
};