const crypto = require('crypto');
const { execute } = require('../setup/db');

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function keyFromRequest(req) {
  const header = req.get('Idempotency-Key') || req.get('idempotency-key');
  const trimmed = String(header || '').trim();
  return trimmed.slice(0, 120) || null;
}

function requestHash(req) {
  return sha256(JSON.stringify(req.validatedBody || req.body || {}));
}

async function findRow(scope, keyHash) {
  try {
    const [rows] = await execute(
      'SELECT * FROM aairi_idempotency_keys WHERE scope = ? AND key_hash = ? LIMIT 1',
      [scope, keyHash]
    );
    return rows[0] || null;
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return null;
    throw err;
  }
}

function conflict(message) {
  const err = new Error(message);
  err.statusCode = 409;
  err.code = 'IDEMPOTENCY_CONFLICT';
  return err;
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function begin(scope, req) {
  const key = keyFromRequest(req);
  if (!key) return { key: null, replay: null };

  const keyHash = sha256(`${scope}:${key}`);
  const hash = requestHash(req);

  try {
    await execute(
      `INSERT INTO aairi_idempotency_keys (scope, key_hash, request_hash) VALUES (?, ?, ?)`,
      [scope, keyHash, hash]
    );
    return { key, keyHash, replay: null };
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return { key, keyHash, replay: null };
    if (err.code !== 'ER_DUP_ENTRY') throw err;
  }

  for (let i = 0; i < 6; i += 1) {
    const row = await findRow(scope, keyHash);
    if (!row) break;
    if (row.request_hash !== hash) {
      throw conflict('This request does not match the original submission.');
    }
    if (row.response_json) {
      return {
        key,
        keyHash,
        replay: {
          statusCode: row.status_code || 200,
          body: typeof row.response_json === 'string' ? JSON.parse(row.response_json) : row.response_json,
        },
      };
    }
    await sleep(200);
  }

  return { key, keyHash, replay: null };
}

async function store(scope, keyHash, statusCode, body) {
  if (!keyHash) return;
  try {
    await execute(
      `UPDATE aairi_idempotency_keys
       SET status_code = ?, response_json = ?
       WHERE scope = ? AND key_hash = ?`,
      [statusCode, JSON.stringify(body), scope, keyHash]
    );
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return;
    throw err;
  }
}

module.exports = {
  begin,
  store,
};
