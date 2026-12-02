const prisma = require('../prisma');
const { AppError } = require('../errors');
const { mapWithConcurrency } = require('../lib/concurrency');
const { BULK_CONCURRENCY, toRefusal, summarize } = require('../domain/bulk');
const { transitionWithPlan } = require('./transitions');

async function bulkTransition({ action, ids, duplicatesIgnored, reason, actor }) {
  const prefetched = await prisma.application.findMany({
    where: { id: { in: ids } },
    select: { id: true, candidateName: true, stage: true },
  });
  const byId = new Map(prefetched.map((row) => [row.id, row]));
  const request = action === 'REJECT' ? { type: 'REJECT', reason } : { type: 'ADVANCE' };

  const results = await mapWithConcurrency(ids, BULK_CONCURRENCY, async (id) => {
    const existing = byId.get(id);
    if (!existing) {
      return {
        id,
        candidateName: null,
        status: 'REFUSED',
        stage: null,
        code: 'NOT_FOUND',
        reason: 'Application not found',
      };
    }

    try {
      const { plan } = await transitionWithPlan({
        applicationId: id,
        request,
        actorId: actor.id,
      });
      return {
        id,
        candidateName: existing.candidateName,
        status: 'SUCCEEDED',
        fromStage: plan.fromStage,
        toStage: plan.toStage,
      };
    } catch (err) {
      if (!(err instanceof AppError)) {
        console.error('Unexpected bulk transition error:', err);
      }
      const refusal = toRefusal(err);
      return {
        id,
        candidateName: existing.candidateName,
        status: 'REFUSED',
        stage: existing.stage,
        code: refusal.code,
        reason: refusal.reason,
      };
    }
  });

  return summarize(action, results, duplicatesIgnored);
}

module.exports = { bulkTransition };