const test = require('node:test');
const assert = require('node:assert/strict');
const { AppError } = require('../src/errors');
const { BULK_MAX_IDS, BULK_CONCURRENCY, toRefusal, summarize } = require('../src/domain/bulk');

test('bulk domain constants match specification', () => {
  assert.equal(BULK_MAX_IDS, 100);
  assert.equal(BULK_CONCURRENCY, 3);
});

test('toRefusal exposes AppError codes and hides internal error details', () => {
  const domainErr = new AppError(422, 'INVALID_TRANSITION', 'Cannot skip stage');
  assert.deepEqual(toRefusal(domainErr), { code: 'INVALID_TRANSITION', reason: 'Cannot skip stage' });

  const secretErr = new Error('secret db detail');
  const refusal = toRefusal(secretErr);
  assert.deepEqual(refusal, {
    code: 'INTERNAL',
    reason: 'Unexpected error while processing this application',
  });
  assert.ok(!refusal.reason.includes('secret db detail'));
});

test('summarize counts succeeded and refused items accurately', () => {
  const results = [
    { id: '1', status: 'SUCCEEDED' },
    { id: '2', status: 'REFUSED' },
    { id: '3', status: 'SUCCEEDED' },
    { id: '4', status: 'REFUSED' },
    { id: '5', status: 'REFUSED' },
  ];
  assert.deepEqual(summarize('ADVANCE', results, 2), {
    action: 'ADVANCE',
    requested: 5,
    duplicatesIgnored: 2,
    succeeded: 2,
    refused: 3,
    results,
  });
});