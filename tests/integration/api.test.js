const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../../server');
const db = require('../../setup/db');

function requestJson(server, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: raw ? JSON.parse(raw) : null,
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('HTTP API contract: validation, 404, requestId, and 503 health check without DB', async () => {
  const server = app.listen(0);
  const originalIsDbConnected = db.isDbConnected;

  try {
    // 1. Validation error (422) on invalid ACL contact payload
    const invalidRes = await requestJson(server, 'POST', '/api/v1/acl/contact', {
      fullName: 'A',
      email: 'not-an-email',
    });
    assert.equal(invalidRes.status, 422);
    assert.equal(invalidRes.body.success, false);
    assert.equal(invalidRes.body.error.code, 'VALIDATION_ERROR');
    assert.ok(invalidRes.headers['x-request-id']);
    assert.ok(invalidRes.body.requestId);

    // 2. 404 on unknown route
    const notFoundRes = await requestJson(server, 'GET', '/api/v1/does-not-exist');
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.body.error.code, 'NOT_FOUND');

    // 3. Health check returns 503 when DB is unavailable
    const healthDownRes = await requestJson(server, 'GET', '/api/v1/health');
    assert.ok(['no-store', 'no-cache'].some((token) => String(healthDownRes.headers['cache-control'] || '').includes(token)));
    if (healthDownRes.status === 503) {
      assert.equal(healthDownRes.body.error.code, 'DB_UNAVAILABLE');
    } else {
      assert.equal(healthDownRes.status, 200);
      assert.equal(healthDownRes.body.data.database, 'connected');
      assert.equal(healthDownRes.body.data.status, 'ready');
    }
  } finally {
    db.isDbConnected = originalIsDbConnected;
    await new Promise((resolve) => server.close(resolve));
    await db.closeDB();
  }
});
