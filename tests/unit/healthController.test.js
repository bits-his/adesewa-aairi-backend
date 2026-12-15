const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../setup/db');
const { getHealth } = require('../../controllers/healthController');

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    locals: { requestId: 'req_health' },
    headers,
    set(name, value) {
      headers[String(name).toLowerCase()] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('health returns 200 ready only when the database ping succeeds', async () => {
  const original = db.isDbConnected;
  db.isDbConnected = async () => true;
  try {
    const res = createMockRes();
    await getHealth({}, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.status, 'ready');
    assert.equal(res.body.data.database, 'connected');
    assert.match(String(res.headers['cache-control']), /no-store/);
  } finally {
    db.isDbConnected = original;
  }
});

test('health returns 503 when the database is unavailable', async () => {
  const original = db.isDbConnected;
  db.isDbConnected = async () => false;
  try {
    const res = createMockRes();
    await getHealth({}, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.error.code, 'DB_UNAVAILABLE');
    assert.match(String(res.headers['cache-control']), /no-store/);
  } finally {
    db.isDbConnected = original;
  }
});
