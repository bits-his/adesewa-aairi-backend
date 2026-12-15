const { execute } = require('../setup/db');
const { parseTableQuery, applyDateRange, tableResult } = require('../utils/tableQuery');

async function create({
  referenceNumber,
  applicantEmail,
  enterpriseName,
  countryOfOperation,
  primaryValueChain,
  capitalNeededUsd = 0,
  selectedFeeId = null,
  payload,
  status = 'received',
  legacyMongoId = null,
}) {
  const normalizedEmail = applicantEmail.trim().toLowerCase();
  const [result] = await execute(
    `INSERT INTO aairi_applications (
      reference_number, applicant_email, enterprise_name, country_of_operation,
      primary_value_chain, capital_needed_usd, selected_fee_id, payload, status, legacy_mongo_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      referenceNumber,
      normalizedEmail,
      enterpriseName,
      countryOfOperation,
      primaryValueChain,
      Number(capitalNeededUsd) || 0,
      selectedFeeId || null,
      JSON.stringify(payload),
      status,
      legacyMongoId || null,
    ]
  );

  const [rows] = await execute(
    'SELECT id, reference_number, status, created_at FROM aairi_applications WHERE id = ? LIMIT 1',
    [result.insertId]
  );

  const row = rows[0];
  return {
    id: row.id,
    referenceNumber: row.reference_number,
    status: row.status,
    createdAt: new Date(row.created_at),
  };
}

async function findStatusByReferenceAndEmail(referenceNumber, email) {
  const normalizedEmail = email.trim().toLowerCase();
  const [rows] = await execute(
    `SELECT reference_number, status, updated_at
     FROM aairi_applications
     WHERE reference_number = ? AND applicant_email = ?
     LIMIT 1`,
    [referenceNumber.trim(), normalizedEmail]
  );

  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];
  return {
    referenceNumber: row.reference_number,
    status: row.status,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function findById(id) {
  const [rows] = await execute(
    `SELECT id, reference_number, applicant_email, enterprise_name, country_of_operation,
            primary_value_chain, selected_fee_id, payload, status, created_at
     FROM aairi_applications WHERE id = ? LIMIT 1`,
    [id]
  );
  if (!rows[0]) return null;
  const row = rows[0];
  return {
    id: row.id,
    referenceNumber: row.reference_number,
    applicantEmail: row.applicant_email,
    enterpriseName: row.enterprise_name,
    countryOfOperation: row.country_of_operation,
    primaryValueChain: row.primary_value_chain,
    selectedFeeId: row.selected_fee_id,
    payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
    status: row.status,
    createdAt: row.created_at,
  };
}

async function setSelectedFee(id, feeId) {
  await execute('UPDATE aairi_applications SET selected_fee_id = ? WHERE id = ?', [feeId, id]);
}

async function updateStatus(id, status) {
  await execute('UPDATE aairi_applications SET status = ? WHERE id = ?', [status, id]);
  return findById(id);
}

async function addStatusHistory({ applicationId, fromStatus, toStatus, actorId }) {
  try {
    await execute(
      `INSERT INTO aairi_application_status_history (application_id, from_status, to_status, actor_id)
       VALUES (?, ?, ?, ?)`,
      [applicationId, fromStatus || null, toStatus, actorId || null]
    );
  } catch (err) {
    if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
  }
}

async function listStatusHistory(applicationId) {
  try {
    const [rows] = await execute(
      `SELECT h.id, h.from_status, h.to_status, h.created_at, u.full_name AS actor_name
       FROM aairi_application_status_history h
       LEFT JOIN admin_users u ON u.id = h.actor_id
       WHERE h.application_id = ?
       ORDER BY h.created_at DESC`,
      [applicationId]
    );
    return rows;
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return [];
    throw err;
  }
}

async function addNote({ applicationId, actorId, body }) {
  const [result] = await execute(
    `INSERT INTO aairi_application_notes (application_id, actor_id, body) VALUES (?, ?, ?)`,
    [applicationId, actorId || null, body]
  );
  const [rows] = await execute(
    `SELECT n.id, n.body, n.created_at, u.full_name AS actor_name
     FROM aairi_application_notes n
     LEFT JOIN admin_users u ON u.id = n.actor_id
     WHERE n.id = ? LIMIT 1`,
    [result.insertId]
  );
  return rows[0];
}

async function listNotes(applicationId) {
  try {
    const [rows] = await execute(
      `SELECT n.id, n.body, n.created_at, u.full_name AS actor_name
       FROM aairi_application_notes n
       LEFT JOIN admin_users u ON u.id = n.actor_id
       WHERE n.application_id = ?
       ORDER BY n.created_at DESC`,
      [applicationId]
    );
    return rows;
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return [];
    throw err;
  }
}

async function list(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'a.created_at',
      referenceNumber: 'a.reference_number',
      enterpriseName: 'a.enterprise_name',
      applicantEmail: 'a.applicant_email',
      status: 'a.status',
      countryOfOperation: 'a.country_of_operation',
    },
  });
  const where = [];
  const params = [];
  if (query.status) {
    where.push('a.status = ?');
    params.push(query.status);
  }
  if (query.paymentStatus === 'paid') {
    where.push("inv.status = 'paid'");
  } else if (query.paymentStatus === 'unpaid') {
    where.push("(inv.id IS NULL OR inv.status <> 'paid')");
  } else if (query.paymentStatus) {
    where.push('inv.status = ?');
    params.push(query.paymentStatus);
  }
  if (query.like) {
    where.push(
      '(a.reference_number LIKE ? OR a.enterprise_name LIKE ? OR a.applicant_email LIKE ? OR a.country_of_operation LIKE ?)'
    );
    params.push(query.like, query.like, query.like, query.like);
  }
  applyDateRange(where, params, 'a.created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const joinSql = `FROM aairi_applications a
     LEFT JOIN aairi_fee_configurations f ON f.id = a.selected_fee_id
     LEFT JOIN (
       SELECT i1.*
       FROM aairi_invoices i1
       INNER JOIN (
         SELECT application_id, MAX(id) AS max_id FROM aairi_invoices GROUP BY application_id
       ) latest ON latest.max_id = i1.id
     ) inv ON inv.application_id = a.id`;
  const [countRows] = await execute(`SELECT COUNT(*) AS total ${joinSql} ${whereSql}`, params);
  const pageSize = raw.exportAll ? Math.min(Number(countRows[0].total) || 0, 5000) || query.pageSize : query.pageSize;
  const offset = raw.exportAll ? 0 : query.offset;
  const [rows] = await execute(
    `SELECT a.id, a.reference_number, a.applicant_email, a.enterprise_name, a.country_of_operation,
            a.primary_value_chain, a.status, a.created_at, a.selected_fee_id,
            f.name AS plan_name, f.slug AS plan_slug, f.currency AS plan_currency, f.amount AS plan_amount,
            inv.invoice_number, inv.status AS invoice_status, inv.amount_due, inv.amount_paid, inv.currency AS invoice_currency
     ${joinSql}
     ${whereSql}
     ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${pageSize} OFFSET ${offset}`,
    params
  );
  const items = rows.map((row) => ({
    id: row.id,
    referenceNumber: row.reference_number,
    applicantEmail: row.applicant_email,
    enterpriseName: row.enterprise_name,
    countryOfOperation: row.country_of_operation,
    primaryValueChain: row.primary_value_chain,
    status: row.status,
    createdAt: row.created_at,
    planName: row.plan_name,
    planSlug: row.plan_slug,
    paymentStatus:
      row.invoice_status === 'paid' ? 'paid' : row.invoice_number ? row.invoice_status : 'unpaid',
    invoiceNumber: row.invoice_number,
    amountDue: row.amount_due,
    amountPaid: row.amount_paid,
    currency: row.invoice_currency || row.plan_currency,
  }));
  return tableResult({
    items,
    total: countRows[0].total,
    query,
    appliedFilters: {
      search: query.search,
      status: query.status,
      paymentStatus: query.paymentStatus,
      from: query.from,
      to: query.to,
    },
  });
}

async function findByReference(referenceNumber) {
  const [rows] = await execute(
    `SELECT id FROM aairi_applications WHERE reference_number = ? LIMIT 1`,
    [referenceNumber.trim()]
  );
  return rows[0] ? findById(rows[0].id) : null;
}

module.exports = {
  create,
  findStatusByReferenceAndEmail,
  findById,
  findByReference,
  setSelectedFee,
  updateStatus,
  addStatusHistory,
  listStatusHistory,
  addNote,
  listNotes,
  list,
};
