/**
 * Pure pipeline rules. No database, no Express: given an application's current state and a
 * requested action, return what should change, or throw an AppError explaining why not.
 * Every path that moves a stage (single move, bulk, reinstate) goes through planTransition.
 */
const { badRequest, invalidTransition } = require('../errors');

const PIPELINE = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
const ALL_STAGES = [...PIPELINE, 'REJECTED'];

const label = (stage) => stage.charAt(0) + stage.slice(1).toLowerCase();

function nextStage(stage) {
  const i = PIPELINE.indexOf(stage);
  return i >= 0 && i < PIPELINE.length - 1 ? PIPELINE[i + 1] : null;
}

const stageChange = (from, to) => ({
  eventType: 'STAGE_CHANGED',
  fromStage: from,
  toStage: to,
  rejectedFromStage: null,
  body: null,
});

function planReject(app, reason) {
  if (app.stage === 'REJECTED') throw invalidTransition('This application is already rejected.');
  const text = typeof reason === 'string' ? reason.trim().slice(0, 1000) : '';
  return {
    eventType: 'REJECTED',
    fromStage: app.stage,
    toStage: 'REJECTED',
    rejectedFromStage: app.stage,
    body: text || null,
  };
}

/**
 * app:     { stage, rejectedFromStage }
 * request: { type: 'ADVANCE' } | { type: 'MOVE', toStage } | { type: 'REJECT', reason? } | { type: 'REINSTATE' }
 * returns: { eventType, fromStage, toStage, rejectedFromStage, body }
 */
function planTransition(app, request) {
  const { stage, rejectedFromStage } = app;

  switch (request.type) {
    case 'ADVANCE':
      return planMove(stage, rejectedFromStage, nextStage(stage), true);

    case 'MOVE': {
      const to = request.toStage;
      if (!ALL_STAGES.includes(to)) {
        throw badRequest(`Unknown stage "${to}". Valid stages: ${ALL_STAGES.join(', ')}.`);
      }
      if (to === 'REJECTED') return planReject(app, request.reason);
      return planMove(stage, rejectedFromStage, to, false);
    }

    case 'REJECT':
      return planReject(app, request.reason);

    case 'REINSTATE': {
      if (stage !== 'REJECTED') {
        throw invalidTransition('Only rejected applications can be reinstated.');
      }
      if (!rejectedFromStage) {
        throw invalidTransition('This rejected application has no recorded stage to return to.');
      }
      return {
        eventType: 'REINSTATED',
        fromStage: 'REJECTED',
        toStage: rejectedFromStage, // the exact stage it was rejected from, never reset to Applied
        rejectedFromStage: null,
        body: null,
      };
    }

    default:
      throw badRequest(`Unknown transition "${request.type}".`);
  }
}

function planMove(stage, rejectedFromStage, to, isAdvance) {
  if (stage === 'REJECTED') {
    throw invalidTransition(
      `This application is rejected. Reinstate it${
        rejectedFromStage ? ` to ${label(rejectedFromStage)}` : ''
      } before moving it forward.`,
    );
  }
  if (!to) {
    throw invalidTransition(`This application is already ${label(stage)}, the final stage.`);
  }
  if (isAdvance) return stageChange(stage, to);

  const current = PIPELINE.indexOf(stage);
  const target = PIPELINE.indexOf(to);
  if (target === current) {
    throw invalidTransition(`This application is already in ${label(stage)}.`);
  }
  if (target < current) {
    throw invalidTransition(
      `Cannot move backwards from ${label(stage)} to ${label(to)}. Stages only move forward; reject the application if it should stop.`,
    );
  }
  if (target > current + 1) {
    throw invalidTransition(
      `Cannot skip from ${label(stage)} straight to ${label(to)}. Applications move one stage at a time; the next stage after ${label(stage)} is ${label(PIPELINE[current + 1])}.`,
    );
  }
  return stageChange(stage, to);
}

module.exports = { PIPELINE, ALL_STAGES, nextStage, planTransition };