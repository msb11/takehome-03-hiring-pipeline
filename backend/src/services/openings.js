const prisma = require('../prisma');
const { notFound, conflict } = require('../errors');
const { ALL_STAGES, ACTIVE_STAGES } = require('../domain/pipeline');

const OPENING_SELECT = {
  id: true, title: true, department: true, description: true, status: true,
  archivedAt: true, createdAt: true, updatedAt: true,
  createdBy: { select: { id: true, name: true } },
};
async function stageCountsFor(ids) {
  const counts = new Map(ids.map((id) => [id, Object.fromEntries(ALL_STAGES.map((s) => [s, 0]))]));
  if (ids.length > 0) {
    const rows = await prisma.application.groupBy({
      by: ['jobOpeningId', 'stage'],
      where: { jobOpeningId: { in: ids } },
      _count: { _all: true },
    });
    for (const row of rows) counts.get(row.jobOpeningId)[row.stage] = row._count._all;
  }
  return counts;
}

function withCounts(opening, byStage) {
  const total = Object.values(byStage).reduce((sum, n) => sum + n, 0);
  const active = ACTIVE_STAGES.reduce((sum, stage) => sum + byStage[stage], 0);
  return { ...opening, counts: { total, active, byStage } };
}

const archivedFilter = (mode) =>
  mode === 'exclude' ? { archivedAt: null } : mode === 'only' ? { archivedAt: { not: null } } : {};

async function listOpenings({ archived, status }) {
  const rows = await prisma.jobOpening.findMany({
    where: { ...archivedFilter(archived), ...(status ? { status } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: OPENING_SELECT,
  });
  const counts = await stageCountsFor(rows.map((r) => r.id));
  return { data: rows.map((r) => withCounts(r, counts.get(r.id))) };
}

async function getOpening(id) {
  const opening = await prisma.jobOpening.findUnique({ where: { id }, select: OPENING_SELECT });
  if (!opening) throw notFound('Job opening not found');
  const counts = await stageCountsFor([id]);
  return { opening: withCounts(opening, counts.get(id)) };
}

async function assertOpeningExists(id) {
  const found = await prisma.jobOpening.findUnique({ where: { id }, select: { id: true } });
  if (!found) throw notFound('Job opening not found');
}

async function createOpening({ input, actor }) {
  const created = await prisma.jobOpening.create({
    data: { ...input, createdById: actor.id },
    select: { id: true },
  });
  return getOpening(created.id);
}

async function updateOpening({ id, data }) {
  await assertOpeningExists(id);
  await prisma.jobOpening.update({ where: { id }, data });
  return getOpening(id);
}
async function setArchived(id, archive) {
  const now = new Date();
  const { count } = await prisma.jobOpening.updateMany({
    where: archive ? { id, archivedAt: null } : { id, archivedAt: { not: null } },
    data: { archivedAt: archive ? now : null, updatedAt: now },
  });
  if (count === 0) {
    await assertOpeningExists(id);
    throw archive
      ? conflict('This opening is already archived.', 'ALREADY_ARCHIVED')
      : conflict('This opening is not archived.', 'NOT_ARCHIVED');
  }
  return getOpening(id);
}

module.exports = {
  listOpenings, getOpening, assertOpeningExists, createOpening, updateOpening, setArchived, stageCountsFor,
};