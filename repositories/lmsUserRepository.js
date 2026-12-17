const { execute } = require('../setup/db');
const { mapLmsUser } = require('../utils/lmsMappers');

function rowToUser(row) {
  if (!row) return null;
  return {
    ...mapLmsUser(row),
    status: row.status,
    passwordHash: row.password_hash,
  };
}

async function findById(id) {
  const [rows] = await execute(
    `SELECT id, email, password_hash, full_name, role, title, organization, avatar_url, status
     FROM lms_users WHERE id = ? LIMIT 1`,
    [id]
  );
  return rowToUser(rows[0]);
}

async function findByEmail(email) {
  const normalized = email.trim().toLowerCase();
  const [rows] = await execute(
    `SELECT id, email, password_hash, full_name, role, title, organization, avatar_url, status
     FROM lms_users WHERE email = ? LIMIT 1`,
    [normalized]
  );
  return rowToUser(rows[0]);
}

async function create({ id, email, passwordHash, fullName, role, title, organization, avatarUrl }) {
  const normalized = email.trim().toLowerCase();
  await execute(
    `INSERT INTO lms_users (id, email, password_hash, full_name, role, title, organization, avatar_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      normalized,
      passwordHash,
      fullName,
      role,
      title || null,
      organization || null,
      avatarUrl || null,
    ]
  );
  return findById(id);
}

async function updatePasswordHash(id, passwordHash) {
  await execute('UPDATE lms_users SET password_hash = ? WHERE id = ?', [passwordHash, id]);
}

async function updateRole(id, role) {
  await execute('UPDATE lms_users SET role = ? WHERE id = ?', [role, id]);
}

async function upsertSeed(row) {
  await execute(
    `INSERT INTO lms_users (id, email, password_hash, full_name, role, title, organization, avatar_url, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
     ON DUPLICATE KEY UPDATE
       password_hash = VALUES(password_hash),
       full_name = VALUES(full_name),
       role = VALUES(role),
       title = VALUES(title),
       organization = VALUES(organization),
       avatar_url = VALUES(avatar_url),
       status = 'active'`,
    [
      row.id,
      row.email.trim().toLowerCase(),
      row.passwordHash,
      row.fullName,
      row.role,
      row.title || null,
      row.organization || null,
      row.avatarUrl || null,
    ]
  );
}

module.exports = {
  findById,
  findByEmail,
  create,
  updatePasswordHash,
  updateRole,
  upsertSeed,
};