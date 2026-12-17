const { execute } = require('../setup/db');
const { parseTableQuery, applyDateRange, tableResult } = require('../utils/tableQuery');

function parseJson(value) {
  if (value == null) return null;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

function parseFeatures(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item).trim()).filter(Boolean);
    } catch {
      return value
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function mapFee(row) {
  if (!row) return null;
  return {
    ...row,
    is_recommended: Boolean(row.is_recommended),
    is_published: Boolean(row.is_published),
    is_active: Boolean(row.is_active),
    features: parseFeatures(row.features_json),
  };
}

function isoDate(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) {
    const shifted = new Date(value.getTime() - value.getTimezoneOffset() * 60000);
    return shifted.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

function calendarTodayLagos(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(date);
}

function sortPlans(rows) {
  return [...rows].sort((a, b) => {
    const start = isoDate(a.starts_on).localeCompare(isoDate(b.starts_on));
    if (start !== 0) return start;
    const order = Number(a.display_order || 0) - Number(b.display_order || 0);
    if (order !== 0) return order;
    return Number(a.amount) - Number(b.amount);
  });
}

function resolveCurrentPlan(plans, today = calendarTodayLagos()) {
  const dated = (plans || []).filter((plan) => plan.starts_on && plan.ends_on);
  const matching = dated
    .filter((plan) => isoDate(plan.starts_on) <= today && today <= isoDate(plan.ends_on))
    .sort((a, b) => isoDate(b.starts_on).localeCompare(isoDate(a.starts_on)));
  if (matching[0]) return matching[0];
  const upcoming = dated
    .filter((plan) => isoDate(plan.starts_on) > today)
    .sort((a, b) => isoDate(a.starts_on).localeCompare(isoDate(b.starts_on)));
  if (upcoming[0]) return upcoming[0];
  const past = dated
    .filter((plan) => isoDate(plan.ends_on) < today)
    .sort((a, b) => isoDate(b.ends_on).localeCompare(isoDate(a.ends_on)));
  return past[0] || dated[0] || plans[0] || null;
}

async function listFees() {
  try {
    const [rows] = await execute(
      `SELECT * FROM aairi_fee_configurations ORDER BY amount ASC, name ASC`
    );
    return sortPlans(rows.map(mapFee));
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') {
      console.error('aairi_fee_configurations is missing. Run npm run db:migrate.');
      return [];
    }
    throw err;
  }
}

async function listPublishedPlans() {
  try {
    const [rows] = await execute(
      `SELECT * FROM aairi_fee_configurations WHERE is_published = 1 AND is_active = 1`
    );
    return sortPlans(rows.map(mapFee));
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') {
      console.error('aairi_fee_configurations is missing. Run npm run db:migrate.');
      return [];
    }
    throw err;
  }
}

async function findFeeById(id) {
  const [rows] = await execute('SELECT * FROM aairi_fee_configurations WHERE id = ? LIMIT 1', [id]);
  return mapFee(rows[0]);
}

async function findFeeBySlug(slug) {
  const [rows] = await execute('SELECT * FROM aairi_fee_configurations WHERE slug = ? LIMIT 1', [slug]);
  return mapFee(rows[0]);
}

async function clearRecommended(exceptId) {
  if (exceptId) {
    await execute('UPDATE aairi_fee_configurations SET is_recommended = 0 WHERE id <> ?', [exceptId]);
    return;
  }
  await execute('UPDATE aairi_fee_configurations SET is_recommended = 0');
}

async function createFee(data) {
  const features = parseFeatures(data.features);
  if (data.isRecommended) await clearRecommended();
  const [result] = await execute(
    `INSERT INTO aairi_fee_configurations
      (slug, name, description, features_json, programme_phase, currency, amount, is_active, is_published,
       is_recommended, display_order, starts_on, ends_on, flutterwave_enabled, bank_transfer_enabled, current_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 1)`,
    [
      data.slug,
      data.name,
      data.description || null,
      JSON.stringify(features),
      data.programmePhase || null,
      data.currency,
      data.amount,
      data.isActive ? 1 : 0,
      data.isRecommended ? 1 : 0,
      Number(data.displayOrder) || 0,
      data.startsOn || data.starts_on || null,
      data.endsOn || data.ends_on || null,
      data.flutterwaveEnabled === false ? 0 : 1,
      data.bankTransferEnabled === false ? 0 : 1,
    ]
  );
  const feeId = result.insertId;
  await execute(
    `INSERT INTO aairi_fee_versions (fee_id, version_no, name, amount, currency, snapshot)
     VALUES (?, 1, ?, ?, ?, ?)`,
    [feeId, data.name, data.amount, data.currency, JSON.stringify(data)]
  );
  return findFeeById(feeId);
}

async function updateFee(id, data) {
  const features = parseFeatures(data.features ?? data.features_json);
  if (data.isRecommended) await clearRecommended(id);
  await execute(
    `UPDATE aairi_fee_configurations
     SET name = ?, description = ?, features_json = ?, programme_phase = ?, currency = ?, amount = ?, is_active = ?,
         is_recommended = ?, display_order = ?, starts_on = ?, ends_on = ?, flutterwave_enabled = ?, bank_transfer_enabled = ?
     WHERE id = ?`,
    [
      data.name,
      data.description || null,
      JSON.stringify(features),
      data.programmePhase || data.programme_phase || null,
      data.currency,
      data.amount,
      data.isActive === false || data.is_active === 0 ? 0 : 1,
      data.isRecommended || data.is_recommended ? 1 : 0,
      Number(data.displayOrder ?? data.display_order) || 0,
      data.startsOn || data.starts_on || null,
      data.endsOn || data.ends_on || null,
      data.flutterwaveEnabled === false || data.flutterwave_enabled === 0 ? 0 : 1,
      data.bankTransferEnabled === false || data.bank_transfer_enabled === 0 ? 0 : 1,
      id,
    ]
  );
  return findFeeById(id);
}

async function setRecommended(id) {
  const fee = await findFeeById(id);
  if (!fee) return null;
  await clearRecommended(id);
  await execute('UPDATE aairi_fee_configurations SET is_recommended = 1 WHERE id = ?', [id]);
  return findFeeById(id);
}

async function publishFee(id) {
  const fee = await findFeeById(id);
  if (!fee) return null;
  const nextVersion = Number(fee.current_version) + 1;
  await execute(
    `INSERT INTO aairi_fee_versions (fee_id, version_no, name, amount, currency, snapshot)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      nextVersion,
      fee.name,
      fee.amount,
      fee.currency,
      JSON.stringify({
        name: fee.name,
        amount: fee.amount,
        currency: fee.currency,
        description: fee.description,
      }),
    ]
  );
  await execute(
    `UPDATE aairi_fee_configurations SET is_published = 1, current_version = ? WHERE id = ?`,
    [nextVersion, id]
  );
  const [versions] = await execute(
    'SELECT * FROM aairi_fee_versions WHERE fee_id = ? AND version_no = ? LIMIT 1',
    [id, nextVersion]
  );
  return { fee: await findFeeById(id), version: versions[0] };
}

async function currentFeeVersion(feeId) {
  const fee = await findFeeById(feeId);
  if (!fee) return null;
  const [rows] = await execute(
    'SELECT * FROM aairi_fee_versions WHERE fee_id = ? AND version_no = ? LIMIT 1',
    [feeId, fee.current_version]
  );
  return rows[0] || null;
}

async function createInvoice(data) {
  const [result] = await execute(
    `INSERT INTO aairi_invoices
      (invoice_number, application_id, fee_id, fee_version_id, amount_due, currency, status,
       due_at, description, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'unpaid', ?, ?, ?)`,
    [
      data.invoiceNumber,
      data.applicationId,
      data.feeId,
      data.feeVersionId,
      data.amountDue,
      data.currency,
      data.dueAt || null,
      data.description,
      data.createdBy || null,
    ]
  );
  return findInvoiceById(result.insertId);
}

async function findInvoiceById(id) {
  const [rows] = await execute(
    `SELECT i.*, a.reference_number AS application_reference, a.applicant_email, a.enterprise_name,
            a.payload AS application_payload, f.name AS fee_name
     FROM aairi_invoices i
     INNER JOIN aairi_applications a ON a.id = i.application_id
     INNER JOIN aairi_fee_configurations f ON f.id = i.fee_id
     WHERE i.id = ? LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function findInvoiceByNumber(invoiceNumber) {
  const [rows] = await execute('SELECT id FROM aairi_invoices WHERE invoice_number = ? LIMIT 1', [
    invoiceNumber,
  ]);
  return rows[0] ? findInvoiceById(rows[0].id) : null;
}

async function listInvoicesForApplication(applicationId) {
  const [rows] = await execute(
    `SELECT i.*, f.name AS fee_name
     FROM aairi_invoices i
     INNER JOIN aairi_fee_configurations f ON f.id = i.fee_id
     WHERE i.application_id = ?
     ORDER BY i.created_at DESC`,
    [applicationId]
  );
  return rows;
}

async function listInvoices(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'i.created_at',
      invoice_number: 'i.invoice_number',
      status: 'i.status',
      amount_due: 'i.amount_due',
      enterprise_name: 'a.enterprise_name',
    },
  });
  const where = [];
  const params = [];
  if (query.status) {
    where.push('i.status = ?');
    params.push(query.status);
  }
  if (query.like) {
    where.push(
      '(i.invoice_number LIKE ? OR a.reference_number LIKE ? OR a.enterprise_name LIKE ? OR a.applicant_email LIKE ?)'
    );
    params.push(query.like, query.like, query.like, query.like);
  }
  applyDateRange(where, params, 'i.created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const fromSql = `FROM aairi_invoices i
     INNER JOIN aairi_applications a ON a.id = i.application_id
     INNER JOIN aairi_fee_configurations f ON f.id = i.fee_id`;
  const [countRows] = await execute(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, params);
  const pageSize = raw.exportAll ? Math.min(Number(countRows[0].total) || 0, 5000) || query.pageSize : query.pageSize;
  const [rows] = await execute(
    `SELECT i.*, a.reference_number AS application_reference, a.applicant_email, a.enterprise_name, f.name AS fee_name
     ${fromSql} ${whereSql}
     ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${pageSize} OFFSET ${raw.exportAll ? 0 : query.offset}`,
    params
  );
  return tableResult({ items: rows, total: countRows[0].total, query, appliedFilters: { search: query.search, status: query.status } });
}

async function saveInvoiceToken(invoiceId, tokenHash, expiresAt) {
  await execute(
    `INSERT INTO aairi_invoice_access_tokens (invoice_id, token_hash, expires_at) VALUES (?, ?, ?)`,
    [invoiceId, tokenHash, expiresAt]
  );
}

async function findInvoiceByAccessTokenHash(tokenHash) {
  const [rows] = await execute(
    `SELECT invoice_id FROM aairi_invoice_access_tokens
     WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP(3)
     LIMIT 1`,
    [tokenHash]
  );
  return rows[0] ? findInvoiceById(rows[0].invoice_id) : null;
}

async function createAttempt(data) {
  const [result] = await execute(
    `INSERT INTO aairi_payment_attempts
      (invoice_id, reference, method, provider, expected_amount, expected_currency, status, checkout_url, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.invoiceId,
      data.reference,
      data.method,
      data.provider || null,
      data.expectedAmount,
      data.expectedCurrency,
      data.status,
      data.checkoutUrl || null,
      data.expiresAt || null,
    ]
  );
  return findAttemptById(result.insertId);
}

async function findAttemptById(id) {
  const [rows] = await execute('SELECT * FROM aairi_payment_attempts WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

async function findAttemptByReference(reference) {
  const [rows] = await execute('SELECT * FROM aairi_payment_attempts WHERE reference = ? LIMIT 1', [
    reference,
  ]);
  return rows[0] || null;
}

async function updateAttempt(id, fields) {
  const sets = [];
  const params = [];
  for (const [key, value] of Object.entries(fields)) {
    sets.push(`${key} = ?`);
    params.push(value);
  }
  params.push(id);
  await execute(`UPDATE aairi_payment_attempts SET ${sets.join(', ')} WHERE id = ?`, params);
  return findAttemptById(id);
}

async function addAttemptHistory(attemptId, fromStatus, toStatus, actorId, reason) {
  await execute(
    `INSERT INTO aairi_payment_status_history (attempt_id, from_status, to_status, actor_id, reason)
     VALUES (?, ?, ?, ?, ?)`,
    [attemptId, fromStatus || null, toStatus, actorId || null, reason || null]
  );
}

async function createVerifiedPayment(data) {
  const [result] = await execute(
    `INSERT INTO aairi_payments
      (invoice_id, attempt_id, payment_reference, method, provider_tx_id, amount_received, currency, verified_by, settlement_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.invoiceId,
      data.attemptId,
      data.paymentReference,
      data.method,
      data.providerTxId || null,
      data.amountReceived,
      data.currency,
      data.verifiedBy || null,
      data.settlementStatus || null,
    ]
  );
  const [rows] = await execute('SELECT * FROM aairi_payments WHERE id = ? LIMIT 1', [result.insertId]);
  return rows[0];
}

async function findPaymentByAttempt(attemptId) {
  const [rows] = await execute('SELECT * FROM aairi_payments WHERE attempt_id = ? LIMIT 1', [
    attemptId,
  ]);
  return rows[0] || null;
}

async function markInvoicePaid(invoiceId, amountPaid) {
  await execute(
    `UPDATE aairi_invoices
     SET amount_paid = ?, status = 'paid', paid_at = CURRENT_TIMESTAMP(3)
     WHERE id = ?`,
    [amountPaid, invoiceId]
  );
}

async function createReceipt(data) {
  await execute(
    `INSERT INTO aairi_payment_receipts (receipt_number, payment_id, snapshot) VALUES (?, ?, ?)`,
    [data.receiptNumber, data.paymentId, JSON.stringify(data.snapshot)]
  );
}

async function findReceiptByPayment(paymentId) {
  const [rows] = await execute('SELECT * FROM aairi_payment_receipts WHERE payment_id = ? LIMIT 1', [
    paymentId,
  ]);
  if (!rows[0]) return null;
  return { ...rows[0], snapshot: parseJson(rows[0].snapshot) };
}

async function findLatestReceiptForInvoice(invoiceId) {
  const [rows] = await execute(
    `SELECT r.receipt_number, r.snapshot, p.reference AS attempt_reference, pay.amount_received, pay.currency,
            pay.created_at AS collected_at, pay.method
     FROM aairi_payment_receipts r
     INNER JOIN aairi_payments pay ON pay.id = r.payment_id
     INNER JOIN aairi_payment_attempts p ON p.id = pay.attempt_id
     WHERE pay.invoice_id = ?
     ORDER BY r.id DESC
     LIMIT 1`,
    [invoiceId]
  );
  if (!rows[0]) return null;
  return { ...rows[0], snapshot: parseJson(rows[0].snapshot) };
}

async function listAttempts(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'p.created_at',
      reference: 'p.reference',
      status: 'p.status',
      method: 'p.method',
      expected_amount: 'p.expected_amount',
      enterprise_name: 'a.enterprise_name',
    },
  });
  const where = [];
  const params = [];
  if (query.status || query.paymentStatus) {
    where.push('p.status = ?');
    params.push(query.status || query.paymentStatus);
  }
  if (query.like) {
    where.push(
      '(p.reference LIKE ? OR i.invoice_number LIKE ? OR a.enterprise_name LIKE ? OR a.reference_number LIKE ? OR IFNULL(r.receipt_number, "") LIKE ?)'
    );
    params.push(query.like, query.like, query.like, query.like, query.like);
  }
  applyDateRange(where, params, 'p.created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const fromSql = `FROM aairi_payment_attempts p
     INNER JOIN aairi_invoices i ON i.id = p.invoice_id
     INNER JOIN aairi_applications a ON a.id = i.application_id
     INNER JOIN aairi_fee_configurations f ON f.id = i.fee_id
     LEFT JOIN aairi_payments pay ON pay.attempt_id = p.id
     LEFT JOIN aairi_payment_receipts r ON r.payment_id = pay.id`;
  const [countRows] = await execute(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, params);
  const pageSize = raw.exportAll ? Math.min(Number(countRows[0].total) || 0, 5000) || query.pageSize : query.pageSize;
  const [rows] = await execute(
    `SELECT p.*, i.invoice_number, i.status AS invoice_status, i.currency AS invoice_currency,
            a.reference_number AS application_reference, a.enterprise_name, a.applicant_email, f.name AS fee_name,
            pay.amount_received, pay.payment_reference, pay.created_at AS collected_at, r.receipt_number
     ${fromSql} ${whereSql}
     ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${pageSize} OFFSET ${raw.exportAll ? 0 : query.offset}`,
    params
  );
  return tableResult({ items: rows, total: countRows[0].total, query, appliedFilters: { search: query.search, status: query.status || query.paymentStatus } });
}

async function findOpenAttempt(invoiceId, method) {
  const [rows] = await execute(
    `SELECT * FROM aairi_payment_attempts
     WHERE invoice_id = ? AND method = ?
       AND status IN ('initiated', 'pending', 'awaiting_proof', 'awaiting_verification')
     ORDER BY id DESC
     LIMIT 1`,
    [invoiceId, method]
  );
  return rows[0] || null;
}

async function listAttemptsForApplication(applicationId) {
  const [rows] = await execute(
    `SELECT p.reference, p.method, p.status, p.expected_amount, p.expected_currency, p.provider_tx_id, p.created_at,
            i.invoice_number, i.status AS invoice_status, pay.amount_received, r.receipt_number, pay.created_at AS collected_at
     FROM aairi_payment_attempts p
     INNER JOIN aairi_invoices i ON i.id = p.invoice_id
     LEFT JOIN aairi_payments pay ON pay.attempt_id = p.id
     LEFT JOIN aairi_payment_receipts r ON r.payment_id = pay.id
     WHERE i.application_id = ?
     ORDER BY p.created_at DESC`,
    [applicationId]
  );
  return rows;
}

async function createBankSubmission(data) {
  const [result] = await execute(
    `INSERT INTO aairi_bank_transfer_submissions
      (attempt_id, sender_account_name, sending_bank, sending_country, transfer_date,
       declared_amount, declared_currency, bank_transaction_reference, narration, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.attemptId,
      data.senderAccountName,
      data.sendingBank,
      data.sendingCountry,
      data.transferDate,
      data.declaredAmount,
      data.declaredCurrency,
      data.bankTransactionReference || null,
      data.narration || null,
      data.notes || null,
    ]
  );
  return findBankSubmissionById(result.insertId);
}

async function findBankSubmissionById(id) {
  const [rows] = await execute(
    `SELECT s.*, p.reference AS attempt_reference, p.invoice_id, p.expected_amount, p.expected_currency, p.status AS attempt_status,
            i.invoice_number, a.enterprise_name, a.applicant_email, a.reference_number AS application_reference
     FROM aairi_bank_transfer_submissions s
     INNER JOIN aairi_payment_attempts p ON p.id = s.attempt_id
     INNER JOIN aairi_invoices i ON i.id = p.invoice_id
     INNER JOIN aairi_applications a ON a.id = i.application_id
     WHERE s.id = ? LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function findBankSubmissionByAttempt(attemptId) {
  const [rows] = await execute(
    'SELECT id FROM aairi_bank_transfer_submissions WHERE attempt_id = ? LIMIT 1',
    [attemptId]
  );
  return rows[0] ? findBankSubmissionById(rows[0].id) : null;
}

async function listBankSubmissions(applicationId) {
  const params = [];
  let where = '';
  if (applicationId) {
    where = 'WHERE a.id = ?';
    params.push(applicationId);
  }
  const [rows] = await execute(
    `SELECT s.*, p.reference AS attempt_reference, p.expected_amount, p.expected_currency,
            i.invoice_number, a.enterprise_name, a.applicant_email, a.reference_number AS application_reference,
            u.full_name AS verified_by_name
     FROM aairi_bank_transfer_submissions s
     INNER JOIN aairi_payment_attempts p ON p.id = s.attempt_id
     INNER JOIN aairi_invoices i ON i.id = p.invoice_id
     INNER JOIN aairi_applications a ON a.id = i.application_id
     LEFT JOIN admin_users u ON u.id = s.verified_by
     ${where}
     ORDER BY s.created_at DESC
     LIMIT 200`,
    params
  );
  return rows;
}

async function listBankSubmissionsTable(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 's.created_at',
      review_status: 's.review_status',
      enterprise_name: 'a.enterprise_name',
      declared_amount: 's.declared_amount',
    },
  });
  const where = [];
  const params = [];
  if (query.status) {
    where.push('s.review_status = ?');
    params.push(query.status);
  }
  if (query.like) {
    where.push(
      '(a.enterprise_name LIKE ? OR i.invoice_number LIKE ? OR s.sender_account_name LIKE ? OR p.reference LIKE ?)'
    );
    params.push(query.like, query.like, query.like, query.like);
  }
  applyDateRange(where, params, 's.created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const fromSql = `FROM aairi_bank_transfer_submissions s
     INNER JOIN aairi_payment_attempts p ON p.id = s.attempt_id
     INNER JOIN aairi_invoices i ON i.id = p.invoice_id
     INNER JOIN aairi_applications a ON a.id = i.application_id
     LEFT JOIN admin_users u ON u.id = s.verified_by`;
  const [countRows] = await execute(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, params);
  const [rows] = await execute(
    `SELECT s.*, p.reference AS attempt_reference, p.expected_amount, p.expected_currency,
            i.invoice_number, a.enterprise_name, a.applicant_email, a.reference_number AS application_reference,
            u.full_name AS verified_by_name
     ${fromSql} ${whereSql}
     ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${query.pageSize} OFFSET ${query.offset}`,
    params
  );
  return tableResult({ items: rows, total: countRows[0].total, query, appliedFilters: { search: query.search, status: query.status } });
}

async function updateBankSubmission(id, fields) {
  const sets = [];
  const params = [];
  for (const [key, value] of Object.entries(fields)) {
    sets.push(`${key} = ?`);
    params.push(value);
  }
  params.push(id);
  await execute(`UPDATE aairi_bank_transfer_submissions SET ${sets.join(', ')} WHERE id = ?`, params);
  return findBankSubmissionById(id);
}

async function addDocument(submissionId, file) {
  await execute(
    `INSERT INTO aairi_payment_documents (submission_id, storage_key, original_name, mime_type, byte_size)
     VALUES (?, ?, ?, ?, ?)`,
    [submissionId, file.storageKey, file.originalName, file.mimeType, file.byteSize]
  );
}

async function listDocuments(submissionId) {
  const [rows] = await execute(
    'SELECT id, storage_key, original_name, mime_type, byte_size, created_at FROM aairi_payment_documents WHERE submission_id = ?',
    [submissionId]
  );
  return rows;
}

async function findDocumentById(id) {
  const [rows] = await execute('SELECT * FROM aairi_payment_documents WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

async function recordWebhook({ provider, eventKey, eventType, relatedReference, summary }) {
  try {
    const [result] = await execute(
      `INSERT INTO aairi_payment_webhook_events
        (provider, event_key, event_type, related_reference, processing_status, payload_summary)
       VALUES (?, ?, ?, ?, 'received', ?)`,
      [provider, eventKey, eventType || null, relatedReference || null, summary ? JSON.stringify(summary) : null]
    );
    return { id: result.insertId, duplicate: false };
  } catch (err) {
    if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
      return { duplicate: true };
    }
    throw err;
  }
}

async function markWebhookProcessed(id, status, errorMessage) {
  await execute(
    `UPDATE aairi_payment_webhook_events
     SET processing_status = ?, error_message = ?, processed_at = CURRENT_TIMESTAMP(3)
     WHERE id = ?`,
    [status, errorMessage || null, id]
  );
}

async function getBankSettings() {
  const [rows] = await execute(
    `SELECT setting_value FROM aairi_payment_settings WHERE setting_key = 'bank_transfer' LIMIT 1`
  );
  if (!rows[0]) return null;
  return parseJson(rows[0].setting_value);
}

async function financeTotals() {
  const [invoiced] = await execute(
    `SELECT currency, SUM(amount_due) AS total FROM aairi_invoices WHERE status <> 'cancelled' GROUP BY currency`
  );
  const [paid] = await execute(
    `SELECT currency, SUM(amount_received) AS total FROM aairi_payments GROUP BY currency`
  );
  const [outstanding] = await execute(
    `SELECT currency, SUM(amount_due - amount_paid) AS total
     FROM aairi_invoices WHERE status IN ('unpaid','partially_paid','overdue') GROUP BY currency`
  );
  const [pendingBank] = await execute(
    `SELECT COUNT(*) AS total FROM aairi_bank_transfer_submissions
     WHERE review_status IN ('awaiting_verification','under_review')`
  );
  const [failed] = await execute(
    `SELECT COUNT(*) AS total FROM aairi_payment_attempts WHERE status IN ('failed','cancelled','rejected')`
  );
  return {
    invoiced,
    verified: paid,
    outstanding,
    pendingBankVerifications: Number(pendingBank[0].total),
    failedAttempts: Number(failed[0].total),
  };
}

module.exports = {
  listFees,
  listPublishedPlans,
  resolveCurrentPlan,
  findFeeById,
  findFeeBySlug,
  createFee,
  updateFee,
  setRecommended,
  publishFee,
  currentFeeVersion,
  createInvoice,
  findInvoiceById,
  findInvoiceByNumber,
  listInvoices,
  listInvoicesForApplication,
  saveInvoiceToken,
  findInvoiceByAccessTokenHash,
  createAttempt,
  findOpenAttempt,
  findAttemptById,
  findAttemptByReference,
  updateAttempt,
  addAttemptHistory,
  createVerifiedPayment,
  findPaymentByAttempt,
  markInvoicePaid,
  createReceipt,
  findReceiptByPayment,
  findLatestReceiptForInvoice,
  listAttempts,
  listAttemptsForApplication,
  createBankSubmission,
  findBankSubmissionById,
  findBankSubmissionByAttempt,
  listBankSubmissions,
  listBankSubmissionsTable,
  updateBankSubmission,
  addDocument,
  listDocuments,
  findDocumentById,
  recordWebhook,
  markWebhookProcessed,
  getBankSettings,
  financeTotals,
};
