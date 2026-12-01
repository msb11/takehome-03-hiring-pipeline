const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCreateOpening, parseUpdateOpening, parseOpeningListQuery } = require('../src/services/openingInput');

const valid = { title: ' Backend Engineer ', department: 'Engineering', description: 'Build things' };

test('create opening: trims and defaults status to OPEN', () => {
  assert.deepEqual(parseCreateOpening(valid), {
    title: 'Backend Engineer', department: 'Engineering', description: 'Build things', status: 'OPEN',
  });
  assert.equal(parseCreateOpening({ ...valid, status: 'CLOSED' }).status, 'CLOSED');
});

test('create opening: all of title, department and description are required; status must be valid', () => {
  for (const field of ['title', 'department', 'description']) {
    assert.throws(() => parseCreateOpening({ ...valid, [field]: '' }), (e) => e.details?.field === field);
  }
  assert.throws(() => parseCreateOpening({ ...valid, status: 'ARCHIVED' }), (e) => e.details?.field === 'status');
  assert.throws(() => parseCreateOpening({ ...valid, archivedAt: 'x' }), (e) => e.status === 400);
});

test('update opening: partial, and archive state is not editable here', () => {
  assert.deepEqual(parseUpdateOpening({ title: 'New' }), { title: 'New' });
  assert.deepEqual(parseUpdateOpening({ status: 'CLOSED' }), { status: 'CLOSED' });
  assert.throws(() => parseUpdateOpening({ archivedAt: null }), /archive and restore/);
  assert.throws(() => parseUpdateOpening({}), /at least one field/);
});

test('opening list query: archived defaults to exclude; status and archived validated', () => {
  assert.deepEqual(parseOpeningListQuery({}), { archived: 'exclude', status: undefined });
  assert.deepEqual(parseOpeningListQuery({ archived: 'only', status: 'open' }), { archived: 'only', status: 'OPEN' });
  assert.throws(() => parseOpeningListQuery({ archived: 'x' }), (e) => e.status === 400);
  assert.throws(() => parseOpeningListQuery({ status: 'x' }), (e) => e.status === 400);
});