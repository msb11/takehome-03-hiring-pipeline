const test = require('node:test');
const assert = require('node:assert/strict');
const { notFound, unprocessable } = require('../src/errors');

test('notFound defaults to NOT_FOUND and supports custom codes', () => {
  const defaultErr = notFound();
  assert.equal(defaultErr.status, 404);
  assert.equal(defaultErr.code, 'NOT_FOUND');

  const customErr = notFound('x', 'NOT_ASSIGNED');
  assert.equal(customErr.status, 404);
  assert.equal(customErr.code, 'NOT_ASSIGNED');
  assert.equal(customErr.message, 'x');
});

test('unprocessable returns 422 with custom code and details', () => {
  const err = unprocessable('x', 'NOT_AN_INTERVIEWER', { role: 'RECRUITER' });
  assert.equal(err.status, 422);
  assert.equal(err.code, 'NOT_AN_INTERVIEWER');
  assert.equal(err.message, 'x');
  assert.deepEqual(err.details, { role: 'RECRUITER' });
});