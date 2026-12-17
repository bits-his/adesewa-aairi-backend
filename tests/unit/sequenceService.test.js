const test = require('node:test');
const assert = require('node:assert/strict');
const { formatApplicationNumber } = require('../../services/sequenceService');

test('formatApplicationNumber pads the first applicants as 001, 002, 010', () => {
  assert.equal(formatApplicationNumber(1, 2026), 'AAIRI-2026-001');
  assert.equal(formatApplicationNumber(2, 2026), 'AAIRI-2026-002');
  assert.equal(formatApplicationNumber(10, 2026), 'AAIRI-2026-010');
  assert.equal(formatApplicationNumber(99, 2026), 'AAIRI-2026-099');
  assert.equal(formatApplicationNumber(100, 2026), 'AAIRI-2026-100');
});

test('formatApplicationNumber grows past 999 without colliding with 5-digit random refs', () => {
  assert.equal(formatApplicationNumber(1000, 2026), 'AAIRI-2026-1000');
});
