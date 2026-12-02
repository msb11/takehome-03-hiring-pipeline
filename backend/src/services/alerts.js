const prisma = require('../prisma');
const { stallDays } = require('../config');
const { notFound, conflict } = require('../errors');
const { ACTIVE_STAGES } = require('../domain/pipeline');
const { stalledCutoff, visibleAlerts, serializeAlert } = require('../domain/alerts');

const MAX_ALERTS_RETURNED = 200;

function stalledWhere(cutoff) {
  return {
    stage: { in: ACTIVE_STAGES },
    stageEnteredAt: { lt: cutoff },
    jobOpening: { archivedAt: null },
  };
}

async function findVisibleAlertCandidates(now = new Date(), days = stallDays) {
  const cutoff = stalledCutoff(now, days);
  const candidates = await prisma.application.findMany({
    where: stalledWhere(cutoff),
    select: { id: true, stageEnteredAt: true },
    orderBy: [{ stageEnteredAt: 'asc' }, { id: 'asc' }],
  });
  if (candidates.length === 0) return [];

  const dismissals = await prisma.alertDismissal.findMany({
    where: { applicationId: { in: candidates.map((c) => c.id) } },
    select: { applicationId: true, stageEnteredAt: true },
  });
  return visibleAlerts(candidates, dismissals);
}

async function countAlerts({ now = new Date() } = {}) {
  const visible = await findVisibleAlertCandidates(now, stallDays);
  return { count: visible.length, thresholdDays: stallDays };
}

async function listAlerts({ now = new Date() } = {}) {
  const visible = await findVisibleAlertCandidates(now, stallDays);
  const total = visible.length;
  const truncated = total > MAX_ALERTS_RETURNED;
  const slice = visible.slice(0, MAX_ALERTS_RETURNED).map((c) => c.id);
  if (slice.length === 0) {
    return { thresholdDays: stallDays, total: 0, truncated: false, data: [] };
  }

  const rows = await prisma.application.findMany({
    where: { id: { in: slice } },
    select: {
      id: true,
      candidateName: true,
      candidateEmail: true,
      stage: true,
      stageEnteredAt: true,
      jobOpening: { select: { id: true, title: true, department: true, status: true } },
      interviewers: {
        orderBy: { assignedAt: 'asc' },
        select: { user: { select: { name: true } } },
      },
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const data = slice.map((id) => serializeAlert(byId.get(id), now));
  return { thresholdDays: stallDays, total, truncated, data };
}

async function dismissAlert({ applicationId, actor, now = new Date() }) {
  const cutoff = stalledCutoff(now, stallDays);
  const stalledApp = await prisma.application.findFirst({
    where: { AND: [{ id: applicationId }, stalledWhere(cutoff)] },
    select: { id: true, stage: true, stageEnteredAt: true },
  });

  if (!stalledApp) {
    const exists = await prisma.application.findUnique({
      where: { id: applicationId },
      select: { id: true },
    });
    if (!exists) {
      throw notFound('Application not found');
    }
    throw conflict(
      'This application is not currently stalled (it may have moved on).',
      'NOT_STALLED',
    );
  }

  const created = await prisma.alertDismissal.createMany({
    data: [
      {
        applicationId: stalledApp.id,
        stage: stalledApp.stage,
        stageEnteredAt: stalledApp.stageEnteredAt,
        dismissedById: actor.id,
      },
    ],
    skipDuplicates: true,
  });

  return {
    dismissed: true,
    alreadyDismissed: created.count === 0,
    applicationId: stalledApp.id,
    stage: stalledApp.stage,
    stageEnteredAt: stalledApp.stageEnteredAt.toISOString(),
  };
}

module.exports = { stalledWhere, findVisibleAlertCandidates, countAlerts, listAlerts, dismissAlert };