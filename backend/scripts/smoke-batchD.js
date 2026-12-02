require('dotenv').config({ quiet: true });
const prisma = require('../src/prisma');
const { stallDays } = require('../src/config');
const { ACTIVE_STAGES, ALL_STAGES } = require('../src/domain/pipeline');
const { DAY_MS, dismissalKey } = require('../src/domain/alerts');
const {
  WEEKLY_BUCKETS, startOfUtcWeek, startOfUtcMonth, weekBuckets, isoDate, bucketByWeek,
} = require('../src/domain/dashboard');
const { sortSources } = require('../src/domain/sources');

const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4000}`;
const mutate = process.argv.includes('--mutate');
let failures = 0;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json, headers: res.headers };
}

function check(name, ok, extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + JSON.stringify(extra)}`);
  if (!ok) failures++;
}

function skip(name, reason) {
  console.log(`SKIP  ${name}  (precondition changed: ${reason})`);
}

async function login(email) {
  const res = await call('POST', '/api/auth/login', { body: { email, password: 'password123' } });
  if (!res.json?.token) throw new Error(`cannot log in as ${email}: ${JSON.stringify(res)}`);
  return { token: res.json.token, user: res.json.user };
}

async function main() {
  const rec = await login('recruiter@demo.com');
  const int1 = await login('interviewer1@demo.com');
  const R = rec.token;
  const get = (path, token = R) => call('GET', path, { token });

  check('anonymous GET /api/alerts returns 401', (await call('GET', '/api/alerts')).status === 401);
  check('anonymous GET /api/alerts/count returns 401', (await call('GET', '/api/alerts/count')).status === 401);
  check('anonymous POST /api/alerts/x/dismiss returns 401', (await call('POST', '/api/alerts/x/dismiss')).status === 401);
  check('anonymous GET /api/dashboard returns 401', (await call('GET', '/api/dashboard')).status === 401);
  check('anonymous GET /api/applications/sources returns 401', (await call('GET', '/api/applications/sources')).status === 401);

  check('interviewer gets 403 on all four alert and dashboard endpoints',
    (await get('/api/alerts', int1.token)).status === 403
      && (await get('/api/alerts/count', int1.token)).status === 403
      && (await call('POST', '/api/alerts/x/dismiss', { token: int1.token })).status === 403
      && (await get('/api/dashboard', int1.token)).status === 403);

  const badSourceQuery = await get('/api/applications/sources?archived=bogus');
  check('GET /api/applications/sources?archived=bogus returns 400 VALIDATION_ERROR',
    badSourceQuery.status === 400 && badSourceQuery.json?.error?.code === 'VALIDATION_ERROR',
    badSourceQuery);

  const recSourcesRes = await get('/api/applications/sources');
  const recSourcesOnlyRes = await get('/api/applications/sources?archived=only');
  const expectedRecSources = sortSources(
    (
      await prisma.application.findMany({
        where: { jobOpening: { archivedAt: null }, source: { not: '' } },
        distinct: ['source'],
        select: { source: true },
      })
    ).map((r) => r.source),
  );
  const expectedArchivedSources = sortSources(
    (
      await prisma.application.findMany({
        where: { jobOpening: { archivedAt: { not: null } }, source: { not: '' } },
        distinct: ['source'],
        select: { source: true },
      })
    ).map((r) => r.source),
  );
  check('recruiter GET /api/applications/sources matches distinct sorted sources (default exclude & archived=only)',
    recSourcesRes.status === 200
      && JSON.stringify(recSourcesRes.json?.data) === JSON.stringify(expectedRecSources)
      && recSourcesOnlyRes.status === 200
      && JSON.stringify(recSourcesOnlyRes.json?.data) === JSON.stringify(expectedArchivedSources),
    { defaultData: recSourcesRes.json, onlyData: recSourcesOnlyRes.json });

  const intSourcesRes = await get('/api/applications/sources', int1.token);
  const intSourcesExclRes = await get('/api/applications/sources?archived=exclude', int1.token);
  const expectedIntSources = sortSources(
    (
      await prisma.application.findMany({
        where: { interviewers: { some: { userId: int1.user.id } }, source: { not: '' } },
        distinct: ['source'],
        select: { source: true },
      })
    ).map((r) => r.source),
  );
  const expectedIntExclSources = sortSources(
    (
      await prisma.application.findMany({
        where: {
          interviewers: { some: { userId: int1.user.id } },
          jobOpening: { archivedAt: null },
          source: { not: '' },
        },
        distinct: ['source'],
        select: { source: true },
      })
    ).map((r) => r.source),
  );
  check('interviewer1 GET /api/applications/sources only returns sources from assigned applications',
    intSourcesRes.status === 200
      && JSON.stringify(intSourcesRes.json?.data) === JSON.stringify(expectedIntSources)
      && intSourcesExclRes.status === 200
      && JSON.stringify(intSourcesExclRes.json?.data) === JSON.stringify(expectedIntExclSources),
    { defaultData: intSourcesRes.json, exclData: intSourcesExclRes.json });

  const beforeRead = new Date();
  const alertsRes = await get('/api/alerts');
  const countRes = await get('/api/alerts/count');
  const dashRes = await get('/api/dashboard');
  const afterRead = new Date();

  check('all GET responses in alerts and dashboard carry Cache-Control: no-store',
    (alertsRes.headers.get('cache-control') || '').includes('no-store')
      && (countRes.headers.get('cache-control') || '').includes('no-store')
      && (dashRes.headers.get('cache-control') || '').includes('no-store'));

  const alertItems = alertsRes.json?.data || [];
  const shapeOk = alertsRes.status === 200
    && alertsRes.json.thresholdDays === stallDays
    && typeof alertsRes.json.total === 'number'
    && typeof alertsRes.json.truncated === 'boolean'
    && (alertsRes.json.truncated ? alertItems.length === 200 : alertItems.length === alertsRes.json.total)
    && alertItems.every((item) =>
      typeof item.applicationId === 'string'
        && typeof item.candidateName === 'string'
        && typeof item.candidateEmail === 'string'
        && ACTIVE_STAGES.includes(item.stage)
        && typeof item.stageEnteredAt === 'string'
        && typeof item.daysInStage === 'number'
        && item.jobOpening
        && typeof item.jobOpening.id === 'string'
        && typeof item.jobOpening.title === 'string'
        && typeof item.jobOpening.department === 'string'
        && typeof item.jobOpening.status === 'string'
        && Array.isArray(item.interviewers));
  check('GET /api/alerts returns 200 with documented shape and thresholdDays=10', shapeOk, alertsRes.json);

  const dbAlertRows = await prisma.application.findMany({
    where: { id: { in: alertItems.map((i) => i.applicationId) } },
    select: { id: true, stage: true, stageEnteredAt: true, jobOpening: { select: { archivedAt: true } } },
  });
  const dbAlertMap = new Map(dbAlertRows.map((r) => [r.id, r]));
  const cutoffSafe = new Date(afterRead.getTime() - stallDays * DAY_MS);
  const ascendingEntered = alertItems.every(
    (item, idx) => idx === 0 || Date.parse(alertItems[idx - 1].stageEnteredAt) <= Date.parse(item.stageEnteredAt),
  );
  const soundOk = dbAlertRows.length === alertItems.length
    && ascendingEntered
    && alertItems.every((item) => {
      const db = dbAlertMap.get(item.applicationId);
      return db
        && ACTIVE_STAGES.includes(db.stage)
        && db.jobOpening.archivedAt === null
        && db.stageEnteredAt.getTime() < cutoffSafe.getTime()
        && item.daysInStage >= stallDays;
    });
  check('alerts list items are sound (active stage, >10d, non-archived) and ordered ascending', soundOk);

  const looseCutoff = new Date(afterRead.getTime() - (stallDays * DAY_MS - 60000));
  const strictCutoff = new Date(beforeRead.getTime() - (stallDays * DAY_MS + 60000));
  const rawStalled = await prisma.application.findMany({
    where: { stage: { in: ACTIVE_STAGES }, stageEnteredAt: { lt: looseCutoff }, jobOpening: { archivedAt: null } },
    select: { id: true, stageEnteredAt: true },
    orderBy: [{ stageEnteredAt: 'asc' }, { id: 'asc' }],
  });
  const allDismissals = rawStalled.length
    ? await prisma.alertDismissal.findMany({
        where: { applicationId: { in: rawStalled.map((r) => r.id) } },
        select: { applicationId: true, stageEnteredAt: true },
      })
    : [];
  const dismissedKeys = new Set(allDismissals.map((d) => dismissalKey(d.applicationId, d.stageEnteredAt)));
  const visibleAll = rawStalled.filter((r) => !dismissedKeys.has(dismissalKey(r.id, r.stageEnteredAt)));
  const boundaryIds = new Set(
    visibleAll.filter((r) => r.stageEnteredAt.getTime() >= strictCutoff.getTime()).map((r) => r.id),
  );
  const definiteIds = visibleAll.filter((r) => !boundaryIds.has(r.id)).slice(0, 200).map((r) => r.id);
  const returnedStableIds = alertItems.map((i) => i.applicationId).filter((id) => !boundaryIds.has(id));
  check('alerts list matches independent Prisma completeness check',
    JSON.stringify(returnedStableIds) === JSON.stringify(definiteIds),
    { returned: returnedStableIds.length, expected: definiteIds.length });

  const returnedIdSet = new Set(alertItems.map((i) => i.applicationId));
  const positiveAnchors = [
    ['Rohan Mehta', 'rohan.mehta@example.com'],
    ['Vikram Singh', 'vikram.singh@example.com'],
    ['Ishita Kapoor', 'ishita.kapoor@example.com'],
    ['Manish Joshi', 'manish.joshi@example.com'],
    ['Pooja Nair', 'pooja.nair@example.com'],
  ];
  for (const [label, email] of positiveAnchors) {
    const app = await prisma.application.findFirst({
      where: { candidateEmail: email },
      include: { jobOpening: true, alertDismissals: true },
    });
    const isEligible = app
      && ACTIVE_STAGES.includes(app.stage)
      && app.jobOpening.archivedAt === null
      && app.stageEnteredAt.getTime() < strictCutoff.getTime()
      && !app.alertDismissals.some((d) => d.stageEnteredAt.getTime() === app.stageEnteredAt.getTime());
    if (!isEligible) {
      skip(`anchor: ${label} is present in alerts list`, `${email} is no longer an undismissed stalled app`);
    } else {
      check(`anchor: ${label} is present in alerts list`, returnedIdSet.has(app.id));
    }
  }

  const ananya = await prisma.application.findFirst({
    where: { candidateEmail: 'ananya.iyer@example.com' },
    include: { jobOpening: true, alertDismissals: true },
  });
  const ananyaDismissed = ananya
    && ACTIVE_STAGES.includes(ananya.stage)
    && ananya.jobOpening.archivedAt === null
    && ananya.stageEnteredAt.getTime() < strictCutoff.getTime()
    && ananya.alertDismissals.some((d) => d.stageEnteredAt.getTime() === ananya.stageEnteredAt.getTime());
  if (!ananyaDismissed) {
    skip('anchor: Ananya Iyer (dismissed) is absent from alerts list', 'Ananya is not currently stalled with a matching dismissal');
  } else {
    check('anchor: Ananya Iyer (dismissed) is absent from alerts list', !returnedIdSet.has(ananya.id));
  }

  const negativeAnchors = [
    ['Aditi Rao (HIRED)', 'aditi.rao@example.com', (a) => a.stage === 'HIRED'],
    ['Tanvi Desai (REJECTED)', 'tanvi.desai@example.com', (a) => a.stage === 'REJECTED'],
    ['Mohit Jain (archived opening)', 'mohit.jain@example.com', (a) => a.jobOpening.archivedAt !== null],
  ];
  for (const [label, email, pred] of negativeAnchors) {
    const app = await prisma.application.findFirst({
      where: { candidateEmail: email },
      include: { jobOpening: true },
    });
    if (!app || !pred(app)) {
      skip(`anchor: ${label} is absent from alerts list`, `${email} state drifted`);
    } else {
      check(`anchor: ${label} is absent from alerts list`, !returnedIdSet.has(app.id));
    }
  }

  check('GET /api/alerts/count matches alerts total and thresholdDays=10',
    countRes.status === 200
      && Number.isInteger(countRes.json.count)
      && countRes.json.count === alertsRes.json.total
      && countRes.json.thresholdDays === stallDays
      && (boundaryIds.size > 0 || countRes.json.count === visibleAll.length),
    countRes.json);

  const dismissRowsBefore = await prisma.alertDismissal.count();
  const nonStalledCandidates = [];
  for (const email of ['tanvi.desai@example.com', 'aditi.rao@example.com', 'mohit.jain@example.com']) {
    const app = await prisma.application.findFirst({
      where: { candidateEmail: email },
      include: { jobOpening: true },
    });
    if (app && (!ACTIVE_STAGES.includes(app.stage) || app.jobOpening.archivedAt !== null || app.stageEnteredAt.getTime() > looseCutoff.getTime())) {
      nonStalledCandidates.push(app.id);
    }
  }
  let refuseOk = true;
  for (const id of nonStalledCandidates) {
    const r = await call('POST', `/api/alerts/${id}/dismiss`, { token: R });
    if (r.status !== 409 || r.json?.error?.code !== 'NOT_STALLED') refuseOk = false;
  }
  const notFoundDismiss = await call('POST', '/api/alerts/nonexistent-app-id/dismiss', { token: R });
  check('dismiss refuses non-stalled apps with 409 NOT_STALLED and unknown id with 404',
    refuseOk && notFoundDismiss.status === 404 && notFoundDismiss.json?.error?.code === 'NOT_FOUND',
    notFoundDismiss);
  check('refused dismiss calls write zero rows to alert_dismissals',
    (await prisma.alertDismissal.count()) === dismissRowsBefore);

  if (!ananyaDismissed) {
    skip('idempotent dismiss on Ananya writes nothing and returns alreadyDismissed=true', 'Ananya state drifted');
  } else {
    const ananyaRowsBefore = await prisma.alertDismissal.findMany({
      where: { applicationId: ananya.id },
      orderBy: { id: 'asc' },
    });
    const idemRes = await call('POST', `/api/alerts/${ananya.id}/dismiss`, { token: R });
    const ananyaRowsAfter = await prisma.alertDismissal.findMany({
      where: { applicationId: ananya.id },
      orderBy: { id: 'asc' },
    });
    const countAfterIdem = await get('/api/alerts/count');
    check('idempotent dismiss on Ananya writes nothing and returns alreadyDismissed=true',
      idemRes.status === 200
        && idemRes.json.dismissed === true
        && idemRes.json.alreadyDismissed === true
        && ananyaRowsAfter.length === ananyaRowsBefore.length
        && ananyaRowsAfter.every((r, i) => r.dismissedAt.getTime() === ananyaRowsBefore[i].dismissedAt.getTime())
        && countAfterIdem.json.count === countRes.json.count,
      idemRes.json);
  }

  const dash = dashRes.json;
  const dashGenAt = new Date(dash.generatedAt);
  const expectedOpenPositions = await prisma.jobOpening.count({ where: { status: 'OPEN', archivedAt: null } });
  const expectedActiveApps = await prisma.application.count({
    where: { stage: { in: ACTIVE_STAGES }, jobOpening: { archivedAt: null } },
  });
  const expectedHiresMonth = await prisma.application.count({
    where: { stage: 'HIRED', stageEnteredAt: { gte: startOfUtcMonth(dashGenAt) }, jobOpening: { archivedAt: null } },
  });
  const expectedInterviewsWeek = await prisma.application.count({
    where: {
      stage: 'INTERVIEW',
      stageEnteredAt: { gte: startOfUtcWeek(dashGenAt) },
      jobOpening: { archivedAt: null },
    },
  });

  check('GET /api/dashboard headline numbers match independent Prisma computations',
    dashRes.status === 200
      && dash.headline.openPositions === expectedOpenPositions
      && dash.headline.activeApplications === expectedActiveApps
      && dash.headline.hiresThisMonth === expectedHiresMonth
      && dash.headline.interviewsThisWeek === expectedInterviewsWeek,
    { api: dash.headline, expected: { expectedOpenPositions, expectedActiveApps, expectedHiresMonth, expectedInterviewsWeek } });

  const stageGrouped = await prisma.application.groupBy({
    by: ['stage'],
    where: { jobOpening: { archivedAt: null } },
    _count: { _all: true },
  });
  const expectedByStage = Object.fromEntries(ALL_STAGES.map((s) => [s, 0]));
  for (const row of stageGrouped) expectedByStage[row.stage] = row._count._all;

  const openingStageGrouped = await prisma.application.groupBy({
    by: ['jobOpeningId', 'stage'],
    where: { jobOpening: { archivedAt: null } },
    _count: { _all: true },
  });
  const byOpeningMap = new Map();
  for (const row of openingStageGrouped) {
    if (!byOpeningMap.has(row.jobOpeningId)) {
      byOpeningMap.set(row.jobOpeningId, Object.fromEntries(ALL_STAGES.map((s) => [s, 0])));
    }
    byOpeningMap.get(row.jobOpeningId)[row.stage] = row._count._all;
  }

  const openingCountsOk = dash.byOpening.every((o) => {
    const exp = byOpeningMap.get(o.id) || Object.fromEntries(ALL_STAGES.map((s) => [s, 0]));
    const expTotal = ALL_STAGES.reduce((sum, s) => sum + exp[s], 0);
    const expActive = ACTIVE_STAGES.reduce((sum, s) => sum + exp[s], 0);
    return o.counts.total === expTotal
      && o.counts.active === expActive
      && ALL_STAGES.every((s) => o.counts.byStage[s] === exp[s]);
  });
  const openingSortedOk = dash.byOpening.every(
    (o, i) => i === 0
      || dash.byOpening[i - 1].counts.active > o.counts.active
      || (dash.byOpening[i - 1].counts.active === o.counts.active
        && dash.byOpening[i - 1].title.localeCompare(o.title) <= 0),
  );
  const openingTitles = new Set(dash.byOpening.map((o) => o.title));
  const sumOpeningTotals = dash.byOpening.reduce((sum, o) => sum + o.counts.total, 0);
  const sumByStageAll = ALL_STAGES.reduce((sum, s) => sum + dash.byStage[s], 0);
  const sumByStageActive = ACTIVE_STAGES.reduce((sum, s) => sum + dash.byStage[s], 0);

  check('dashboard byStage, byOpening, archived exclusion, closed inclusion, and ordering match Prisma',
    ALL_STAGES.every((s) => dash.byStage[s] === expectedByStage[s])
      && sumByStageAll === sumOpeningTotals
      && sumByStageActive === dash.headline.activeApplications
      && openingCountsOk
      && openingSortedOk
      && !openingTitles.has('Junior Data Analyst')
      && openingTitles.has('Support Team Lead'));

  const expectedBuckets = weekBuckets(dashGenAt, WEEKLY_BUCKETS);
  let weeklyCountsOk = dash.weekly.length === 13
    && dash.weekly[12].weekStart === isoDate(startOfUtcWeek(dashGenAt))
    && dash.weekly.some((b) => b.count > 0);
  for (let i = 0; i < dash.weekly.length; i += 1) {
    const start = expectedBuckets[i];
    const end = new Date(start.getTime() + 7 * DAY_MS);
    if (dash.weekly[i].weekStart !== isoDate(start)) weeklyCountsOk = false;
    const cnt = await prisma.application.count({
      where: { createdAt: { gte: start, lt: end }, jobOpening: { archivedAt: null } },
    });
    if (dash.weekly[i].count !== cnt) weeklyCountsOk = false;
  }
  check('dashboard weekly has 13 ascending UTC Mondays matching Prisma weekly counts', weeklyCountsOk);

  if (!mutate) {
    console.log('\nSKIP alert lifecycle, dismissal, and dashboard mutation checks (add --mutate to run them once)');
    return;
  }

  const baselineCount = (await get('/api/alerts/count')).json.count;
  const b0Dash = (await get('/api/dashboard')).json;

  const stamp = new Date().toISOString();
  const openingRes = await call('POST', '/api/openings', {
    token: R,
    body: { title: `[smoke] Batch D ${stamp}`, department: 'QA', description: 'Created by scripts/smoke-batchD.js' },
  });
  const openingId = openingRes.json?.opening?.id;
  if (!openingId) throw new Error('cannot continue without smoke opening');

  try {
    const nowMs = Date.now();
    const specs = [
      { key: 'S1', stage: 'SCREENING', enteredDays: 15, createdDays: 15 },
      { key: 'S2', stage: 'INTERVIEW', enteredDays: 12, createdDays: 20 },
      { key: 'S3', stage: 'APPLIED', enteredDays: 5, createdDays: 5 },
      { key: 'S4', stage: 'OFFER', enteredDays: 9, createdDays: 30 },
    ];
    const createdApps = {};

    // The API cannot create backdated timestamps, so insert aged applications and events directly via Prisma.
    for (let i = 0; i < specs.length; i += 1) {
      const s = specs[i];
      const createdAt = new Date(nowMs - s.createdDays * DAY_MS);
      const stageEnteredAt = new Date(nowMs - s.enteredDays * DAY_MS);
      const app = await prisma.application.create({
        data: {
          jobOpeningId: openingId,
          candidateName: `Smoke D ${s.key}`,
          candidateEmail: `smoke.batchd.${s.key.toLowerCase()}.${nowMs + i}@example.com`,
          source: 'Smoke',
          stage: s.stage,
          stageEnteredAt,
          createdAt,
          updatedAt: stageEnteredAt,
        },
      });
      const events = [
        {
          applicationId: app.id,
          type: 'CREATED',
          actorId: rec.user.id,
          toStage: 'APPLIED',
          createdAt,
        },
      ];
      if (s.stage !== 'APPLIED') {
        events.push({
          applicationId: app.id,
          type: 'STAGE_CHANGED',
          actorId: rec.user.id,
          fromStage: 'APPLIED',
          toStage: s.stage,
          createdAt: stageEnteredAt,
        });
      }
      await prisma.applicationEvent.createMany({ data: events });
      createdApps[s.key] = app;
    }
    const { S1, S2, S3, S4 } = createdApps;
    check('setup: created smoke opening and inserted backdated applications S1..S4', true);

    const afterInsertCount = (await get('/api/alerts/count')).json.count;
    const afterInsertList = (await get('/api/alerts')).json.data;
    const s1Item = afterInsertList.find((x) => x.applicationId === S1.id);
    const s2Item = afterInsertList.find((x) => x.applicationId === S2.id);
    check('after insert: alert count is B0 + 2, S1 (15d) and S2 (12d) listed, S3 and S4 absent',
      afterInsertCount === baselineCount + 2
        && s1Item?.daysInStage === 15
        && s2Item?.daysInStage === 12
        && !afterInsertList.some((x) => x.applicationId === S3.id || x.applicationId === S4.id));

    await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { status: 'CLOSED' } });
    const closedList = (await get('/api/alerts')).json.data;
    check('closed opening still alerts for S1 and S2',
      closedList.some((x) => x.applicationId === S1.id) && closedList.some((x) => x.applicationId === S2.id));
    await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { status: 'OPEN' } });

    const disS1 = await call('POST', `/api/alerts/${S1.id}/dismiss`, { token: R });
    const s1DbRows = await prisma.alertDismissal.findMany({ where: { applicationId: S1.id } });
    const disS1Again = await call('POST', `/api/alerts/${S1.id}/dismiss`, { token: R });
    const s1DbRowsAfter = await prisma.alertDismissal.findMany({ where: { applicationId: S1.id } });
    const listAfterS1 = (await get('/api/alerts')).json.data;
    check('dismissing S1 returns 200 (alreadyDismissed=false), drops count to B0 + 1, and writes 1 DB row',
      disS1.status === 200
        && disS1.json.alreadyDismissed === false
        && (await get('/api/alerts/count')).json.count === baselineCount + 1
        && !listAfterS1.some((x) => x.applicationId === S1.id)
        && s1DbRows.length === 1
        && s1DbRows[0].stageEnteredAt.getTime() === S1.stageEnteredAt.getTime()
        && s1DbRows[0].stage === 'SCREENING'
        && s1DbRows[0].dismissedById === rec.user.id);
    check('dismissing S1 a second time returns 200 with alreadyDismissed=true and keeps 1 DB row',
      disS1Again.status === 200 && disS1Again.json.alreadyDismissed === true && s1DbRowsAfter.length === 1);

    const [raceA, raceB] = await Promise.all([
      call('POST', `/api/alerts/${S2.id}/dismiss`, { token: R }),
      call('POST', `/api/alerts/${S2.id}/dismiss`, { token: R }),
    ]);
    const falseFlags = [raceA.json.alreadyDismissed, raceB.json.alreadyDismissed].filter((v) => v === false).length;
    const s2DbRows = await prisma.alertDismissal.findMany({ where: { applicationId: S2.id } });
    check('concurrent dismiss calls on S2 are idempotent (one false, one true, 1 DB row, count back to B0)',
      raceA.status === 200 && raceB.status === 200 && falseFlags === 1
        && s2DbRows.length === 1
        && (await get('/api/alerts/count')).json.count === baselineCount);

    await call('POST', `/api/applications/${S1.id}/advance`, { token: R });
    const dashAfterS1Adv = (await get('/api/dashboard')).json;
    check('advancing S1 into INTERVIEW increments dashboard interviewsThisWeek by 1',
      dashAfterS1Adv.headline.interviewsThisWeek === b0Dash.headline.interviewsThisWeek + 1);
    const notStalledYet = !(await get('/api/alerts')).json.data.some((x) => x.applicationId === S1.id);
    // Simulate the passage of 11 days on applications.stageEnteredAt (events are never modified).
    await prisma.application.update({
      where: { id: S1.id },
      data: { stageEnteredAt: new Date(Date.now() - 11 * DAY_MS) },
    });
    const reappearedList = (await get('/api/alerts')).json.data;
    const s1Reappeared = reappearedList.find((x) => x.applicationId === S1.id);
    const reDismissS1 = await call('POST', `/api/alerts/${S1.id}/dismiss`, { token: R });
    const s1TotalDismissals = await prisma.alertDismissal.count({ where: { applicationId: S1.id } });
    check('advancing S1 clears alert; re-stalling S1 at 11 days makes alert return; re-dismissing creates 2nd row',
      notStalledYet
        && s1Reappeared?.stage === 'INTERVIEW'
        && reDismissS1.status === 200
        && reDismissS1.json.alreadyDismissed === false
        && s1TotalDismissals === 2
        && (await get('/api/alerts/count')).json.count === baselineCount);

    await call('POST', `/api/applications/${S2.id}/reject`, { token: R, body: { reason: 'smoke reject' } });
    await call('POST', `/api/applications/${S2.id}/reinstate`, { token: R });
    const dashAfterS2Reinstate = (await get('/api/dashboard')).json;
    check('reinstating S2 into INTERVIEW increments dashboard interviewsThisWeek by 1',
      dashAfterS2Reinstate.headline.interviewsThisWeek === b0Dash.headline.interviewsThisWeek + 1);
    const notStalledAfterReinstate = !(await get('/api/alerts')).json.data.some((x) => x.applicationId === S2.id);
    // Simulate the passage of 12 days after reinstatement on applications.stageEnteredAt.
    await prisma.application.update({
      where: { id: S2.id },
      data: { stageEnteredAt: new Date(Date.now() - 12 * DAY_MS) },
    });
    const s2Reappeared = (await get('/api/alerts')).json.data.some((x) => x.applicationId === S2.id);
    check('rejecting and reinstating S2 clears old dismissal; re-stalling S2 at 12 days makes alert return',
      notStalledAfterReinstate && s2Reappeared && (await get('/api/alerts/count')).json.count === baselineCount + 1);

    await call('POST', `/api/openings/${openingId}/archive`, { token: R });
    const hiddenWhenArchived = !(await get('/api/alerts')).json.data.some((x) => x.applicationId === S2.id)
      && (await get('/api/alerts/count')).json.count === baselineCount;
    const dismissArchived = await call('POST', `/api/alerts/${S2.id}/dismiss`, { token: R });
    await call('POST', `/api/openings/${openingId}/restore`, { token: R });
    const backAfterRestore = (await get('/api/alerts')).json.data.some((x) => x.applicationId === S2.id);
    check('archiving opening hides S2 and refuses dismiss with 409 NOT_STALLED; restoring brings S2 back',
      hiddenWhenArchived && dismissArchived.status === 409 && dismissArchived.json?.error?.code === 'NOT_STALLED' && backAfterRestore);

    const activeDash = (await get('/api/dashboard')).json;
    const smokeOpeningEntry = activeDash.byOpening.find((o) => o.id === openingId);
    const expectedAddedWeekly = bucketByWeek(
      [S1.createdAt, S2.createdAt, S3.createdAt, S4.createdAt],
      new Date(activeDash.generatedAt),
      WEEKLY_BUCKETS,
    );
    const weeklyDeltaOk = activeDash.weekly.every(
      (b, idx) => b.count - b0Dash.weekly[idx].count === expectedAddedWeekly[idx].count,
    );
    check('dashboard deltas with smoke opening active match B0 + expected changes across headline, byOpening, and weekly',
      activeDash.headline.openPositions === b0Dash.headline.openPositions + 1
        && activeDash.headline.activeApplications === b0Dash.headline.activeApplications + 4
        && smokeOpeningEntry?.counts.total === 4
        && activeDash.headline.interviewsThisWeek === b0Dash.headline.interviewsThisWeek
        && weeklyDeltaOk);

    for (let step = 0; step < 4; step += 1) {
      await call('POST', `/api/applications/${S3.id}/advance`, { token: R });
    }
    const hiredDash = (await get('/api/dashboard')).json;
    check('advancing S3 to HIRED increments hiresThisMonth and byStage.HIRED by 1',
      hiredDash.headline.hiresThisMonth === b0Dash.headline.hiresThisMonth + 1
        && hiredDash.byStage.HIRED === b0Dash.byStage.HIRED + 1);
  } finally {
    await call('POST', `/api/openings/${openingId}/archive`, { token: R });
  }

  const finalDash = (await get('/api/dashboard')).json;
  const finalGenAt = new Date(finalDash.generatedAt);
  const finalExpectedInterviews = await prisma.application.count({
    where: {
      stage: 'INTERVIEW',
      stageEnteredAt: { gte: startOfUtcWeek(finalGenAt) },
      jobOpening: { archivedAt: null },
    },
  });
  const finalAlertCount = (await get('/api/alerts/count')).json.count;
  check('archiving smoke opening restores dashboard and alert count back to B0 baseline',
    finalDash.headline.openPositions === b0Dash.headline.openPositions
      && finalDash.headline.activeApplications === b0Dash.headline.activeApplications
      && finalDash.headline.hiresThisMonth === b0Dash.headline.hiresThisMonth
      && finalDash.headline.interviewsThisWeek === finalExpectedInterviews
      && ALL_STAGES.every((s) => finalDash.byStage[s] === b0Dash.byStage[s])
      && !finalDash.byOpening.some((o) => o.id === openingId)
      && finalDash.weekly.every((b, idx) => b.count === b0Dash.weekly[idx].count)
      && finalAlertCount === baselineCount);

  console.log('\nNote: the "[smoke] Batch D" opening and its 4 applications remain (archived, hidden by default). That is expected.');
}

main()
  .catch((e) => { console.error(e); failures++; })
  .finally(async () => {
    console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
    await prisma.$disconnect();
    process.exit(failures ? 1 : 0);
  });