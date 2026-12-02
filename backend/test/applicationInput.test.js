const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCreateApplication, parseUpdateApplication, parseApplicationListQuery, SORTS,
} = require('../src/services/applicationInput');

const valid = {
  jobOpeningId: 'job1', candidateName: ' Asha Rao ', candidateEmail: ' Asha@Example.com ',
  source: 'LinkedIn', notes: ' good ',
};

test('create: trims, lowercases the email, defaults notes to null', () => {
  const out = parseCreateApplication(valid);
  assert.equal(out.candidateName, 'Asha Rao');
  assert.equal(out.candidateEmail, 'asha@example.com');
  assert.equal(out.notes, 'good');
  assert.equal(parseCreateApplication({ ...valid, notes: undefined }).notes, null);
});

test('create: missing fields, bad email and unknown fields are 400', () => {
  assert.throws(() => parseCreateApplication({ ...valid, candidateName: '' }), (e) => e.status === 400);
  assert.throws(() => parseCreateApplication({ ...valid, candidateEmail: 'nope' }), (e) => e.status === 400);
  assert.throws(() => parseCreateApplication({ ...valid, stage: 'OFFER' }), (e) => e.details?.field === 'stage');
});

test('update: stage and opening can never be edited here', () => {
  assert.throws(() => parseUpdateApplication({ stage: 'OFFER' }), /Stage cannot be edited/);
  assert.throws(() => parseUpdateApplication({ rejectedFromStage: 'OFFER' }), /Stage cannot be edited/);
  assert.throws(() => parseUpdateApplication({ jobOpeningId: 'x' }), /cannot be moved/);
});

test('update: partial changes, notes can be cleared, empty body refused', () => {
  assert.deepEqual(parseUpdateApplication({ candidateName: ' New ' }), { candidateName: 'New' });
  assert.deepEqual(parseUpdateApplication({ notes: null }), { notes: null });
  assert.deepEqual(parseUpdateApplication({ candidateEmail: 'A@B.CO' }), { candidateEmail: 'a@b.co' });
  assert.throws(() => parseUpdateApplication({}), /at least one field/);
});

test('list query: sensible defaults', () => {
  const f = parseApplicationListQuery({});
  assert.equal(f.sort, 'applied');
  assert.equal(f.order, 'desc');
  assert.equal(f.archived, 'exclude');
  assert.deepEqual(f.stages, []);
  assert.equal(f.page, 1);
  assert.equal(f.pageSize, 20);
  assert.equal(SORTS[f.sort], 'createdAt');
});

test('list query: parses filters, stage lists and sorting', () => {
  const f = parseApplicationListQuery({
    q: ' rohan ', stage: 'screening,Interview', source: 'LinkedIn', sort: 'Stage', order: 'ASC',
    archived: 'only', jobOpeningId: 'abc', page: '2', pageSize: '10',
  });
  assert.equal(f.q, 'rohan');
  assert.deepEqual(f.stages, ['SCREENING', 'INTERVIEW']);
  assert.equal(f.sort, 'stage');
  assert.equal(f.order, 'asc');
  assert.equal(f.archived, 'only');
  assert.equal(f.skip, 10);
});

test('list query: invalid values are 400, never silently ignored', () => {
  for (const q of [{ stage: 'NOPE' }, { sort: 'name' }, { order: 'sideways' }, { archived: 'maybe' }, { pageSize: '1000' }]) {
    assert.throws(() => parseApplicationListQuery(q), (e) => e.status === 400, JSON.stringify(q));
  }
});

test('list query: supports role-based defaultArchived while honoring explicit query values', () => {
  assert.equal(parseApplicationListQuery({}).archived, 'exclude');
  assert.equal(parseApplicationListQuery({}, { defaultArchived: 'include' }).archived, 'include');
  assert.equal(
    parseApplicationListQuery({ archived: 'exclude' }, { defaultArchived: 'include' }).archived,
    'exclude',
  );
  assert.throws(
    () => parseApplicationListQuery({ archived: 'maybe' }, { defaultArchived: 'include' }),
    (e) => e.status === 400,
  );
});