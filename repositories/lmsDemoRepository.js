const crypto = require('crypto');
const { execute, withTransaction } = require('../setup/db');

function parsePayload(row) {
  if (!row) return null;
  const payload =
    typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  return payload;
}

async function getAll(keys) {
  let sql = 'SELECT collection_key, payload FROM lms_demo_collections';
  const params = [];
  if (keys && keys.length > 0) {
    const placeholders = keys.map(() => '?').join(',');
    sql += ` WHERE collection_key IN (${placeholders})`;
    params.push(...keys);
  }
  sql += ' ORDER BY collection_key ASC';
  const [rows] = await execute(sql, params);
  const out = {};
  for (const row of rows) {
    out[row.collection_key] = parsePayload(row);
  }
  return out;
}

async function get(key) {
  const [rows] = await execute(
    'SELECT collection_key, payload FROM lms_demo_collections WHERE collection_key = ? LIMIT 1',
    [key]
  );
  if (!rows[0]) return null;
  return parsePayload(rows[0]);
}

async function put(key, payload) {
  await execute(
    `INSERT INTO lms_demo_collections (collection_key, payload)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
    [key, JSON.stringify(payload)]
  );
  return get(key);
}

function readinessKey(participantId) {
  return `readiness:${participantId}`;
}

async function getReadiness(participantId) {
  return get(readinessKey(participantId));
}

async function putReadiness(participantId, items) {
  return put(readinessKey(participantId), items);
}

async function appendMentorshipMessage({ allocationId, author, body, authorName, kind }) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      'SELECT payload FROM lms_demo_collections WHERE collection_key = ? FOR UPDATE',
      ['mentorshipMessages']
    );
    if (!rows[0]) {
      throw new Error('mentorshipMessages collection is not seeded.');
    }
    const messages = parsePayload(rows[0]);
    if (!Array.isArray(messages)) {
      throw new Error('mentorshipMessages payload must be an array.');
    }

    const next = {
      id: `msg-${crypto.randomBytes(4).toString('hex')}`,
      allocationId,
      author,
      authorName: authorName || (author === 'mentor' ? 'Mentor' : 'Participant'),
      body,
      kind: kind || (author === 'participant' ? 'question' : 'guidance'),
      sentAt:
        new Intl.DateTimeFormat('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date()) + ' WAT',
    };

    messages.push(next);
    await conn.execute(
      `INSERT INTO lms_demo_collections (collection_key, payload)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
      ['mentorshipMessages', JSON.stringify(messages)]
    );
    return next;
  });
}

async function verifyCertificate(query) {
  const certificates = await get('issuedCertificates');
  if (!Array.isArray(certificates)) return null;
  const needle = String(query || '')
    .trim()
    .toUpperCase();
  if (!needle) return null;
  return (
    certificates.find(
      (item) =>
        item.status === 'Issued' &&
        (String(item.verificationCode).toUpperCase() === needle ||
          String(item.code).toUpperCase() === needle)
    ) ?? null
  );
}

module.exports = {
  getAll,
  get,
  put,
  getReadiness,
  putReadiness,
  appendMentorshipMessage,
  verifyCertificate,
  readinessKey,
};