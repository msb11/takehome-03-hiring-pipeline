const test = require('node:test');
const assert = require('node:assert/strict');
const {
  daysInStage, exportFilename, PIPELINE_CSV_HEADERS, buildPipelineCsv,
} = require('../src/domain/pipelineexport');

test('daysInStage floors whole days and clamps future timestamps to 0', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  assert.equal(daysInStage(new Date('2026-12-03T12:00:00.000Z'), now), 12);
  assert.equal(daysInStage(new Date('2026-12-03T14:24:00.000Z'), now), 11);
  assert.equal(daysInStage(new Date('2026-12-16T00:00:00.000Z'), now), 0);
});

test('exportFilename formats UTC date even near midnight UTC', () => {
  assert.equal(exportFilename(new Date('2026-12-02T23:59:59.000Z')), 'pipeline-2026-12-02.csv');
  assert.equal(exportFilename(new Date('2026-12-03T00:00:01.000Z')), 'pipeline-2026-12-03.csv');
});

test('PIPELINE_CSV_HEADERS matches exact specification', () => {
  assert.deepEqual(PIPELINE_CSV_HEADERS, [
    'application_id', 'candidate_name', 'candidate_email', 'job_opening', 'department',
    'source', 'stage', 'stage_entered_at', 'days_in_stage', 'applied_at', 'last_updated_at', 'interviewers',
  ]);
});

test('buildPipelineCsv formats rows, quotes/guards cells, joins interviewers, and computes days', () => {
  const now = new Date('2026-12-15T00:00:00.000Z');
  const rows = [
    {
      id: 'app1',
      candidateName: 'Rao, "Asha"',
      candidateEmail: 'asha@example.com',
      source: 'LinkedIn',
      stage: 'INTERVIEW',
      stageEnteredAt: new Date('2026-12-03T00:00:00.000Z'),
      createdAt: new Date('2026-12-01T08:00:00.000Z'),
      updatedAt: new Date('2026-12-03T00:00:00.000Z'),
      jobOpening: { title: 'Backend Engineer', department: 'Engineering' },
      interviewers: [{ user: { name: 'Arjun Verma' } }, { user: { name: 'Neha Gupta' } }],
    },
    {
      id: 'app2',
      candidateName: '=cmd',
      candidateEmail: 'cmd@example.com',
      source: 'Referral',
      stage: 'APPLIED',
      stageEnteredAt: new Date('2026-12-14T12:00:00.000Z'),
      createdAt: new Date('2026-12-14T12:00:00.000Z'),
      updatedAt: new Date('2026-12-14T12:00:00.000Z'),
      jobOpening: { title: 'Product Designer', department: 'Design' },
      interviewers: [],
    },
  ];

  const csv = buildPipelineCsv(rows, now);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], PIPELINE_CSV_HEADERS.join(','));
  assert.equal(
    lines[1],
    'app1,"Rao, ""Asha""",asha@example.com,Backend Engineer,Engineering,LinkedIn,INTERVIEW,2026-12-03T00:00:00.000Z,12,2026-12-01T08:00:00.000Z,2026-12-03T00:00:00.000Z,Arjun Verma; Neha Gupta',
  );
  assert.equal(
    lines[2],
    "app2,'=cmd,cmd@example.com,Product Designer,Design,Referral,APPLIED,2026-12-14T12:00:00.000Z,0,2026-12-14T12:00:00.000Z,2026-12-14T12:00:00.000Z,",
  );
  assert.equal(lines[3], '');
});