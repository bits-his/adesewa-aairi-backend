const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

const RETIRED = [
  'foundation-diagnostic',
  'eight-week-online-bootcamp',
  'investor-forum-pathway',
  'qa-checkout-test',
];

function loadEnv() {
  const envPath = process.env.DOTENV_PATH
    ? path.resolve(process.cwd(), process.env.DOTENV_PATH)
    : path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: true });
    console.log(`Using ${envPath}`);
  }
}

function parseDatabaseUrl(raw) {
  if (!raw) return null;
  const parsed = new URL(raw);
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')).split('/')[0];
  const sslMode = (parsed.searchParams.get('ssl-mode') || parsed.searchParams.get('sslmode') || '').toUpperCase();
  const ssl =
    sslMode === 'REQUIRED' ||
    sslMode === 'VERIFY_CA' ||
    String(parsed.searchParams.get('ssl') || '').toLowerCase() === 'true';
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username || ''),
    password: decodeURIComponent(parsed.password || ''),
    database,
    ssl,
  };
}

function inList(values) {
  return values.map(() => '?').join(', ');
}

async function tableExists(conn, name) {
  const [rows] = await conn.execute(
    `SELECT 1 AS ok FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1`,
    [name]
  );
  return Boolean(rows[0]);
}

async function purge(conn) {
  const [fees] = await conn.execute(
    `SELECT id, slug, name, amount FROM aairi_fee_configurations WHERE slug IN (${inList(RETIRED)})`,
    RETIRED
  );
  if (!fees.length) {
    console.log('Retired plans are already gone.');
    return [];
  }

  const ids = fees.map((row) => row.id);
  const idSql = inList(ids);

  if (await tableExists(conn, 'aairi_applications')) {
    await conn.execute(`UPDATE aairi_applications SET selected_fee_id = NULL WHERE selected_fee_id IN (${idSql})`, ids);
  }

  const [invoices] = await conn.execute(`SELECT id FROM aairi_invoices WHERE fee_id IN (${idSql})`, ids);
  const invoiceIds = invoices.map((row) => row.id);

  if (invoiceIds.length) {
    const invSql = inList(invoiceIds);
    const [attempts] = await conn.execute(
      `SELECT id FROM aairi_payment_attempts WHERE invoice_id IN (${invSql})`,
      invoiceIds
    );
    const attemptIds = attempts.map((row) => row.id);

    if (attemptIds.length) {
      const attSql = inList(attemptIds);
      if (await tableExists(conn, 'aairi_payment_documents')) {
        await conn.execute(
          `DELETE d FROM aairi_payment_documents d
           INNER JOIN aairi_bank_transfer_submissions s ON s.id = d.submission_id
           WHERE s.attempt_id IN (${attSql})`,
          attemptIds
        );
      }
      if (await tableExists(conn, 'aairi_bank_transfer_submissions')) {
        await conn.execute(`DELETE FROM aairi_bank_transfer_submissions WHERE attempt_id IN (${attSql})`, attemptIds);
      }
      if (await tableExists(conn, 'aairi_payment_receipts')) {
        await conn.execute(
          `DELETE r FROM aairi_payment_receipts r
           INNER JOIN aairi_payments p ON p.id = r.payment_id
           WHERE p.attempt_id IN (${attSql}) OR p.invoice_id IN (${invSql})`,
          [...attemptIds, ...invoiceIds]
        );
      }
      if (await tableExists(conn, 'aairi_payments')) {
        await conn.execute(
          `DELETE FROM aairi_payments WHERE attempt_id IN (${attSql}) OR invoice_id IN (${invSql})`,
          [...attemptIds, ...invoiceIds]
        );
      }
      if (await tableExists(conn, 'aairi_payment_status_history')) {
        await conn.execute(`DELETE FROM aairi_payment_status_history WHERE attempt_id IN (${attSql})`, attemptIds);
      }
      await conn.execute(`DELETE FROM aairi_payment_attempts WHERE id IN (${attSql})`, attemptIds);
    }

    if (await tableExists(conn, 'aairi_invoice_access_tokens')) {
      await conn.execute(`DELETE FROM aairi_invoice_access_tokens WHERE invoice_id IN (${invSql})`, invoiceIds);
    }
    await conn.execute(`DELETE FROM aairi_invoices WHERE id IN (${invSql})`, invoiceIds);
  }

  await conn.execute(`DELETE FROM aairi_fee_versions WHERE fee_id IN (${idSql})`, ids);
  await conn.execute(`DELETE FROM aairi_fee_configurations WHERE id IN (${idSql})`, ids);
  return fees;
}

async function main() {
  loadEnv();
  const fromUrl = parseDatabaseUrl(process.env.DATABASE_URL);
  const sslRequested = String(process.env.DB_SSL || (fromUrl?.ssl ? 'true' : 'false')).toLowerCase() === 'true';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || fromUrl?.host || '127.0.0.1',
    port: Number(process.env.DB_PORT || fromUrl?.port) || 3306,
    user: process.env.DB_USER || fromUrl?.user,
    password: process.env.DB_PASSWORD || fromUrl?.password,
    database: process.env.DB_NAME || fromUrl?.database,
    timezone: 'Z',
    charset: 'utf8mb4',
    ssl: sslRequested ? { rejectUnauthorized: false } : undefined,
    allowPublicKeyRetrieval: !sslRequested,
  });

  try {
    console.log(`Connected to ${conn.config.host}/${conn.config.database}`);
    const deleted = await purge(conn);
    if (deleted.length) {
      console.log(
        'Deleted:',
        deleted.map((row) => `${row.slug} (USD ${row.amount})`).join('; ')
      );
    }
    const [remaining] = await conn.execute(
      'SELECT slug, name, amount, is_published, is_active FROM aairi_fee_configurations ORDER BY amount, name'
    );
    console.log(
      'Remaining fees:',
      remaining
        .map((row) => `${row.slug} ${row.amount} published=${row.is_published}`)
        .join('; ') || '(none)'
    );
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  });
}

module.exports = { RETIRED, purge };
