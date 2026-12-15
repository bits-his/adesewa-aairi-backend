const { execute } = require('../../setup/db');
const { parseTableQuery, applyDateRange, tableResult } = require('../../utils/tableQuery');

async function create({ actorId, action, resourceType, resourceId, requestId, summary, outcome, ipHash }) {
  await execute(
    `INSERT INTO admin_audit_logs
      (actor_id, action, resource_type, resource_id, request_id, summary, outcome, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      actorId || null,
      action,
      resourceType,
      resourceId ? String(resourceId) : null,
      requestId || null,
      summary ? JSON.stringify(summary) : null,
      outcome || 'success',
      ipHash || null,
    ]
  );
}

async function list(raw = {}) {
  const query = parseTableQuery(raw, {
    sortMap: {
      created_at: 'created_at',
      action: 'action',
      resource_type: 'resource_type',
      outcome: 'outcome',
    },
  });
  const where = [];
  const params = [];
  if (raw.action) {
    where.push('action = ?');
    params.push(raw.action);
  }
  if (raw.actorId) {
    where.push('actor_id = ?');
    params.push(raw.actorId);
  }
  if (query.like) {
    where.push('(action LIKE ? OR resource_type LIKE ? OR IFNULL(resource_id, "") LIKE ?)');
    params.push(query.like, query.like, query.like);
  }
  applyDateRange(where, params, 'created_at', query.from, query.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [countRows] = await execute(`SELECT COUNT(*) AS total FROM admin_audit_logs ${whereSql}`, params);
  const [rows] = await execute(
    `SELECT id, actor_id, action, resource_type, resource_id, request_id, summary, outcome, created_at
     FROM admin_audit_logs
     ${whereSql}
     ORDER BY ${query.sortCol} ${query.sortOrder}
     LIMIT ${query.pageSize} OFFSET ${query.offset}`,
    params
  );

  return tableResult({
    items: rows.map((row) => ({
      id: row.id,
      actorId: row.actor_id,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      requestId: row.request_id,
      summary: row.summary,
      outcome: row.outcome,
      createdAt: row.created_at,
    })),
    total: countRows[0].total,
    query,
    appliedFilters: { search: query.search, action: raw.action },
  });
}

module.exports = {
  create,
  list,
};
