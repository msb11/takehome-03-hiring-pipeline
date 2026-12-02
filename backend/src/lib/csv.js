const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

function escapeCell(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  let text = String(value);
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (NEEDS_QUOTES.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(columns, rows) {
  const header = columns.map((col) => escapeCell(col.header)).join(',');
  const lines = rows.map((row) => columns.map((col) => escapeCell(col.value(row))).join(','));
  return `${[header, ...lines].join('\r\n')}\r\n`;
}

module.exports = { escapeCell, toCsv };