const { toCsv } = require('../lib/csv');

const MS_PER_DAY = 86400000;

const PIPELINE_CSV_HEADERS = [
  'application_id',
  'candidate_name',
  'candidate_email',
  'job_opening',
  'department',
  'source',
  'stage',
  'stage_entered_at',
  'days_in_stage',
  'applied_at',
  'last_updated_at',
  'interviewers',
];

function daysInStage(stageEnteredAt, now = new Date()) {
  const enteredMs = stageEnteredAt instanceof Date ? stageEnteredAt.getTime() : Date.parse(stageEnteredAt);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  return Math.max(0, Math.floor((nowMs - enteredMs) / MS_PER_DAY));
}

function exportFilename(now = new Date()) {
  const dateStr = (now instanceof Date ? now : new Date(now)).toISOString().slice(0, 10);
  return `pipeline-${dateStr}.csv`;
}

function buildPipelineCsv(rows, now = new Date()) {
  const columns = [
    { header: 'application_id', value: (r) => r.id },
    { header: 'candidate_name', value: (r) => r.candidateName },
    { header: 'candidate_email', value: (r) => r.candidateEmail },
    { header: 'job_opening', value: (r) => r.jobOpening.title },
    { header: 'department', value: (r) => r.jobOpening.department },
    { header: 'source', value: (r) => r.source },
    { header: 'stage', value: (r) => r.stage },
    { header: 'stage_entered_at', value: (r) => (r.stageEnteredAt instanceof Date ? r.stageEnteredAt : new Date(r.stageEnteredAt)) },
    { header: 'days_in_stage', value: (r) => daysInStage(r.stageEnteredAt, now) },
    { header: 'applied_at', value: (r) => (r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt)) },
    { header: 'last_updated_at', value: (r) => (r.updatedAt instanceof Date ? r.updatedAt : new Date(r.updatedAt)) },
    { header: 'interviewers', value: (r) => (r.interviewers || []).map((i) => i.user.name).join('; ') },
  ];
  return toCsv(columns, rows);
}

module.exports = { daysInStage, exportFilename, PIPELINE_CSV_HEADERS, buildPipelineCsv };