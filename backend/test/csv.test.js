const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeCell, toCsv } = require('../src/lib/csv');

test('escapeCell handles plain text, special characters, nulls, primitives, and Dates', () => {
  assert.equal(escapeCell('Asha Rao'), 'Asha Rao');
  assert.equal(escapeCell('Rao, Asha'), '"Rao, Asha"');
  assert.equal(escapeCell('Say "Hi"'), '"Say ""Hi"""');
  assert.equal(escapeCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
  assert.equal(escapeCell(null), '');
  assert.equal(escapeCell(undefined), '');
  assert.equal(escapeCell(''), '');
  assert.equal(escapeCell(42), '42');
  assert.equal(escapeCell(-5), '-5');
  assert.equal(escapeCell(true), 'true');
  assert.equal(escapeCell(false), 'false');
  assert.equal(escapeCell(new Date('2026-12-01T10:30:00.000Z')), '2026-12-01T10:30:00.000Z');
});

test('escapeCell guards spreadsheet formula prefixes and quotes when needed', () => {
  assert.equal(escapeCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(escapeCell('+1 555'), "'+1 555");
  assert.equal(escapeCell('-5'), "'-5");
  assert.equal(escapeCell('@x'), "'@x");
  assert.equal(escapeCell('\tcmd'), "'\tcmd");
  assert.equal(escapeCell('=1,2'), `"'=1,2"`);
});

test('toCsv joins header and rows with CRLF and ends with trailing CRLF', () => {
  const cols = [
    { header: 'id', value: (r) => r.id },
    { header: 'name', value: (r) => r.name },
  ];
  assert.equal(toCsv(cols, []), 'id,name\r\n');
  assert.equal(
    toCsv(cols, [{ id: 1, name: 'Asha, Rao' }, { id: 2, name: '=cmd' }]),
    "id,name\r\n1,\"Asha, Rao\"\r\n2,'=cmd\r\n",
  );
});