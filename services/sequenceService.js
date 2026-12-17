const { withTransaction } = require('../setup/db');

function formatApplicationNumber(n, year = new Date().getFullYear()) {
  const value = Number(n);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('Application sequence must be a positive integer.');
  }
  const width = value < 1000 ? 3 : String(value).length;
  return `AAIRI-${year}-${String(value).padStart(width, '0')}`;
}

async function allocateApplicationReference(year = new Date().getFullYear()) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.execute('SELECT next_value FROM aairi_sequences WHERE name = ? FOR UPDATE', [
      'application',
    ]);

    if (!rows.length) {
      await conn.execute('INSERT INTO aairi_sequences (name, next_value) VALUES (?, 2)', ['application']);
      return formatApplicationNumber(1, year);
    }

    const nextValue = Number(rows[0].next_value) || 1;
    await conn.execute('UPDATE aairi_sequences SET next_value = ? WHERE name = ?', [nextValue + 1, 'application']);
    return formatApplicationNumber(nextValue, year);
  });
}

module.exports = {
  formatApplicationNumber,
  allocateApplicationReference,
};
