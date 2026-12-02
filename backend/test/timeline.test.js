const test = require('node:test');
const assert = require('node:assert/strict');
const { describeEvent, serializeEvent } = require('../src/domain/timeline');

const recruiter = { id: 'u1', name: 'Priya Sharma', role: 'RECRUITER' };
const interviewer = { id: 'u2', name: 'Arjun Verma', role: 'INTERVIEWER' };

test('describeEvent formats all seven event types accurately', () => {
  assert.equal(
    describeEvent({ type: 'CREATED', actor: recruiter }),
    'Application created by Priya Sharma',
  );
  assert.equal(
    describeEvent({ type: 'STAGE_CHANGED', actor: recruiter, fromStage: 'SCREENING', toStage: 'INTERVIEW' }),
    'Priya Sharma moved the application from Screening to Interview',
  );
  assert.equal(
    describeEvent({ type: 'REJECTED', actor: recruiter, fromStage: 'OFFER', toStage: 'REJECTED' }),
    'Priya Sharma rejected the application at Offer',
  );
  assert.equal(
    describeEvent({ type: 'REINSTATED', actor: recruiter, fromStage: 'REJECTED', toStage: 'INTERVIEW' }),
    'Priya Sharma reinstated the application to Interview',
  );
  assert.equal(
    describeEvent({ type: 'FEEDBACK', actor: interviewer }),
    'Arjun Verma left feedback',
  );
  assert.equal(
    describeEvent({ type: 'INTERVIEWER_ASSIGNED', actor: recruiter, subject: interviewer }),
    'Priya Sharma added Arjun Verma to the interview panel',
  );
  assert.equal(
    describeEvent({ type: 'INTERVIEWER_REMOVED', actor: recruiter, subject: interviewer }),
    'Priya Sharma removed Arjun Verma from the interview panel',
  );
});

test('describeEvent uses "an interviewer" when subject is null and falls back for unknown types', () => {
  assert.equal(
    describeEvent({ type: 'INTERVIEWER_ASSIGNED', actor: recruiter, subject: null }),
    'Priya Sharma added an interviewer to the interview panel',
  );
  assert.equal(
    describeEvent({ type: 'INTERVIEWER_REMOVED', actor: recruiter, subject: null }),
    'Priya Sharma removed an interviewer from the interview panel',
  );
  assert.equal(
    describeEvent({ type: 'SOMETHING_NEW', actor: recruiter }),
    'Priya Sharma made a change (SOMETHING_NEW)',
  );
});

test('serializeEvent maps Prisma rows into the public event shape', () => {
  const createdAt = new Date('2026-12-01T10:00:00.000Z');
  const stageEvent = serializeEvent({
    id: 'ev1',
    type: 'STAGE_CHANGED',
    createdAt,
    actor: recruiter,
    subjectUser: null,
    fromStage: 'SCREENING',
    toStage: 'INTERVIEW',
    body: null,
  });
  assert.deepEqual(stageEvent, {
    id: 'ev1',
    type: 'STAGE_CHANGED',
    createdAt: '2026-12-01T10:00:00.000Z',
    actor: { id: 'u1', name: 'Priya Sharma', role: 'RECRUITER' },
    subject: null,
    fromStage: 'SCREENING',
    toStage: 'INTERVIEW',
    body: null,
    summary: 'Priya Sharma moved the application from Screening to Interview',
  });

  const panelEvent = serializeEvent({
    id: 'ev2',
    type: 'INTERVIEWER_ASSIGNED',
    createdAt,
    actor: recruiter,
    subjectUser: { id: 'u2', name: 'Arjun Verma', email: 'arjun@example.com' },
    fromStage: null,
    toStage: null,
    body: null,
  });
  assert.deepEqual(panelEvent.subject, { id: 'u2', name: 'Arjun Verma' });
  assert.equal(panelEvent.summary, 'Priya Sharma added Arjun Verma to the interview panel');
});