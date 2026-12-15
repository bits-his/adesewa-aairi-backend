const mysql = require('mysql2/promise');
const env = require('./env');

let pool = null;

function createPool() {
  env.validateDbEnv();

  return mysql.createPool({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.database,
    waitForConnections: true,
    connectionLimit: env.db.connectionLimit,
    queueLimit: 0,
    connectTimeout: 20000,
    timezone: 'Z',
    charset: 'utf8mb4',
    ssl: env.db.sslOptions,
    allowPublicKeyRetrieval: !env.db.ssl,
  });
}

function getPool() {
  if (!pool) {
    pool = createPool();
  }
  return pool;
}

async function initDB() {
  const activePool = getPool();
  await activePool.execute('SELECT 1');
  console.log(`MySQL pool connected: ${env.db.database}`);
  return activePool;
}

async function isDbConnected(timeoutMs = 3000) {
  try {
    const activePool = getPool();
    await Promise.race([
      activePool.execute('SELECT 1'),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('DB_PING_TIMEOUT')), timeoutMs);
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function execute(sql, params = []) {
  const activePool = getPool();
  return activePool.execute(sql, params);
}

async function withTransaction(callback) {
  const activePool = getPool();
  const connection = await activePool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (err) {
    try {
      await connection.rollback();
    } catch {
      // Ignore rollback errors if connection is already lost
    }
    throw err;
  } finally {
    connection.release();
  }
}

async function closeDB() {
  if (pool) {
    const closingPool = pool;
    pool = null;
    await closingPool.end();
  }
}

module.exports = {
  getPool,
  initDB,
  isDbConnected,
  execute,
  withTransaction,
  closeDB,
};
