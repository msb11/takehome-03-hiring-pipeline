const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/lib/validate');

const isValidation = (field) => (err) =>
  err.status === 400 && err.code === 'VALIDATION_ERROR' && (field === undefined || err.details?.field === field);

test('requiredString trims, and rejects empty, non-string and too-long values', () => {
  assert.equal(v.requiredString({ a: '  hi  ' }, 'a'), 'hi');
  assert.throws(() => v.requiredString({ a: '   ' }, 'a'), isValidation('a'));
  assert.throws(() => v.requiredString({}, 'a'), isValidation('a'));
  assert.throws(() => v.requiredString({ a: 5 }, 'a'), isValidation('a'));
  assert.throws(() => v.requiredString({ a: 'x'.repeat(11) }, 'a', { max: 10 }), isValidation('a'));
});

test('optionalString: absent leaves unchanged, null/blank clears, string is trimmed', () => {
  assert.equal(v.optionalString({}, 'n'), undefined);
  assert.equal(v.optionalString({ n: null }, 'n'), null);
  assert.equal(v.optionalString({ n: '   ' }, 'n'), null);
  assert.equal(v.optionalString({ n: ' note ' }, 'n'), 'note');
  assert.throws(() => v.optionalString({ n: 42 }, 'n'), isValidation('n'));
});

test('email is lowercased, trimmed and format-checked', () => {
  assert.equal(v.email({ e: '  Sam.Lee@Example.COM ' }, 'e'), 'sam.lee@example.com');
  for (const bad of ['nope', 'a@b', 'a b@c.com', '@c.com']) {
    assert.throws(() => v.email({ e: bad }, 'e'), isValidation('e'));
  }
});

test('rejectUnknown names the offending field', () => {
  assert.doesNotThrow(() => v.rejectUnknown({ a: 1 }, ['a']));
  assert.throws(() => v.rejectUnknown({ a: 1, stage: 'X' }, ['a']), isValidation('stage'));
});

test('assertObject refuses arrays, null and primitives', () => {
  for (const bad of [null, [], 'x', 3, undefined]) assert.throws(() => v.assertObject(bad), isValidation());
  assert.doesNotThrow(() => v.assertObject({}));
});

test('pagination defaults, offsets and limits', () => {
  assert.deepEqual(v.pagination({}), { page: 1, pageSize: 20, skip: 0, take: 20 });
  assert.deepEqual(v.pagination({ page: '3', pageSize: '10' }), { page: 3, pageSize: 10, skip: 20, take: 10 });
  assert.throws(() => v.pagination({ pageSize: '101' }), isValidation('pageSize'));
  assert.throws(() => v.pagination({ pageSize: '0' }), isValidation('pageSize'));
  assert.throws(() => v.pagination({ page: '0' }), isValidation('page'));
  assert.throws(() => v.pagination({ page: 'abc' }), isValidation('page'));
  assert.throws(() => v.pagination({ page: ['1', '2'] }), isValidation('page'));
});

test('queryList accepts commas and repeated params', () => {
  assert.deepEqual(v.queryList({ stage: 'A,B' }, 'stage'), ['A', 'B']);
  assert.deepEqual(v.queryList({ stage: ['A', 'B,C'] }, 'stage'), ['A', 'B', 'C']);
  assert.deepEqual(v.queryList({}, 'stage'), []);
});