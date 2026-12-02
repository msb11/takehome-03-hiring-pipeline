const { daysInStage } = require('./pipelineexport');

const DAY_MS = 86400000;

function stalledCutoff(now, days) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  return new Date(nowMs - days * DAY_MS);
}

function isStalled(stageEnteredAt, now, days) {
  const enteredMs = stageEnteredAt instanceof Date ? stageEnteredAt.getTime() : Date.parse(stageEnteredAt);
  return enteredMs < stalledCutoff(now, days).getTime();
}

function dismissalKey(applicationId, stageEnteredAt) {
  const enteredMs = stageEnteredAt instanceof Date ? stageEnteredAt.getTime() : Date.parse(stageEnteredAt);
  return `${applicationId}:${enteredMs}`;
}

function visibleAlerts(candidates, dismissals) {
  const dismissed = new Set(
    dismissals.map((d) => dismissalKey(d.applicationId, d.stageEnteredAt)),
  );
  return candidates.filter((c) => !dismissed.has(dismissalKey(c.id, c.stageEnteredAt)));
}

function serializeAlert(row, now = new Date()) {
  const entered = row.stageEnteredAt instanceof Date ? row.stageEnteredAt : new Date(row.stageEnteredAt);
  return {
    applicationId: row.id,
    candidateName: row.candidateName,
    candidateEmail: row.candidateEmail,
    stage: row.stage,
    stageEnteredAt: entered.toISOString(),
    daysInStage: daysInStage(entered, now),
    jobOpening: {
      id: row.jobOpening.id,
      title: row.jobOpening.title,
      department: row.jobOpening.department,
      status: row.jobOpening.status,
    },
    interviewers: (row.interviewers || []).map((i) => i.user.name),
  };
}

module.exports = {
  DAY_MS,
  stalledCutoff,
  isStalled,
  dismissalKey,
  visibleAlerts,
  serializeAlert,
};