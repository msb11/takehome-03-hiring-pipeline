const { Prisma } = require('@prisma/client');
const prisma = require('../prisma');
const { notFound, conflict } = require('../errors');
const { applicationScope } = require('../lib/scope');
const { shapePanel } = require('../domain/panel');
const { sortSources } = require('../domain/sources');
const { SORTS } = require('./applicationInput');

const LIST_SELECT = {
  id: true, candidateName: true, candidateEmail: true, source: true, stage: true,
  rejectedFromStage: true, stageEnteredAt: true, createdAt: true, updatedAt: true,
  jobOpening: { select: { id: true, title: true, department: true, archivedAt: true } },
};

const activeExistsMessage =
  'This candidate already has an active application for this opening. Open that one instead.';

const isUniqueViolation = (err) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

const archivedFilter = (mode) =>
  mode === 'exclude' ? { jobOpening: { archivedAt: null } }
    : mode === 'only' ? { jobOpening: { archivedAt: { not: null } } }
      : {};

async function listApplications({ user, filters: f }) {
  const where = {
    AND: [
      applicationScope(user),
      f.jobOpeningId ? { jobOpeningId: f.jobOpeningId } : {},
      f.stages.length > 0 ? { stage: { in: f.stages } } : {},
      f.source ? { source: { equals: f.source, mode: 'insensitive' } } : {},
      archivedFilter(f.archived),
      f.q
        ? {
            OR: [
              { candidateName: { contains: f.q, mode: 'insensitive' } },
              { candidateEmail: { contains: f.q.toLowerCase() } },
            ],
          }
        : {},
    ],
  };
  const orderBy = [{ [SORTS[f.sort]]: f.order }, { id: 'asc' }];

  const [data, total] = await prisma.$transaction([
    prisma.application.findMany({ where, orderBy, skip: f.skip, take: f.take, select: LIST_SELECT }),
    prisma.application.count({ where }),
  ]);
  return { data, page: f.page, pageSize: f.pageSize, total, totalPages: Math.ceil(total / f.pageSize) };
}

async function listSources({ user, archived }) {
  const rows = await prisma.application.findMany({
    where: {
      AND: [
        applicationScope(user),
        archivedFilter(archived),
        { source: { not: '' } },
      ],
    },
    distinct: ['source'],
    select: { source: true },
  });
  return { data: sortSources(rows.map((r) => r.source)) };
}

function otherApplicationsFor(email, excludeId) {
  return prisma.application.findMany({
    where: { candidateEmail: email, id: { not: excludeId } },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true, stage: true, rejectedFromStage: true, createdAt: true, stageEnteredAt: true,
      jobOpening: { select: { id: true, title: true } },
    },
  });
}

async function createApplication({ input, actor }) {
  const opening = await prisma.jobOpening.findUnique({
    where: { id: input.jobOpeningId },
    select: { id: true, status: true, archivedAt: true },
  });
  if (!opening) throw notFound('Job opening not found');
  if (opening.archivedAt) {
    throw conflict('This opening is archived. Restore it before adding applications.', 'OPENING_NOT_ACCEPTING');
  }
  if (opening.status !== 'OPEN') {
    throw conflict('This opening is closed and is not accepting applications.', 'OPENING_NOT_ACCEPTING');
  }

  const existing = await prisma.application.findFirst({
    where: { jobOpeningId: input.jobOpeningId, candidateEmail: input.candidateEmail, stage: { not: 'REJECTED' } },
    select: { id: true, stage: true },
  });
  if (existing) {
    throw conflict(activeExistsMessage, 'ACTIVE_APPLICATION_EXISTS', {
      activeApplicationId: existing.id, stage: existing.stage,
    });
  }

  let application;
  try {
    application = await prisma.$transaction(async (tx) => {
      const created = await tx.application.create({ data: input });
      await tx.applicationEvent.create({
        data: {
          applicationId: created.id,
          type: 'CREATED',
          actorId: actor.id,
          toStage: 'APPLIED',
          body: `Application received via ${input.source}`,
        },
      });
      return created;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict(activeExistsMessage, 'ACTIVE_APPLICATION_EXISTS');
    throw err;
  }

  return { application, otherApplications: await otherApplicationsFor(application.candidateEmail, application.id) };
}

async function updateApplication({ id, data }) {
  const existing = await prisma.application.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw notFound('Application not found');
  try {
    const application = await prisma.application.update({ where: { id }, data });
    return { application };
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict(activeExistsMessage, 'ACTIVE_APPLICATION_EXISTS');
    throw err;
  }
}

async function getApplicationDetail({ id, user }) {
  const found = await prisma.application.findFirst({
    where: { AND: [{ id }, applicationScope(user)] },
    include: {
      jobOpening: { select: { id: true, title: true, department: true, status: true, archivedAt: true } },
      interviewers: {
        orderBy: { assignedAt: 'asc' },
        include: { user: { select: { id: true, name: true, email: true, isActive: true } } },
      },
    },
  });
  if (!found) throw notFound('Application not found');

  const { interviewers, ...rest } = found;
  const application = {
    ...rest,
    panel: shapePanel(interviewers),
  };

  if (user.role === 'RECRUITER') {
    application.otherApplications = await otherApplicationsFor(found.candidateEmail, found.id);
  }
  return { application };
}

module.exports = { listApplications, listSources, createApplication, updateApplication, getApplicationDetail };