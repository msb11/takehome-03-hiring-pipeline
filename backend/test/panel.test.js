const test = require('node:test');
const assert = require('node:assert/strict');
const { shapePanel } = require('../src/domain/panel');
const {
  parseAssignInterviewer, parseFeedback, parseInterviewerListQuery,
} = require('../src/services/panelInput');

test('shapePanel maps rows and preserves order', () => {
  const t1 = new Date('2026-12-01T08:00:00.000Z');
  const t2 = new Date('2026-12-01T09:00:00.000Z');
  const panel = shapePanel([
    { assignedAt: t1, user: { id: 'u1', name: 'Arjun Verma', email: 'a@demo.com', isActive: true } },
    { assignedAt: t2, user: { id: 'u2', name: 'Former', email: 'f@demo.com', isActive: false } },
  ]);
  assert.deepEqual(panel, [
    { userId: 'u1', name: 'Arjun Verma', email: 'a@demo.com', isActive: true, assignedAt: t1 },
    { userId: 'u2', name: 'Former', email: 'f@demo.com', isActive: false, assignedAt: t2 },
  ]);
});

test('parseAssignInterviewer trims userId and rejects invalid bodies', () => {
  assert.deepEqual(parseAssignInterviewer({ userId: '  user_123  ' }), { userId: 'user_123' });
  assert.throws(() => parseAssignInterviewer(null), (e) => e.status === 400);
  assert.throws(() => parseAssignInterviewer([]), (e) => e.status === 400);
  assert.throws(() => parseAssignInterviewer({}), (e) => e.status === 400 && e.details?.field === 'userId');
  assert.throws(() => parseAssignInterviewer({ userId: '   ' }), (e) => e.status === 400 && e.details?.field === 'userId');
  assert.throws(
    () => parseAssignInterviewer({ userId: 'u1', extra: true }),
    (e) => e.status === 400 && e.details?.field === 'extra',
  );
});

test('parseFeedback trims text and enforces length and allowed fields', () => {
  assert.deepEqual(parseFeedback({ text: '  Strong communicator.  ' }), { text: 'Strong communicator.' });
  assert.equal(parseFeedback({ text: 'a'.repeat(5000) }).text.length, 5000);
  assert.throws(() => parseFeedback({}), (e) => e.status === 400 && e.details?.field === 'text');
  assert.throws(() => parseFeedback({ text: '   \n\t  ' }), (e) => e.status === 400 && e.details?.field === 'text');
  assert.throws(
    () => parseFeedback({ text: 'a'.repeat(5001) }),
    (e) => e.status === 400 && e.details?.field === 'text',
  );
  assert.throws(
    () => parseFeedback({ text: 'Good', rating: 5 }),
    (e) => e.status === 400 && e.details?.field === 'rating',
  );
});

test('parseInterviewerListQuery parses boolean flag and rejects invalid values', () => {
  assert.deepEqual(parseInterviewerListQuery({}), { includeInactive: false });
  assert.deepEqual(parseInterviewerListQuery({ includeInactive: 'true' }), { includeInactive: true });
  assert.deepEqual(parseInterviewerListQuery({ includeInactive: 'TRUE' }), { includeInactive: true });
  assert.deepEqual(parseInterviewerListQuery({ includeInactive: 'false' }), { includeInactive: false });
  assert.throws(
    () => parseInterviewerListQuery({ includeInactive: 'maybe' }),
    (e) => e.status === 400 && e.details?.field === 'includeInactive',
  );
});