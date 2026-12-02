const prisma = require('../prisma');
const { applicationScope } = require('../lib/scope');
const { ACTIVE_STAGES } = require('../domain/pipeline');
const { exportFilename, buildPipelineCsv } = require('../domain/pipelineexport');

async function exportPipeline({ user, now = new Date() }) {
  const rows = await prisma.application.findMany({
    where: {
      AND: [
        applicationScope(user),
        { stage: { in: ACTIVE_STAGES } },
        { jobOpening: { archivedAt: null } },
      ],
    },
    select: {
      id: true,
      candidateName: true,
      candidateEmail: true,
      source: true,
      stage: true,
      stageEnteredAt: true,
      createdAt: true,
      updatedAt: true,
      jobOpening: { select: { title: true, department: true } },
      interviewers: {
        orderBy: { assignedAt: 'asc' },
        select: { user: { select: { name: true } } },
      },
    },
    orderBy: [
      { jobOpening: { title: 'asc' } },
      { stage: 'asc' },
      { createdAt: 'asc' },
      { id: 'asc' },
    ],
  });

  return {
    filename: exportFilename(now),
    body: buildPipelineCsv(rows, now),
  };
}

module.exports = { exportPipeline };