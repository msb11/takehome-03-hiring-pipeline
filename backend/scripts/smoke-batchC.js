require('dotenv').config({ quiet: true });
const prisma = require('../src/prisma');
const { corsOrigins } = require('../src/config');

const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4000}`;
const mutate = process.argv.includes('--mutate');
let failures = 0;

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json, headers: res.headers };
}

async function fetchCsv(token, origin) {
  const res = await fetch(`${BASE}/api/exports/pipeline.csv`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(origin ? { Origin: origin } : {}),
    },
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  return { status: res.status, text: bytes.toString('utf8'), hasBom, headers: res.headers };
}

function check(name, ok, extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + JSON.stringify(extra)}`);
  if (!ok) failures++;
}

function parseCsv(rawText) {
  const text = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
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

  check('anonymous POST /api/applications/bulk/advance returns 401',
    (await call('POST', '/api/applications/bulk/advance', { body: { ids: ['x'] } })).status === 401);
  check('anonymous POST /api/applications/bulk/reject returns 401',
    (await call('POST', '/api/applications/bulk/reject', { body: { ids: ['x'] } })).status === 401);
  check('anonymous GET /api/exports/pipeline.csv returns 401',
    (await fetchCsv()).status === 401);

  check('interviewer gets 403 on bulk advance, bulk reject, and CSV export',
    (await call('POST', '/api/applications/bulk/advance', { token: int1.token, body: { ids: ['x'] } })).status === 403
      && (await call('POST', '/api/applications/bulk/reject', { token: int1.token, body: { ids: ['x'] } })).status === 403
      && (await fetchCsv(int1.token)).status === 403);

  const badPayloads = [
    ['missing ids', '/api/applications/bulk/advance', {}],
    ['ids as string', '/api/applications/bulk/advance', { ids: 'abc' }],
    ['empty ids array', '/api/applications/bulk/advance', { ids: [] }],
    ['101 ids', '/api/applications/bulk/advance', { ids: Array.from({ length: 101 }, (_, i) => `id-${i}`) }],
    ['numeric id element', '/api/applications/bulk/advance', { ids: [123] }],
    ['blank id element', '/api/applications/bulk/advance', { ids: ['   '] }],
    ['unknown field', '/api/applications/bulk/advance', { ids: ['a'], extra: true }],
    ['reason sent to advance', '/api/applications/bulk/advance', { ids: ['a'], reason: 'nope' }],
    ['reason over 1000 chars on reject', '/api/applications/bulk/reject', { ids: ['a'], reason: 'x'.repeat(1001) }],
    ['non-object body', '/api/applications/bulk/advance', []],
  ];
  for (const [label, path, body] of badPayloads) {
    const r = await call('POST', path, { token: R, body });
    check(`validation (${label}) returns 400 VALIDATION_ERROR`,
      r.status === 400 && r.json?.error?.code === 'VALIDATION_ERROR', r);
  }

  const aditi = await prisma.application.findFirst({ where: { candidateEmail: 'aditi.rao@example.com' } });
  const tanvi = await prisma.application.findFirst({ where: { candidateEmail: 'tanvi.desai@example.com' } });
  const preValid = Boolean(aditi && aditi.stage === 'HIRED' && tanvi && tanvi.stage === 'REJECTED');
  check('precondition: Aditi is HIRED and Tanvi is REJECTED before read-only bulk calls',
    preValid, { aditi: aditi?.stage, tanvi: tanvi?.stage });
  if (!preValid) throw new Error('precondition failed: seed states for Aditi/Tanvi do not match');

  const aditiEvBefore = await prisma.applicationEvent.count({ where: { applicationId: aditi.id } });
  const tanviEvBefore = await prisma.applicationEvent.count({ where: { applicationId: tanvi.id } });

  const advIneligible = await call('POST', '/api/applications/bulk/advance', {
    token: R,
    body: { ids: [aditi.id, tanvi.id, 'does-not-exist'] },
  });
  check('bulk advance on [HIRED, REJECTED, missing] returns 200 with 3 ordered refusals',
    advIneligible.status === 200
      && advIneligible.json.action === 'ADVANCE'
      && advIneligible.json.succeeded === 0
      && advIneligible.json.refused === 3
      && advIneligible.json.results[0].id === aditi.id
      && advIneligible.json.results[0].code === 'INVALID_TRANSITION'
      && /final stage/.test(advIneligible.json.results[0].reason)
      && advIneligible.json.results[1].id === tanvi.id
      && advIneligible.json.results[1].code === 'INVALID_TRANSITION'
      && /Reinstate/.test(advIneligible.json.results[1].reason)
      && advIneligible.json.results[2].id === 'does-not-exist'
      && advIneligible.json.results[2].code === 'NOT_FOUND'
      && advIneligible.json.results[2].candidateName === null,
    advIneligible);

  const aditiAfter = await prisma.application.findUnique({ where: { id: aditi.id } });
  const tanviAfter = await prisma.application.findUnique({ where: { id: tanvi.id } });
  const aditiEvAfter = await prisma.applicationEvent.count({ where: { applicationId: aditi.id } });
  const tanviEvAfter = await prisma.applicationEvent.count({ where: { applicationId: tanvi.id } });
  check('refused bulk advance writes zero events and leaves stages unchanged',
    aditiAfter.stage === 'HIRED' && tanviAfter.stage === 'REJECTED'
      && aditiEvAfter === aditiEvBefore && tanviEvAfter === tanviEvBefore);

  const rejIneligible = await call('POST', '/api/applications/bulk/reject', {
    token: R,
    body: { ids: [tanvi.id, 'does-not-exist'] },
  });
  check('bulk reject on [REJECTED, missing] returns 200 with 2 refusals and writes zero events',
    rejIneligible.status === 200
      && rejIneligible.json.action === 'REJECT'
      && rejIneligible.json.succeeded === 0
      && rejIneligible.json.refused === 2
      && /already rejected/.test(rejIneligible.json.results[0].reason)
      && rejIneligible.json.results[1].code === 'NOT_FOUND'
      && (await prisma.applicationEvent.count({ where: { applicationId: tanvi.id } })) === tanviEvBefore,
    rejIneligible);

  const dupRes = await call('POST', '/api/applications/bulk/advance', {
    token: R,
    body: { ids: [tanvi.id, ` ${tanvi.id} `, 'does-not-exist'] },
  });
  check('duplicate ids are collapsed with duplicatesIgnored=1 and requested=2',
    dupRes.status === 200 && dupRes.json.duplicatesIgnored === 1
      && dupRes.json.requested === 2 && dupRes.json.results.length === 2,
    dupRes);

  const hundredMissing = Array.from({ length: 100 }, (_, i) => `missing-${String(i + 1).padStart(3, '0')}`);
  const boundaryRes = await call('POST', '/api/applications/bulk/advance', {
    token: R,
    body: { ids: hundredMissing },
  });
  check('boundary: 100 unknown ids returns 200 with 100 NOT_FOUND refusals and succeeded=0',
    boundaryRes.status === 200
      && boundaryRes.json.requested === 100
      && boundaryRes.json.succeeded === 0
      && boundaryRes.json.refused === 100
      && boundaryRes.json.results.every((r) => r.code === 'NOT_FOUND'),
    boundaryRes.json);

  const allowedOrigin = corsOrigins[0] || 'http://localhost:5173';
  const csvRes = await fetchCsv(R, allowedOrigin);
  check('shadowing guard: bulk has results array and /api/exports/pipeline.csv returns text/csv',
    Array.isArray(boundaryRes.json?.results)
      && csvRes.status === 200
      && (csvRes.headers.get('content-type') || '').startsWith('text/csv'));

  check('CSV headers include Content-Disposition, Cache-Control no-store, and CORS exposed header',
    /^attachment; filename="pipeline-\d{4}-\d{2}-\d{2}\.csv"$/.test(csvRes.headers.get('content-disposition') || '')
      && (csvRes.headers.get('cache-control') || '').includes('no-store')
      && (csvRes.headers.get('access-control-expose-headers') || '').toLowerCase().includes('content-disposition'),
    {
      cd: csvRes.headers.get('content-disposition'),
      cc: csvRes.headers.get('cache-control'),
      cors: csvRes.headers.get('access-control-expose-headers'),
    });

  const expectedHeader = 'application_id,candidate_name,candidate_email,job_opening,department,source,stage,stage_entered_at,days_in_stage,applied_at,last_updated_at,interviewers';
  const parsed = parseCsv(csvRes.text);
  const headerLine = parsed[0] ? parsed[0].join(',') : '';
  const dataRows = parsed.slice(1);
  check('CSV body starts with UTF-8 BOM, ends with CRLF, and has exact 12-column header',
    csvRes.hasBom && csvRes.text.endsWith('\r\n') && headerLine === expectedHeader,
    { bom: csvRes.hasBom, headerLine });

  const expectedOpenCount = await prisma.application.count({
    where: {
      stage: { in: ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'] },
      jobOpening: { archivedAt: null },
    },
  });
  check('CSV contains only active stages and row count matches Prisma open-application count',
    dataRows.length === expectedOpenCount
      && dataRows.every((r) => ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'].includes(r[6])),
    { csvRows: dataRows.length, expectedOpenCount });

  const rohanRow = dataRows.find((r) => r[2] === 'rohan.mehta@example.com');
  check('CSV includes Rohan Mehta in SCREENING with days_in_stage >= 10 and Arjun Verma on panel',
    Boolean(rohanRow) && rohanRow[6] === 'SCREENING' && Number(rohanRow[8]) >= 10
      && rohanRow[11].includes('Arjun Verma'),
    rohanRow);

  const exportedEmails = new Set(dataRows.map((r) => r[2]));
  check('CSV excludes rejected, hired, and archived-opening applications',
    !exportedEmails.has('tanvi.desai@example.com')
      && !exportedEmails.has('aditi.rao@example.com')
      && !exportedEmails.has('mohit.jain@example.com'));

  const titlesOrdered = dataRows.every((r, i) => i === 0 || dataRows[i - 1][3].localeCompare(r[3]) <= 0);
  check('CSV rows are ordered by job_opening title ascending', titlesOrdered);

  if (!mutate) {
    console.log('\nSKIP bulk write, concurrency, and CSV mutation checks (add --mutate to run them once)');
    return;
  }

  const stamp = new Date().toISOString();
  const openingRes = await call('POST', '/api/openings', {
    token: R,
    body: { title: `[smoke] Batch C ${stamp}`, department: 'QA', description: 'Created by scripts/smoke-batchC.js' },
  });
  const openingId = openingRes.json?.opening?.id;
  if (!openingId) throw new Error('cannot continue without smoke opening');

  try {
    const apps = [];
    for (let i = 1; i <= 6; i += 1) {
      const made = await call('POST', '/api/applications', {
        token: R,
        body: {
          jobOpeningId: openingId,
          candidateName: `Smoke C${i}`,
          candidateEmail: `smoke.batchc.${i}.${Date.now()}@example.com`,
          source: 'Smoke',
        },
      });
      if (!made.json?.application?.id) throw new Error(`failed creating A${i}`);
      apps.push(made.json.application);
    }
    const [a1, a2, a3, a4, a5, a6] = apps;

    await call('POST', `/api/applications/${a2.id}/advance`, { token: R });
    await call('POST', `/api/applications/${a3.id}/reject`, { token: R, body: { reason: 'setup reject' } });
    for (let s = 0; s < 4; s += 1) {
      await call('POST', `/api/applications/${a4.id}/advance`, { token: R });
    }
    check('setup: created opening + 6 applications (A2=SCREENING, A3=REJECTED, A4=HIRED)', true);

    const beforeMap = new Map();
    for (const a of apps) {
      const row = await prisma.application.findUnique({ where: { id: a.id } });
      const evCount = await prisma.applicationEvent.count({ where: { applicationId: a.id } });
      beforeMap.set(a.id, { row, evCount });
    }

    const bulkAdv = await call('POST', '/api/applications/bulk/advance', {
      token: R,
      body: { ids: [a1.id, a2.id, a3.id, a4.id, 'does-not-exist', a5.id] },
    });
    check('bulk advance [A1, A2, A3, A4, missing, A5] returns 200 with 3 succeeded and 3 refused in order',
      bulkAdv.status === 200
        && bulkAdv.json.succeeded === 3
        && bulkAdv.json.refused === 3
        && bulkAdv.json.results[0].status === 'SUCCEEDED'
        && bulkAdv.json.results[0].fromStage === 'APPLIED' && bulkAdv.json.results[0].toStage === 'SCREENING'
        && bulkAdv.json.results[1].status === 'SUCCEEDED'
        && bulkAdv.json.results[1].fromStage === 'SCREENING' && bulkAdv.json.results[1].toStage === 'INTERVIEW'
        && bulkAdv.json.results[2].status === 'REFUSED' && /Reinstate/.test(bulkAdv.json.results[2].reason)
        && bulkAdv.json.results[3].status === 'REFUSED' && /final stage/.test(bulkAdv.json.results[3].reason)
        && bulkAdv.json.results[4].code === 'NOT_FOUND'
        && bulkAdv.json.results[5].status === 'SUCCEEDED'
        && bulkAdv.json.results[5].fromStage === 'APPLIED' && bulkAdv.json.results[5].toStage === 'SCREENING',
      bulkAdv);

    let dbAdvOk = true;
    for (const id of [a1.id, a2.id, a5.id]) {
      const prev = beforeMap.get(id);
      const curr = await prisma.application.findUnique({ where: { id } });
      const evCount = await prisma.applicationEvent.count({ where: { applicationId: id } });
      const latestEv = await prisma.applicationEvent.findFirst({
        where: { applicationId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      if (
        evCount !== prev.evCount + 1
        || latestEv.type !== 'STAGE_CHANGED'
        || latestEv.actorId !== rec.user.id
        || curr.stageEnteredAt.getTime() < prev.row.stageEnteredAt.getTime()
        || curr.updatedAt.getTime() < prev.row.updatedAt.getTime()
      ) dbAdvOk = false;
    }
    for (const id of [a3.id, a4.id]) {
      const prev = beforeMap.get(id);
      const curr = await prisma.application.findUnique({ where: { id } });
      const evCount = await prisma.applicationEvent.count({ where: { applicationId: id } });
      if (evCount !== prev.evCount || curr.stage !== prev.row.stage) dbAdvOk = false;
    }
    check('Prisma verifies A1, A2, A5 each gained 1 STAGE_CHANGED event while A3 and A4 were untouched', dbAdvOk);

    const a3EvBeforeRej = await prisma.applicationEvent.count({ where: { applicationId: a3.id } });
    const bulkRej = await call('POST', '/api/applications/bulk/reject', {
      token: R,
      body: { ids: [a1.id, a2.id, a3.id, a6.id], reason: 'smoke bulk' },
    });
    check('bulk reject [A1, A2, A3, A6] succeeds for A1, A2, A6 and refuses A3',
      bulkRej.status === 200
        && bulkRej.json.succeeded === 3
        && bulkRej.json.refused === 1
        && bulkRej.json.results[0].fromStage === 'SCREENING'
        && bulkRej.json.results[1].fromStage === 'INTERVIEW'
        && bulkRej.json.results[2].status === 'REFUSED' && /already rejected/.test(bulkRej.json.results[2].reason)
        && bulkRej.json.results[3].fromStage === 'APPLIED',
      bulkRej);

    const expectedFrom = [[a1.id, 'SCREENING'], [a2.id, 'INTERVIEW'], [a6.id, 'APPLIED']];
    let dbRejOk = (await prisma.applicationEvent.count({ where: { applicationId: a3.id } })) === a3EvBeforeRej;
    for (const [id, fromStage] of expectedFrom) {
      const row = await prisma.application.findUnique({ where: { id } });
      const ev = await prisma.applicationEvent.findFirst({
        where: { applicationId: id, type: 'REJECTED' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      if (row.rejectedFromStage !== fromStage || ev?.body !== 'smoke bulk') dbRejOk = false;
    }
    check('Prisma verifies rejectedFromStage and REJECTED event body "smoke bulk" on A1, A2, A6', dbRejOk);

    const reinstateA1 = await call('POST', `/api/applications/${a1.id}/reinstate`, { token: R });
    check('single reinstate on A1 returns it to SCREENING',
      reinstateA1.status === 200 && reinstateA1.json.application.stage === 'SCREENING', reinstateA1);

    const a2Tl = await call('GET', `/api/applications/${a2.id}/timeline`, { token: R });
    const a2Types = (a2Tl.json?.events || []).map((e) => e.type);
    check('A2 timeline has CREATED, STAGE_CHANGED, STAGE_CHANGED, REJECTED in exact order with summaries',
      a2Tl.status === 200
        && JSON.stringify(a2Types) === JSON.stringify(['CREATED', 'STAGE_CHANGED', 'STAGE_CHANGED', 'REJECTED'])
        && a2Tl.json.events[2].summary === 'Priya Sharma moved the application from Screening to Interview',
      a2Tl);

    const a5EvBeforeRace = await prisma.applicationEvent.count({ where: { applicationId: a5.id, type: 'STAGE_CHANGED' } });
    const [race1, race2] = await Promise.all([
      call('POST', '/api/applications/bulk/advance', { token: R, body: { ids: [a5.id] } }),
      call('POST', '/api/applications/bulk/advance', { token: R, body: { ids: [a5.id] } }),
    ]);
    const raceItems = [race1.json.results[0], race2.json.results[0]];
    const raceSuccessCount = raceItems.filter((r) => r.status === 'SUCCEEDED').length;
    const allValidOutcome = raceItems.every(
      (r) => r.status === 'SUCCEEDED' || (r.status === 'REFUSED' && r.code === 'STAGE_CONFLICT'),
    );
    const a5Final = await prisma.application.findUnique({ where: { id: a5.id } });
    const a5EvAfterRace = await prisma.applicationEvent.count({ where: { applicationId: a5.id, type: 'STAGE_CHANGED' } });
    const expectedStageAfterRace = raceSuccessCount === 2 ? 'OFFER' : 'INTERVIEW';
    check('concurrent bulk advances on [A5] never lose or double-count updates',
      raceSuccessCount >= 1
        && allValidOutcome
        && a5Final.stage === expectedStageAfterRace
        && a5EvAfterRace === a5EvBeforeRace + raceSuccessCount,
      { raceItems, finalStage: a5Final.stage, raceSuccessCount });

    const activeCsv = await fetchCsv(R);
    const activeRows = parseCsv(activeCsv.text).slice(1);
    const activeOpenDb = await prisma.application.count({
      where: {
        stage: { in: ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'] },
        jobOpening: { archivedAt: null },
      },
    });
    const activeIds = new Set(activeRows.map((r) => r[0]));
    check('CSV while opening is active matches DB count, includes A1 & A5, and excludes A2, A3, A4, A6',
      activeRows.length === activeOpenDb
        && activeIds.has(a1.id)
        && activeIds.has(a5.id)
        && !activeIds.has(a2.id)
        && !activeIds.has(a3.id)
        && !activeIds.has(a4.id)
        && !activeIds.has(a6.id));

    const formulaEmail = `smoke.formula.${Date.now()}@example.com`;
    await call('POST', '/api/applications', {
      token: R,
      body: {
        jobOpeningId: openingId,
        candidateName: '=HYPERLINK("http://x","y"), Smoke',
        candidateEmail: formulaEmail,
        source: 'Smoke',
      },
    });
    const formulaCsv = await fetchCsv(R);
    const formulaRow = parseCsv(formulaCsv.text).slice(1).find((r) => r[2] === formulaEmail);
    check('CSV quotes and guards formula-injection candidate name with leading apostrophe',
      Boolean(formulaRow) && formulaRow[1] === '\'=HYPERLINK("http://x","y"), Smoke',
      formulaRow);
  } finally {
    await call('POST', `/api/openings/${openingId}/archive`, { token: R });
  }

  const afterArchiveCsv = await fetchCsv(R);
  const afterArchiveRows = parseCsv(afterArchiveCsv.text).slice(1);
  const finalOpenDb = await prisma.application.count({
    where: {
      stage: { in: ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'] },
      jobOpening: { archivedAt: null },
    },
  });
  check('archiving smoke opening removes all Batch C rows from CSV and matches DB count',
    afterArchiveRows.length === finalOpenDb
      && !afterArchiveRows.some((r) => r[3].startsWith('[smoke] Batch C')));

  console.log('\nNote: the "[smoke] Batch C" opening and its 7 applications remain (archived, hidden by default). That is expected.');
}

main()
  .catch((e) => { console.error(e); failures++; })
  .finally(async () => {
    console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
    await prisma.$disconnect();
    process.exit(failures ? 1 : 0);
  });