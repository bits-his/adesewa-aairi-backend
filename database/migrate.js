const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const env = require('../setup/env');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const SEEDS_DIR = path.join(__dirname, 'seeds');
const LOCK_NAME = 'acl_aairi_schema_migrations';

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function getMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    return [];
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

async function createConnection() {
  env.validateDbEnv();
  return mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.database,
    timezone: 'Z',
    charset: 'utf8mb4',
    multipleStatements: true,
    ssl: env.db.sslOptions,
    allowPublicKeyRetrieval: !env.db.ssl,
  });
}

async function ensureMigrationsTable(conn) {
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
}

async function acquireLock(conn) {
  const [rows] = await conn.execute('SELECT GET_LOCK(?, 10) AS acquired', [LOCK_NAME]);
  if (!rows[0] || rows[0].acquired !== 1) {
    throw new Error('Could not acquire migration lock. Another migration process may be running.');
  }
}

async function releaseLock(conn) {
  try {
    await conn.execute('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
  } catch {
    // Best-effort lock release
  }
}

async function ensureFeePlanColumns(conn) {
  const [tables] = await conn.execute(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'aairi_fee_configurations'`
  );
  if (!Number(tables[0].n)) return;

  const columns = [
    ['is_recommended', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['display_order', 'INT NOT NULL DEFAULT 0'],
    ['features_json', 'JSON NULL'],
    ['starts_on', 'DATE NULL'],
    ['ends_on', 'DATE NULL'],
  ];
  for (const [name, definition] of columns) {
    const [rows] = await conn.execute(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'aairi_fee_configurations' AND COLUMN_NAME = ?`,
      [name]
    );
    if (!Number(rows[0].n)) {
      console.log(`Adding missing column aairi_fee_configurations.${name}`);
      await conn.query(`ALTER TABLE aairi_fee_configurations ADD COLUMN ${name} ${definition}`);
    }
  }
}

async function ensureEnquiryStatus(conn) {
  const [tables] = await conn.execute(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'aairi_contact_enquiries'`
  );
  if (!Number(tables[0].n)) return;
  const [rows] = await conn.execute(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'aairi_contact_enquiries' AND COLUMN_NAME = 'status'`
  );
  if (!Number(rows[0].n)) {
    console.log('Adding missing column aairi_contact_enquiries.status');
    await conn.query(
      `ALTER TABLE aairi_contact_enquiries
       ADD COLUMN status ENUM('new', 'read', 'replied') NOT NULL DEFAULT 'new' AFTER message`
    );
  }
}

async function runMigrations() {
  const conn = await createConnection();
  try {
    await acquireLock(conn);
    await ensureMigrationsTable(conn);

    const [appliedRows] = await conn.execute('SELECT filename, checksum FROM schema_migrations');
    const appliedMap = new Map(appliedRows.map((row) => [row.filename, row.checksum]));

    const files = getMigrationFiles();
    let executedCount = 0;

    for (const filename of files) {
      const fullPath = path.join(MIGRATIONS_DIR, filename);
      const sql = fs.readFileSync(fullPath, 'utf8');
      const checksum = sha256(sql.replace(/\r\n/g, '\n'));

      if (appliedMap.has(filename)) {
        const existingChecksum = appliedMap.get(filename);
        if (existingChecksum !== checksum) {
          throw new Error(
            `Checksum mismatch for already-applied migration "${filename}". Do not edit applied migrations; create a new migration file instead.`
          );
        }
        continue;
      }

      console.log(`Applying migration: ${filename}`);
      try {
        await conn.query(sql);
        await conn.execute(
          'INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)',
          [filename, checksum]
        );
        executedCount += 1;
      } catch (err) {
        if (err.code === 'ER_DUP_FIELDNAME' || err.code === 'ER_DUP_KEYNAME') {
          console.warn(`Migration "${filename}" already present in schema; recording as applied.`);
          await conn.execute(
            'INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)',
            [filename, checksum]
          );
          executedCount += 1;
          continue;
        }
        console.error(
          `Migration "${filename}" failed: ${err.message}\n` +
            'NOTE: MySQL DDL statements perform implicit commits and cannot be rolled back with a transaction.\n' +
            'Recovery: Inspect the database state, fix or manually revert partial DDL changes if needed, then re-run `npm run db:migrate`.'
        );
        throw err;
      }
    }

    await ensureFeePlanColumns(conn);
    await ensureEnquiryStatus(conn);

    console.log(
      executedCount === 0
        ? 'Database schema is up to date (0 migrations applied).'
        : `Successfully applied ${executedCount} migration(s).`
    );
  } finally {
    await releaseLock(conn);
    await conn.end();
  }
}

async function printStatus() {
  const conn = await createConnection();
  try {
    await ensureMigrationsTable(conn);
    const [appliedRows] = await conn.execute(
      'SELECT filename, checksum, executed_at FROM schema_migrations ORDER BY filename ASC'
    );
    const appliedMap = new Map(appliedRows.map((row) => [row.filename, row]));
    const files = getMigrationFiles();

    console.log('Migration Status:');
    for (const filename of files) {
      const record = appliedMap.get(filename);
      if (record) {
        console.log(`  [APPLIED] ${filename} (${new Date(record.executed_at).toISOString()})`);
      } else {
        console.log(`  [PENDING] ${filename}`);
      }
    }
  } finally {
    await conn.end();
  }
}

async function runSeed() {
  if (env.nodeEnv === 'production') {
    throw new Error('Refusing to run development seeds in NODE_ENV=production.');
  }

  const conn = await createConnection();
  try {
    const seedFile = path.join(SEEDS_DIR, 'dev_seed.sql');
    if (!fs.existsSync(seedFile)) {
      console.log('No seed file found.');
      return;
    }
    const sql = fs.readFileSync(seedFile, 'utf8');
    await conn.query(sql);
    console.log('Development seed data applied.');

    const lmsSeedPath = path.join(__dirname, '..', 'scripts', 'seedLms.js');
    if (fs.existsSync(lmsSeedPath)) {
      const { seedLms } = require(lmsSeedPath);
      await seedLms();
    }

    const demoSeedPath = path.join(__dirname, '..', 'scripts', 'seedDemoCollections.js');
    if (fs.existsSync(demoSeedPath)) {
      const { seedDemoCollections } = require(demoSeedPath);
      await seedDemoCollections();
    }
  } finally {
    await conn.end();
  }
}

async function main() {
  const command = process.argv[2] || 'up';
  if (command === 'up') {
    await runMigrations();
  } else if (command === 'status') {
    await printStatus();
  } else if (command === 'seed') {
    await runSeed();
  } else {
    throw new Error(`Unknown migration command "${command}". Use "up", "status", or "seed".`);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Migration error:', err.message);
    process.exit(1);
  });
}

module.exports = {
  runMigrations,
  printStatus,
  runSeed,
};
