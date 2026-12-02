const { stageLabel } = require('./pipeline');

function describeEvent({ type, actor, subject, fromStage, toStage }) {
  const actorName = actor?.name || 'Someone';
  const subjectName = subject?.name || 'an interviewer';
  const from = fromStage ? stageLabel(fromStage) : '';
  const to = toStage ? stageLabel(toStage) : '';

  switch (type) {
    case 'CREATED':
      return `Application created by ${actorName}`;
    case 'STAGE_CHANGED':
      return `${actorName} moved the application from ${from} to ${to}`;
    case 'REJECTED':
      return `${actorName} rejected the application at ${from}`;
    case 'REINSTATED':
      return `${actorName} reinstated the application to ${to}`;
    case 'FEEDBACK':
      return `${actorName} left feedback`;
    case 'INTERVIEWER_ASSIGNED':
      return `${actorName} added ${subjectName} to the interview panel`;
    case 'INTERVIEWER_REMOVED':
      return `${actorName} removed ${subjectName} from the interview panel`;
    default:
      return `${actorName} made a change (${type})`;
  }
}

function serializeEvent(row) {
  const subject = row.subjectUser ? { id: row.subjectUser.id, name: row.subjectUser.name } : null;
  return {
    id: row.id,
    type: row.type,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
    actor: { id: row.actor.id, name: row.actor.name, role: row.actor.role },
    subject,
    fromStage: row.fromStage ?? null,
    toStage: row.toStage ?? null,
    body: row.body ?? null,
    summary: describeEvent({
      type: row.type,
      actor: row.actor,
      subject,
      fromStage: row.fromStage,
      toStage: row.toStage,
    }),
  };
}

module.exports = { describeEvent, serializeEvent };