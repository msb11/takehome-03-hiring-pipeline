const test = require('node:test');
const assert = require('node:assert/strict');
const { parseBulkRequest } = require('../src/services/bulkinput');

test('parseBulkRequest trims ids, deduplicates preserving order, and accepts up to 100 ids', () => {
  const parsed = parseBulkRequest({ ids: ['a', ' a ', 'b', 'a'] });
  assert.deepEqual(parsed, { ids: ['a', 'b'], duplicatesIgnored: 2, reason: undefined });

  const hundred = Array.from({ length: 100 }, (_, i) => `id-${i}`);
  const maxOk = parseBulkRequest({ ids: hundred });
  assert.equal(maxOk.ids.length, 100);
  assert.equal(maxOk.duplicatesIgnored, 0);
});

test('parseBulkRequest validates body shape, ids bounds, and element types', () => {
  for (const badBody of [undefined, null, [], 'str']) {
    assert.throws(() => parseBulkRequest(badBody), (e) => e.status === 400);
  }
  for (const badIds of [{}, { ids: 'abc' }, { ids: [] }, { ids: [123] }, { ids: ['   '] }]) {
    assert.throws(() => parseBulkRequest(badIds), (e) => e.status === 400 && e.details?.field === 'ids');
  }
  const overMax = Array.from({ length: 101 }, (_, i) => `id-${i}`);
  assert.throws(() => parseBulkRequest({ ids: overMax }), (e) => e.status === 400 && e.details?.field === 'ids');
  assert.throws(
    () => parseBulkRequest({ ids: ['a'], extra: true }),
    (e) => e.status === 400 && e.details?.field === 'extra',
  );
});

test('parseBulkRequest enforces allowReason and normalizes reason', () => {
  assert.throws(
    () => parseBulkRequest({ ids: ['a'], reason: 'no fit' }, { allowReason: false }),
    (e) => e.status === 400 && e.message === 'reason is only supported when rejecting',
  );
  assert.equal(parseBulkRequest({ ids: ['a'], reason: '  good note  ' }, { allowReason: true }).reason, 'good note');
  assert.equal(parseBulkRequest({ ids: ['a'], reason: '   ' }, { allowReason: true }).reason, undefined);
  assert.equal(parseBulkRequest({ ids: ['a'], reason: null }, { allowReason: true }).reason, undefined);
  assert.throws(
    () => parseBulkRequest({ ids: ['a'], reason: 'x'.repeat(1001) }, { allowReason: true }),
    (e) => e.status === 400 && e.details?.field === 'reason',
  );
});