const prisma = require('../prisma');
const { notFound } = require('../errors');
const { applicationScope } = require('../lib/scope');
const { serializeEvent } = require('../domain/timeline');

const EVENT_INCLUDE = {
  actor: { select: { id: true, name: true, role: true } },
  subjectUser: { select: { id: true, name: true } },
};

async function getTimeline({ applicationId, user }) {
  const application = await prisma.application.findFirst({
    where: { AND: [{ id: applicationId }, applicationScope(user)] },
    select: { id: true },
  });
  if (!application) throw notFound('Application not found');

  const rows = await prisma.applicationEvent.findMany({
    where: { applicationId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: EVENT_INCLUDE,
  });
  return { events: rows.map(serializeEvent) };
}

async function addFeedback({ applicationId, user, text }) {
  const created = await prisma.$transaction(async (tx) => {
    const assignment = await tx.applicationInterviewer.findUnique({
      where: { applicationId_userId: { applicationId, userId: user.id } },
    });
    if (!assignment) throw notFound('Application not found');

    const now = new Date();
    const event = await tx.applicationEvent.create({
      data: {
        applicationId,
        type: 'FEEDBACK',
        actorId: user.id,
        body: text,
        createdAt: now,
      },
      include: EVENT_INCLUDE,
    });
    await tx.application.update({
      where: { id: applicationId },
      data: { updatedAt: now },
    });
    return event;
  });

  return { event: serializeEvent(created) };
}

module.exports = { getTimeline, addFeedback };