const test = require('node:test');
const assert = require('node:assert/strict');
const { applicationScope } = require('../src/lib/scope');

test('recruiters are not restricted', () => {
  assert.deepEqual(applicationScope({ id: 'u1', role: 'RECRUITER' }), {});
});

test('interviewers only see applications whose panel includes them', () => {
  assert.deepEqual(applicationScope({ id: 'u2', role: 'INTERVIEWER' }), {
    interviewers: { some: { userId: 'u2' } },
  });
});

test('an unknown role sees nothing (fails closed)', () => {
  assert.deepEqual(applicationScope({ id: 'u3', role: 'SOMETHING_NEW' }), { id: { in: [] } });
  assert.deepEqual(applicationScope({ id: 'u3' }), { id: { in: [] } });
});