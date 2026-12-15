const test = require('node:test');
const assert = require('node:assert/strict');
const { parseTableQuery, likeTerm, tableResult } = require('../../utils/tableQuery');

test('parseTableQuery whitelists sort columns and caps page size', () => {
  const query = parseTableQuery(
    { page: '2', limit: '999', sortBy: 'drop table', sortOrder: 'ASC', search: 'Ada' },
    { sortMap: { created_at: 'a.created_at', name: 'a.name' }, defaultSort: 'created_at' }
  );
  assert.equal(query.page, 2);
  assert.equal(query.pageSize, 100);
  assert.equal(query.sortCol, 'a.created_at');
  assert.equal(query.sortOrder, 'ASC');
  assert.equal(query.like, likeTerm('Ada'));
});

test('tableResult includes pagination metadata', () => {
  const result = tableResult({
    items: [{ id: 1 }],
    total: 26,
    query: { page: 2, pageSize: 25 },
    appliedFilters: { search: 'x' },
  });
  assert.equal(result.totalPages, 2);
  assert.equal(result.currentPage, 2);
  assert.equal(result.totalRecords, 26);
  assert.deepEqual(result.appliedFilters, { search: 'x' });
});
