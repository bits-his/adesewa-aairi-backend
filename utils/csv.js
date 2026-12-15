function csvEscape(value) {
  const text = value == null ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers, rows) {
  const head = headers.map((col) => csvEscape(col.label)).join(',');
  const body = rows.map((row) => headers.map((col) => csvEscape(typeof col.value === 'function' ? col.value(row) : row[col.key])).join(','));
  return `\uFEFF${[head, ...body].join('\r\n')}`;
}

function sendCsv(res, filename, headers, rows) {
  const csv = toCsv(headers, rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(csv);
}

module.exports = { csvEscape, toCsv, sendCsv };
