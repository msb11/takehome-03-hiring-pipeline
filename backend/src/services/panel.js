const { Prisma } = require('@prisma/client');
const prisma = require('../prisma');
const { notFound, conflict, unprocessable } = require('../errors');
const { shapePanel } = require('../domain/panel');

const isUniqueViolation = (err) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

async function listAssignableInterviewers({ includeInactive }) {
  const data = await prisma.user.findMany({
    where: {
      role: 'INTERVIEWER',
      ...(includeInactive ? {} : { isActive: true }),
    },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, isActive: true },
  });
  return { data };
}

async function getPanel(applicationId) {
  const rows = await prisma.applicationInterviewer.findMany({
    where: { applicationId },
    orderBy: { assignedAt: 'asc' },
    include: { user: { select: { id: true, name: true, email: true, isActive: true } } },
  });
  return shapePanel(rows);
}

async function assignInterviewer({ applicationId, userId, actor }) {
  const [application, user] = await Promise.all([
    prisma.application.findUnique({ where: { id: applicationId }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, isActive: true } }),
  ]);
  if (!application) throw notFound('Application not found');
  if (!user) throw notFound('User not found');
  if (user.role !== 'INTERVIEWER') {
    throw unprocessable(
      'Only users with the interviewer role can be assigned to an interview panel.',
      'NOT_AN_INTERVIEWER',
    );
  }
  if (!user.isActive) {
    throw unprocessable(
      'This interviewer account is deactivated and cannot be assigned.',
      'INTERVIEWER_INACTIVE',
    );
  }

  const existing = await prisma.applicationInterviewer.findUnique({
    where: { applicationId_userId: { applicationId, userId } },
  });
  if (existing) {
    throw conflict('This interviewer is already on the panel.', 'ALREADY_ASSIGNED');
  }

  const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.applicationInterviewer.create({
        data: { applicationId, userId, assignedAt: now },
      });
      await tx.applicationEvent.create({
        data: {
          applicationId,
          type: 'INTERVIEWER_ASSIGNED',
          actorId: actor.id,
          subjectUserId: userId,
          createdAt: now,
        },
      });
      await tx.application.update({
        where: { id: applicationId },
        data: { updatedAt: now },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw conflict('This interviewer is already on the panel.', 'ALREADY_ASSIGNED');
    }
    throw err;
  }

  return { panel: await getPanel(applicationId) };
}

async function removeInterviewer({ applicationId, userId, actor }) {
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { id: true },
  });
  if (!application) throw notFound('Application not found');

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.applicationInterviewer.deleteMany({
      where: { applicationId, userId },
    });
    if (count === 0) {
      throw notFound("That interviewer is not on this application's panel", 'NOT_ASSIGNED');
    }
    await tx.applicationEvent.create({
      data: {
        applicationId,
        type: 'INTERVIEWER_REMOVED',
        actorId: actor.id,
        subjectUserId: userId,
        createdAt: now,
      },
    });
    await tx.application.update({
      where: { id: applicationId },
      data: { updatedAt: now },
    });
  });

  return { panel: await getPanel(applicationId) };
}

module.exports = { listAssignableInterviewers, getPanel, assignInterviewer, removeInterviewer };