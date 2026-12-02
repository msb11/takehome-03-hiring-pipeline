const test = require('node:test');
const assert = require('node:assert/strict');
const { planTransition, stageLabel } = require('../src/domain/pipeline');
const apply = (app, plan) => ({ ...app, stage: plan.toStage, rejectedFromStage: plan.rejectedFromStage });
const app = (stage, rejectedFromStage = null) => ({ stage, rejectedFromStage });

test('advance walks Applied -> Screening -> Interview -> Offer -> Hired one stage at a time', () => {
  let current = app('APPLIED');
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const plan = planTransition(current, { type: 'ADVANCE' });
    assert.equal(plan.eventType, 'STAGE_CHANGED');
    seen.push(plan.toStage);
    current = apply(current, plan);
  }
  assert.deepEqual(seen, ['SCREENING', 'INTERVIEW', 'OFFER', 'HIRED']);
  assert.throws(() => planTransition(current, { type: 'ADVANCE' }), /final stage/);
});

test('skipping a stage forward is refused with an explanation (Screening -> Offer)', () => {
  assert.throws(
    () => planTransition(app('SCREENING'), { type: 'MOVE', toStage: 'OFFER' }),
    (err) => err.status === 422 && err.code === 'INVALID_TRANSITION' && /skip/i.test(err.message) && /Interview/.test(err.message),
  );
});

test('moving one stage forward with an explicit target is allowed', () => {
  const plan = planTransition(app('SCREENING'), { type: 'MOVE', toStage: 'INTERVIEW' });
  assert.equal(plan.toStage, 'INTERVIEW');
});

test('moving backwards or to the same stage is refused', () => {
  assert.throws(() => planTransition(app('OFFER'), { type: 'MOVE', toStage: 'SCREENING' }), /backwards/);
  assert.throws(() => planTransition(app('OFFER'), { type: 'MOVE', toStage: 'OFFER' }), /already in Offer/);
});

test('unknown stage is a 400', () => {
  assert.throws(
    () => planTransition(app('APPLIED'), { type: 'MOVE', toStage: 'NOPE' }),
    (err) => err.status === 400,
  );
});

test('reject is allowed from every stage and records where it came from', () => {
  for (const stage of ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED']) {
    const plan = planTransition(app(stage), { type: 'REJECT', reason: '  not a fit  ' });
    assert.equal(plan.toStage, 'REJECTED');
    assert.equal(plan.rejectedFromStage, stage);
    assert.equal(plan.eventType, 'REJECTED');
    assert.equal(plan.body, 'not a fit');
  }
});

test('reject then reinstate returns the exact stage, not Applied', () => {
  for (const stage of ['SCREENING', 'INTERVIEW', 'OFFER']) {
    const rejected = apply(app(stage), planTransition(app(stage), { type: 'REJECT' }));
    const reinstatedPlan = planTransition(rejected, { type: 'REINSTATE' });
    const back = apply(rejected, reinstatedPlan);
    assert.equal(back.stage, stage);
    assert.equal(back.rejectedFromStage, null);
    assert.equal(reinstatedPlan.eventType, 'REINSTATED');
  }
});

test('a rejected application cannot advance; the message says to reinstate', () => {
  assert.throws(() => planTransition(app('REJECTED', 'INTERVIEW'), { type: 'ADVANCE' }), /Reinstate it to Interview/);
  assert.throws(() => planTransition(app('REJECTED', 'INTERVIEW'), { type: 'MOVE', toStage: 'OFFER' }), /Reinstate/);
});

test('cannot reject twice, and cannot reinstate something that is not rejected', () => {
  assert.throws(() => planTransition(app('REJECTED', 'APPLIED'), { type: 'REJECT' }), /already rejected/);
  assert.throws(() => planTransition(app('INTERVIEW'), { type: 'REINSTATE' }), /Only rejected/);
});

test('stageLabel formats pipeline stage names for display', () => {
  assert.equal(stageLabel('SCREENING'), 'Screening');
  assert.equal(stageLabel('APPLIED'), 'Applied');
});