/**
 * The only code that changes an application's stage. One transaction does three things together:
 *   1. conditional UPDATE ... WHERE id = ? AND stage = <stage we read>  (0 rows => someone else moved it)
 *   2. reset stage_entered_at (this is what the stalled-alert logic keys on)
 *   3. append the timeline event
 * Bulk actions call this once per application and report each outcome separately.
 */
const { Prisma } = require('@prisma/client');
const prisma = require('../prisma');
const { notFound, conflict } = require('../errors');
const { planTransition } = require('../domain/pipeline');

const activeExistsMessage =
  'Cannot reinstate: this candidate already has an active application for the same opening. ' +
  'Work with that application instead, or reject it first.';

async function transitionApplication({ applicationId, request, actorId }) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const app = await tx.application.findUnique({
          where: { id: applicationId },
          select: { id: true, stage: true, rejectedFromStage: true, jobOpeningId: true, candidateEmail: true },
        });
        if (!app) throw notFound('Application not found');

        const plan = planTransition(app, request);

        // Reinstating makes this row "active" again. The partial unique index allows only ONE
        // active application per (opening, email), so check first to give a useful message.
        if (plan.eventType === 'REINSTATED') {
          const active = await tx.application.findFirst({
            where: {
              id: { not: app.id },
              jobOpeningId: app.jobOpeningId,
              candidateEmail: app.candidateEmail,
              stage: { not: 'REJECTED' },
            },
            select: { id: true },
          });
          if (active) {
            throw conflict(activeExistsMessage, 'ACTIVE_APPLICATION_EXISTS', { activeApplicationId: active.id });
          }
        }

        const now = new Date();
        const moved = await tx.application.updateMany({
          where: { id: app.id, stage: app.stage },
          data: {
            stage: plan.toStage,
            rejectedFromStage: plan.rejectedFromStage,
            stageEnteredAt: now,
            updatedAt: now,
          },
        });
        if (moved.count === 0) {
          throw conflict(
            'This application was changed by someone else just now. Refresh and try again.',
            'STAGE_CONFLICT',
          );
        }

        await tx.applicationEvent.create({
          data: {
            applicationId: app.id,
            type: plan.eventType,
            actorId,
            fromStage: plan.fromStage,
            toStage: plan.toStage,
            body: plan.body,
            createdAt: now,
          },
        });

        return tx.application.findUnique({ where: { id: app.id } });
      },
      { timeout: 15000 },
    );
  } catch (err) {
    // Race backstop: another request created an active sibling between our check and our update.
    if (
      request.type === 'REINSTATE' &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw conflict(activeExistsMessage, 'ACTIVE_APPLICATION_EXISTS');
    }
    throw err;
  }
}

module.exports = { transitionApplication };