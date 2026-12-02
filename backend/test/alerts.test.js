const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DAY_MS, stalledCutoff, isStalled, dismissalKey, visibleAlerts, serializeAlert,
} = require('../src/domain/alerts');

test('stalledCutoff and isStalled enforce strict > days threshold', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  const cutoff = stalledCutoff(now, 10);
  assert.equal(cutoff.getTime(), now.getTime() - 10 * DAY_MS);

  assert.equal(isStalled(new Date(now.getTime() - 10 * DAY_MS), now, 10), false);
  assert.equal(isStalled(new Date(now.getTime() - 10 * DAY_MS - 1), now, 10), true);
  assert.equal(isStalled(new Date(now.getTime() + DAY_MS), now, 10), false);
});

test('dismissalKey distinguishes applications and 1ms timestamp differences', () => {
  const t1 = new Date('2026-12-01T00:00:00.000Z');
  const t2 = new Date('2026-12-01T00:00:00.001Z');
  assert.notEqual(dismissalKey('app-1', t1), dismissalKey('app-2', t1));
  assert.notEqual(dismissalKey('app-1', t1), dismissalKey('app-1', t2));
});

test('visibleAlerts hides exact-instant dismissals while keeping order and re-stalled items', () => {
  const tA = new Date('2026-12-01T08:00:00.000Z');
  const tB = new Date('2026-12-02T09:00:00.000Z');
  const tC = new Date('2026-12-03T10:00:00.000Z');
  const tD = new Date('2026-12-04T11:00:00.000Z');

  const candidates = [
    { id: 'app-a', stageEnteredAt: tA },
    { id: 'app-b', stageEnteredAt: tB },
    { id: 'app-c', stageEnteredAt: tC },
    { id: 'app-d', stageEnteredAt: tD },
  ];

  assert.deepEqual(visibleAlerts(candidates, []), candidates);

  const dismissals = [
    { applicationId: 'app-b', stageEnteredAt: new Date(tB.getTime()) },
    { applicationId: 'app-c', stageEnteredAt: new Date(tC.getTime() - 5 * DAY_MS) },
    { applicationId: 'other-app', stageEnteredAt: new Date(tA.getTime()) },
    { applicationId: 'app-d', stageEnteredAt: new Date(tD.getTime() + 1) },
  ];

  const visible = visibleAlerts(candidates, dismissals);
  assert.deepEqual(visible.map((c) => c.id), ['app-a', 'app-c', 'app-d']);
});

test('serializeAlert formats fields, daysInStage, opening, and interviewers', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  const row = {
    id: 'app-1',
    candidateName: 'Manish Joshi',
    candidateEmail: 'manish.joshi@example.com',
    stage: 'SCREENING',
    stageEnteredAt: new Date('2026-11-27T12:00:00.000Z'),
    jobOpening: { id: 'open-1', title: 'Backend Engineer', department: 'Engineering', status: 'OPEN' },
    interviewers: [{ user: { name: 'Karan Malhotra' } }, { user: { name: 'Neha Gupta' } }],
  };

  assert.deepEqual(serializeAlert(row, now), {
    applicationId: 'app-1',
    candidateName: 'Manish Joshi',
    candidateEmail: 'manish.joshi@example.com',
    stage: 'SCREENING',
    stageEnteredAt: '2026-11-27T12:00:00.000Z',
    daysInStage: 18,
    jobOpening: { id: 'open-1', title: 'Backend Engineer', department: 'Engineering', status: 'OPEN' },
    interviewers: ['Karan Malhotra', 'Neha Gupta'],
  });

  const noPanel = serializeAlert({ ...row, interviewers: [] }, now);
  assert.deepEqual(noPanel.interviewers, []);
});