/**
 * Standalone LMS schema bootstrap: applies migration 016 + LMS seed only.
 * Use when full migrations 001–015 are not required or fail on your MariaDB instance.
 *
 *   node scripts/initLmsDb.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const env = require('../setup/env');

const MIGRATION_FILE = '016_create_lms_tables.sql';

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

async function main() {
  env.validateDbEnv();
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.database,
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        filename VARCHAR(255) NOT NULL,
        checksum CHAR(64) NOT NULL,
        executed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_schema_migrations_filename (filename)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const fullPath = path.join(__dirname, '../database/migrations', MIGRATION_FILE);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = sha256(sql.replace(/\r\n/g, '\n'));

    const [applied] = await conn.execute(
      'SELECT filename FROM schema_migrations WHERE filename = ? LIMIT 1',
      [MIGRATION_FILE]
    );

    if (applied.length === 0) {
      console.log(`Applying ${MIGRATION_FILE}…`);
      await conn.query(sql);
      await conn.execute(
        'INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)',
        [MIGRATION_FILE, checksum]
      );
    } else {
      console.log(`${MIGRATION_FILE} already recorded; skipping DDL.`);
    }
  } finally {
    await conn.end();
  }

  const { seedLms } = require('./seedLms');
  await seedLms();
  const { seedDemoCollections } = require('./seedDemoCollections');
  await seedDemoCollections();
  console.log('LMS database ready.');
}

main().catch((err) => {
  console.error('initLmsDb failed:', err.message);
  process.exit(1);
});