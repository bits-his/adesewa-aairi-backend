function likeTerm(search) {
  return `%${String(search || '')
    .trim()
    .slice(0, 120)
    .replace(/[%_\\]/g, '')}%`;
}

function parseTableQuery(query = {}, { sortMap, defaultSort = 'created_at' } = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || query.limit) || 25));
  const search = String(query.search || '').trim().slice(0, 120);
  const requested = String(query.sortBy || defaultSort);
  const sortCol = sortMap && sortMap[requested] ? sortMap[requested] : sortMap[defaultSort] || defaultSort;
  const sortOrder = String(query.sortOrder || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const from = String(query.startDate || query.from || '').slice(0, 10);
  const to = String(query.endDate || query.to || '').slice(0, 10);
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search,
    like: search ? likeTerm(search) : null,
    sortCol,
    sortOrder,
    from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : '',
    to: /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : '',
    status: String(query.status || '').trim(),
    paymentStatus: String(query.paymentStatus || '').trim(),
    category: String(query.category || '').trim(),
  };
}

function applyDateRange(where, params, column, from, to) {
  if (from) {
    where.push(`${column} >= ?`);
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    where.push(`${column} < DATE_ADD(?, INTERVAL 1 DAY)`);
    params.push(to);
  }
}

function tableResult({ items, total, query, appliedFilters = {} }) {
  const totalRecords = Number(total) || 0;
  const totalPages = Math.max(1, Math.ceil(totalRecords / query.pageSize) || 1);
  return {
    items,
    records: items,
    total: totalRecords,
    totalRecords,
    page: query.page,
    currentPage: query.page,
    pageSize: query.pageSize,
    totalPages,
    appliedFilters,
  };
}

module.exports = {
  likeTerm,
  parseTableQuery,
  applyDateRange,
  tableResult,
};
