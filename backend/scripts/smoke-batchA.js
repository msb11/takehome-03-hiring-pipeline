require('dotenv').config({ quiet: true });
const prisma = require('../src/prisma');

const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4000}`;
const mutate = process.argv.includes('--mutate');
let failures = 0;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

function check(name, ok, extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + JSON.stringify(extra)}`);
  if (!ok) failures++;
}

const RANK = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];
const sortedBy = (rows, pick, dir) =>
  rows.every((row, i) => i === 0 || (dir === 'asc' ? pick(rows[i - 1]) <= pick(row) : pick(rows[i - 1]) >= pick(row)));
const time = (iso) => Date.parse(iso);

async function login(email) {
  const res = await call('POST', '/api/auth/login', { body: { email, password: 'password123' } });
  if (!res.json?.token) throw new Error(`cannot log in as ${email}: ${JSON.stringify(res)}`);
  return { token: res.json.token, user: res.json.user };
}

async function main() {
  const rec = await login('recruiter@demo.com');
  const int1 = await login('interviewer1@demo.com');
  const int3 = await login('interviewer3@demo.com');
  const R = rec.token;
  const get = (path, token = R) => call('GET', path, { token });

  const small = await get('/api/applications?pageSize=5');
  check('list returns a page plus total and totalPages',
    small.status === 200 && small.json.data.length === 5 && small.json.total >= 40
      && small.json.totalPages === Math.ceil(small.json.total / 5), small);

  const p1 = await get('/api/applications?pageSize=10&page=1');
  const p2 = await get('/api/applications?pageSize=10&page=2');
  const ids1 = new Set(p1.json.data.map((a) => a.id));
  check('consecutive pages never overlap', p2.json.data.length > 0 && p2.json.data.every((a) => !ids1.has(a.id)));
  check('total is identical on every page', p1.json.total === p2.json.total);

  const byName = await get('/api/applications?q=ROHAN');
  check('search by name is case-insensitive',
    byName.json.data.some((a) => a.candidateEmail === 'rohan.mehta@example.com'), byName.json);
  const byEmail = await get(`/api/applications?q=${encodeURIComponent('rohan.mehta@')}`);
  check('search by email fragment',
    byEmail.json.total >= 1 && byEmail.json.data.every((a) => a.candidateEmail.includes('rohan.mehta@')), byEmail.json);
  const nothing = await get('/api/applications?q=zzzzqqqq');
  check('search with no match returns total 0', nothing.status === 200 && nothing.json.total === 0 && nothing.json.data.length === 0);

  const backend = await prisma.jobOpening.findFirst({ where: { title: 'Backend Engineer' } });
  const rejected = await get('/api/applications?stage=REJECTED&pageSize=100');
  check('stage filter', rejected.json.total > 0 && rejected.json.data.every((a) => a.stage === 'REJECTED'));
  const twoStages = await get('/api/applications?stage=APPLIED,SCREENING&pageSize=100');
  check('stage filter accepts several stages',
    twoStages.json.total > 0 && twoStages.json.data.every((a) => ['APPLIED', 'SCREENING'].includes(a.stage)));
  const linkedin = await get('/api/applications?source=linkedin&pageSize=100');
  check('source filter (case-insensitive)',
    linkedin.json.total > 0 && linkedin.json.data.every((a) => a.source.toLowerCase() === 'linkedin'));
  const expectedBackend = await prisma.application.count({
    where: { jobOpeningId: backend.id, jobOpening: { archivedAt: null } },
  });
  const inBackend = await get(`/api/applications?jobOpeningId=${backend.id}&pageSize=100`);
  check('job opening filter matches the database count',
    inBackend.json.total === expectedBackend && inBackend.json.data.every((a) => a.jobOpening.id === backend.id),
    { total: inBackend.json.total, expectedBackend });
  const combined = await get(`/api/applications?jobOpeningId=${backend.id}&stage=INTERVIEW&q=a&pageSize=100`);
  check('filters combine (opening + stage + search)',
    combined.status === 200 && combined.json.data.every((a) => a.jobOpening.id === backend.id && a.stage === 'INTERVIEW'));

  const asc = await get('/api/applications?sort=applied&order=asc&pageSize=100');
  check('sort by applied date ascending', sortedBy(asc.json.data, (a) => time(a.createdAt), 'asc'));
  const desc = await get('/api/applications?pageSize=100');
  check('default sort is newest applied first', sortedBy(desc.json.data, (a) => time(a.createdAt), 'desc'));
  const byStage = await get('/api/applications?sort=stage&order=asc&pageSize=100&archived=include');
  check('sort by stage follows pipeline order', sortedBy(byStage.json.data, (a) => RANK.indexOf(a.stage), 'asc'));
  const byUpdated = await get('/api/applications?sort=updated&order=desc&pageSize=100');
  check('sort by last update', sortedBy(byUpdated.json.data, (a) => time(a.updatedAt), 'desc'));

  for (const qs of ['stage=NOPE', 'sort=name', 'order=up', 'pageSize=1000', 'page=0', 'archived=maybe']) {
    const r = await get(`/api/applications?${qs}`);
    check(`bad query "${qs}" is a 400`, r.status === 400 && r.json?.error?.code === 'VALIDATION_ERROR', r);
  }

  const defTotal = (await get('/api/applications?pageSize=1')).json.total;
  const onlyTotal = (await get('/api/applications?archived=only&pageSize=1')).json.total;
  const incTotal = (await get('/api/applications?archived=include&pageSize=1')).json.total;
  check('archived openings are hidden by default; default + archived-only = include',
    onlyTotal > 0 && defTotal + onlyTotal === incTotal, { defTotal, onlyTotal, incTotal });

  const expected = await prisma.application.findMany({
    where: { interviewers: { some: { userId: int1.user.id } }, jobOpening: { archivedAt: null } },
    select: { id: true },
  });
  const expectedIds = new Set(expected.map((e) => e.id));
  const mine = await get('/api/applications?pageSize=100', int1.token);
  check('interviewer list = exactly the applications they are assigned to',
    expected.length > 0 && mine.json.total === expected.length && mine.json.data.every((a) => expectedIds.has(a.id)),
    { total: mine.json.total, expected: expected.length });
  const assignedInBackend = await prisma.application.findMany({
    where: { jobOpeningId: backend.id, interviewers: { some: { userId: int1.user.id } } },
    select: { id: true },
  });
  const assignedSet = new Set(assignedInBackend.map((e) => e.id));
  const widened = await get(`/api/applications?jobOpeningId=${backend.id}&archived=include&pageSize=100`, int1.token);
  const totalInBackend = await prisma.application.count({ where: { jobOpeningId: backend.id } });
  check('an interviewer cannot widen their scope with filters',
    widened.json.total === assignedInBackend.length && widened.json.total <= totalInBackend
      && widened.json.data.every((a) => assignedSet.has(a.id)),
    { got: widened.json.total, assigned: assignedInBackend.length, totalInBackend });

  const rohan = await prisma.application.findFirst({ where: { candidateEmail: 'rohan.mehta@example.com' } });
  const detailRec = await get(`/api/applications/${rohan.id}`);
  check('recruiter detail has opening, panel and other applications',
    detailRec.status === 200 && detailRec.json.application.jobOpening?.title && detailRec.json.application.panel.length >= 1
      && Array.isArray(detailRec.json.application.otherApplications), detailRec);
  const detailInt1 = await get(`/api/applications/${rohan.id}`, int1.token);
  check('assigned interviewer can open it, without other-opening data',
    detailInt1.status === 200 && detailInt1.json.application.otherApplications === undefined, detailInt1);
  const detailInt3 = await get(`/api/applications/${rohan.id}`, int3.token);
  check('unassigned interviewer gets 404 (existence is not revealed)', detailInt3.status === 404, detailInt3);

  check('interviewer cannot list openings (403)', (await get('/api/openings', int1.token)).status === 403);
  check('interviewer cannot create an application (403)',
    (await call('POST', '/api/applications', { token: int1.token, body: {} })).status === 403);
  check('interviewer cannot edit an application (403)',
    (await call('PATCH', `/api/applications/${rohan.id}`, { token: int1.token, body: { notes: 'x' } })).status === 403);

  if (!mutate) {
    console.log('\nSKIP create / edit / archive flows (add --mutate to run them once)');
    return;
  }

  const stamp = new Date().toISOString();
  const title = `[smoke] Batch A ${stamp}`;
  const created = await call('POST', '/api/openings', {
    token: R, body: { title, department: 'QA', description: 'Created by scripts/smoke-batchA.js' },
  });
  check('recruiter creates an opening (201, status OPEN)', created.status === 201 && created.json?.opening?.status === 'OPEN', created);
  const openingId = created.json?.opening?.id;
  if (!openingId) throw new Error('cannot continue without an opening');

  check('missing required fields are a 400',
    (await call('POST', '/api/openings', { token: R, body: { title: 'x' } })).status === 400);
  check('interviewer cannot create an opening (403)',
    (await call('POST', '/api/openings', { token: int1.token, body: { title, department: 'QA', description: 'x' } })).status === 403);

  const edited = await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { title: `${title} (edited)` } });
  check('recruiter edits an opening', edited.status === 200 && edited.json.opening.title.endsWith('(edited)'), edited);
  check('invalid status is a 400', (await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { status: 'WRONG' } })).status === 400);
  check('archive state cannot be set through PATCH',
    (await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { archivedAt: null } })).status === 400);
  check('new opening appears in the default list',
    (await get('/api/openings')).json.data.some((o) => o.id === openingId));

  const email = `Smoke.${Date.now()}@Example.COM`;
  const made = await call('POST', '/api/applications', {
    token: R, body: { jobOpeningId: openingId, candidateName: 'Smoke Tester', candidateEmail: email, source: 'Smoke', notes: 'first' },
  });
  check('recruiter creates an application (201, stage APPLIED, email lowercased)',
    made.status === 201 && made.json.application.stage === 'APPLIED'
      && made.json.application.candidateEmail === email.toLowerCase()
      && Array.isArray(made.json.otherApplications) && made.json.otherApplications.length === 0, made);
  const appId = made.json?.application?.id;
  if (!appId) throw new Error('cannot continue without an application');

  const events = await prisma.applicationEvent.findMany({ where: { applicationId: appId } });
  check('creating an application writes one CREATED timeline event by the recruiter',
    events.length === 1 && events[0].type === 'CREATED' && events[0].actorId === rec.user.id, events);

  const dup = await call('POST', '/api/applications', {
    token: R, body: { jobOpeningId: openingId, candidateName: 'Smoke Tester', candidateEmail: email.toUpperCase(), source: 'Smoke' },
  });
  check('a second ACTIVE application for the same email and opening is a 409 naming the first',
    dup.status === 409 && dup.json.error.code === 'ACTIVE_APPLICATION_EXISTS'
      && dup.json.error.details?.activeApplicationId === appId, dup);

  const patched = await call('PATCH', `/api/applications/${appId}`, { token: R, body: { candidateName: 'Smoke Tester Jr', notes: null } });
  check('recruiter edits an application (name changed, notes cleared)',
    patched.status === 200 && patched.json.application.candidateName === 'Smoke Tester Jr' && patched.json.application.notes === null, patched);
  check('stage cannot be edited through PATCH', (await call('PATCH', `/api/applications/${appId}`, { token: R, body: { stage: 'OFFER' } })).status === 400);
  check('opening cannot be changed through PATCH', (await call('PATCH', `/api/applications/${appId}`, { token: R, body: { jobOpeningId: backend.id } })).status === 400);
  check('invalid email on edit is a 400', (await call('PATCH', `/api/applications/${appId}`, { token: R, body: { candidateEmail: 'nope' } })).status === 400);
  check('empty edit is a 400', (await call('PATCH', `/api/applications/${appId}`, { token: R, body: {} })).status === 400);

  const inOpening = await get(`/api/openings/${openingId}/applications`);
  check('opening shows its applications',
    inOpening.status === 200 && inOpening.json.total === 1 && inOpening.json.data[0].id === appId, inOpening);

  const archived = await call('POST', `/api/openings/${openingId}/archive`, { token: R });
  check('archiving sets archivedAt', archived.status === 200 && archived.json.opening.archivedAt, archived);
  const archivedAgain = await call('POST', `/api/openings/${openingId}/archive`, { token: R });
  check('archiving twice is a 409', archivedAgain.status === 409 && archivedAgain.json.error.code === 'ALREADY_ARCHIVED', archivedAgain);
  check('archived opening is hidden from the default list', !(await get('/api/openings')).json.data.some((o) => o.id === openingId));
  check('archived opening is found with archived=only', (await get('/api/openings?archived=only')).json.data.some((o) => o.id === openingId));
  const afterArchive = await get(`/api/openings/${openingId}`);
  check('archiving does not destroy its applications', afterArchive.json.opening.counts.total === 1, afterArchive.json);
  check('its applications drop out of the default application list',
    (await get(`/api/applications?q=${encodeURIComponent(email.toLowerCase())}`)).json.total === 0);
  check('...and come back with archived=include',
    (await get(`/api/applications?q=${encodeURIComponent(email.toLowerCase())}&archived=include`)).json.total === 1);
  const toArchived = await call('POST', '/api/applications', {
    token: R, body: { jobOpeningId: openingId, candidateName: 'Late Applicant', candidateEmail: `late.${Date.now()}@example.com`, source: 'Smoke' },
  });
  check('an archived opening refuses new applications (409)',
    toArchived.status === 409 && toArchived.json.error.code === 'OPENING_NOT_ACCEPTING', toArchived);
  const restored = await call('POST', `/api/openings/${openingId}/restore`, { token: R });
  check('restoring clears archivedAt', restored.status === 200 && restored.json.opening.archivedAt === null, restored);
  const restoredAgain = await call('POST', `/api/openings/${openingId}/restore`, { token: R });
  check('restoring twice is a 409', restoredAgain.status === 409 && restoredAgain.json.error.code === 'NOT_ARCHIVED', restoredAgain);
  check('restored opening is back in the default list', (await get('/api/openings')).json.data.some((o) => o.id === openingId));

  await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { status: 'CLOSED' } });
  const toClosed = await call('POST', '/api/applications', {
    token: R, body: { jobOpeningId: openingId, candidateName: 'Too Late', candidateEmail: `closed.${Date.now()}@example.com`, source: 'Smoke' },
  });
  check('a closed opening refuses new applications (409)',
    toClosed.status === 409 && toClosed.json.error.code === 'OPENING_NOT_ACCEPTING', toClosed);
  await call('PATCH', `/api/openings/${openingId}`, { token: R, body: { status: 'OPEN' } });

  const rej = await call('POST', `/api/applications/${appId}/reject`, { token: R, body: { reason: 'smoke' } });
  check('reject the first application', rej.status === 200 && rej.json.application.stage === 'REJECTED', rej);
  const again = await call('POST', '/api/applications', {
    token: R, body: { jobOpeningId: openingId, candidateName: 'Smoke Tester', candidateEmail: email, source: 'Referral' },
  });
  check('after a rejection the same person CAN apply to the same opening again (201)', again.status === 201, again);
  check('the new application links back to the rejected one (history is findable)',
    again.json?.otherApplications?.some((o) => o.id === appId && o.stage === 'REJECTED'), again.json);
  const reinstate = await call('POST', `/api/applications/${appId}/reinstate`, { token: R });
  check('reinstating the old one is refused while the new one is active (409)',
    reinstate.status === 409 && reinstate.json.error.code === 'ACTIVE_APPLICATION_EXISTS', reinstate);

  await call('POST', `/api/openings/${openingId}/archive`, { token: R });
  console.log('\nNote: the "[smoke]" opening and its 2 applications remain (archived, hidden by default). That is expected.');
}

main()
  .catch((e) => { console.error(e); failures++; })
  .finally(async () => {
    console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
    await prisma.$disconnect();
    process.exit(failures ? 1 : 0);
  });