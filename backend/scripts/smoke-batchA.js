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

const ascending = (events) =>
  events.every((e, i) => i === 0 || Date.parse(events[i - 1].createdAt) <= Date.parse(e.createdAt));

async function login(email) {
  const res = await call('POST', '/api/auth/login', { body: { email, password: 'password123' } });
  if (!res.json?.token) throw new Error(`cannot log in as ${email}: ${JSON.stringify(res)}`);
  return { token: res.json.token, user: res.json.user };
}

async function rejectsAppendOnly(fn) {
  try {
    await fn();
    return false;
  } catch (err) {
    return /append-only/i.test(err.message || '');
  }
}

async function main() {
  const rec = await login('recruiter@demo.com');
  const int1 = await login('interviewer1@demo.com');
  const int2 = await login('interviewer2@demo.com');
  const int3 = await login('interviewer3@demo.com');
  const R = rec.token;
  const get = (path, token = R) => call('GET', path, { token });

  const activeList = await get('/api/interviewers');
  check('recruiter GET /api/interviewers returns active interviewers without inactive user',
    activeList.status === 200 && activeList.json.data.length === 3
      && !activeList.json.data.some((u) => u.email === 'inactive@demo.com'), activeList);
  const allList = await get('/api/interviewers?includeInactive=true');
  check('GET /api/interviewers?includeInactive=true includes deactivated interviewer',
    allList.status === 200 && allList.json.data.some((u) => u.email === 'inactive@demo.com'), allList);
  const allDbUsers = await prisma.user.findMany({
    where: { id: { in: allList.json.data.map((u) => u.id) } },
    select: { id: true, role: true },
  });
  check('every returned user in /api/interviewers has the INTERVIEWER role',
    allDbUsers.length === allList.json.data.length && allDbUsers.every((u) => u.role === 'INTERVIEWER'));
  check('interviewer cannot list assignable interviewers (403)',
    (await get('/api/interviewers', int1.token)).status === 403);
  const badFlag = await get('/api/interviewers?includeInactive=maybe');
  check('invalid includeInactive query is 400 VALIDATION_ERROR',
    badFlag.status === 400 && badFlag.json?.error?.code === 'VALIDATION_ERROR', badFlag);

  const rohan = await prisma.application.findFirst({ where: { candidateEmail: 'rohan.mehta@example.com' } });
  const rohanTlRec = await get(`/api/applications/${rohan.id}/timeline`);
  const rohanEvents = rohanTlRec.json?.events || [];
  check('recruiter gets Rohan timeline with CREATED first, ascending order, and summaries',
    rohanTlRec.status === 200 && rohanEvents.length > 0 && rohanEvents[0].type === 'CREATED'
      && ascending(rohanEvents) && rohanEvents.every((e) => typeof e.summary === 'string' && e.summary.length > 0 && e.actor?.name),
    rohanTlRec);
  const rohanTlInt1 = await get(`/api/applications/${rohan.id}/timeline`, int1.token);
  check('assigned interviewer1 can view Rohan timeline (200)',
    rohanTlInt1.status === 200 && rohanTlInt1.json.events.length === rohanEvents.length, rohanTlInt1);
  check('unassigned interviewer3 gets 404 on Rohan timeline',
    (await get(`/api/applications/${rohan.id}/timeline`, int3.token)).status === 404);

  const ananya = await prisma.application.findFirst({ where: { candidateEmail: 'ananya.iyer@example.com' } });
  const ananyaTl = await get(`/api/applications/${ananya.id}/timeline`);
  check('Ananya timeline contains feedback with non-empty body authored by interviewer1',
    ananyaTl.status === 200 && ananyaTl.json.events.some(
      (e) => e.type === 'FEEDBACK' && e.actor?.id === int1.user.id && typeof e.body === 'string' && e.body.trim().length > 0,
    ), ananyaTl);

  const mohit = await prisma.application.findFirst({ where: { candidateEmail: 'mohit.jain@example.com' } });
  const mohitTl = await get(`/api/applications/${mohit.id}/timeline`);
  check('Mohit timeline (archived opening) preserves feedback by Former Interviewer',
    mohitTl.status === 200 && mohitTl.json.events.some(
      (e) => e.type === 'FEEDBACK' && e.actor?.name === 'Former Interviewer' && e.body?.length > 0,
    ), mohitTl);

  const int1Apps = await get('/api/applications?pageSize=100', int1.token);
  check('interviewer1 default list includes archived opening applications (Mohit Jain)',
    int1Apps.status === 200 && int1Apps.json.data.some((a) => a.id === mohit.id));
  const int1NoArch = await get('/api/applications?pageSize=100&archived=exclude', int1.token);
  check('interviewer1 list with archived=exclude hides Mohit Jain',
    int1NoArch.status === 200 && !int1NoArch.json.data.some((a) => a.id === mohit.id));
  check('interviewer1 list spans at least two different job openings',
    new Set(int1Apps.json.data.map((a) => a.jobOpening.id)).size >= 2);

  const firstEventId = rohanEvents[0].id;
  check('PATCH /timeline is refused (404 or 405)',
    [404, 405].includes((await call('PATCH', `/api/applications/${rohan.id}/timeline`, { token: R, body: {} })).status));
  check('DELETE /timeline is refused (404 or 405)',
    [404, 405].includes((await call('DELETE', `/api/applications/${rohan.id}/timeline`, { token: R })).status));
  check('PUT /timeline/:eventId is refused (404 or 405)',
    [404, 405].includes((await call('PUT', `/api/applications/${rohan.id}/timeline/${firstEventId}`, { token: R, body: {} })).status));
  check('DELETE /feedback/:eventId is refused (404 or 405)',
    [404, 405].includes((await call('DELETE', `/api/applications/${rohan.id}/feedback/${firstEventId}`, { token: R })).status));
  check('recruiter cannot post feedback (403)',
    (await call('POST', `/api/applications/${rohan.id}/feedback`, { token: R, body: { text: 'test' } })).status === 403);
  check('unauthenticated timeline and interviewer requests return 401',
    (await call('GET', `/api/applications/${rohan.id}/timeline`)).status === 401
      && (await call('GET', '/api/interviewers')).status === 401);

  check('DB trigger blocks applicationEvent.update (append-only)',
    await rejectsAppendOnly(() => prisma.applicationEvent.update({ where: { id: firstEventId }, data: { body: 'tamper' } })));
  check('DB trigger blocks applicationEvent.delete (append-only)',
    await rejectsAppendOnly(() => prisma.applicationEvent.delete({ where: { id: firstEventId } })));
  check('DB trigger blocks applicationEvent.deleteMany (append-only)',
    await rejectsAppendOnly(() => prisma.applicationEvent.deleteMany({ where: { id: firstEventId } })));

  const inactiveUser = await prisma.user.findUnique({ where: { email: 'inactive@demo.com' } });
  check('assign with no userId is 400',
    (await call('POST', `/api/applications/${rohan.id}/interviewers`, { token: R, body: {} })).status === 400);
  check('assign with unknown field is 400',
    (await call('POST', `/api/applications/${rohan.id}/interviewers`, { token: R, body: { userId: int3.user.id, extra: 1 } })).status === 400);
  const assignRec = await call('POST', `/api/applications/${rohan.id}/interviewers`, { token: R, body: { userId: rec.user.id } });
  check('assigning recruiter user id is 422 NOT_AN_INTERVIEWER',
    assignRec.status === 422 && assignRec.json?.error?.code === 'NOT_AN_INTERVIEWER', assignRec);
  const assignInactive = await call('POST', `/api/applications/${rohan.id}/interviewers`, { token: R, body: { userId: inactiveUser.id } });
  check('assigning inactive interviewer is 422 INTERVIEWER_INACTIVE',
    assignInactive.status === 422 && assignInactive.json?.error?.code === 'INTERVIEWER_INACTIVE', assignInactive);
  check('assigning unknown user id is 404',
    (await call('POST', `/api/applications/${rohan.id}/interviewers`, { token: R, body: { userId: 'nonexistent-user' } })).status === 404);
  const assignDup = await call('POST', `/api/applications/${rohan.id}/interviewers`, { token: R, body: { userId: int1.user.id } });
  check('assigning already-assigned interviewer1 to Rohan is 409 ALREADY_ASSIGNED',
    assignDup.status === 409 && assignDup.json?.error?.code === 'ALREADY_ASSIGNED', assignDup);
  const removeUnassigned = await call('DELETE', `/api/applications/${rohan.id}/interviewers/${int3.user.id}`, { token: R });
  check('removing unassigned interviewer3 from Rohan is 404 NOT_ASSIGNED',
    removeUnassigned.status === 404 && removeUnassigned.json?.error?.code === 'NOT_ASSIGNED', removeUnassigned);
  check('unassigned interviewer3 posting feedback on Rohan is 404',
    (await call('POST', `/api/applications/${rohan.id}/feedback`, { token: int3.token, body: { text: 'hello' } })).status === 404);
  check('empty feedback text is 400',
    (await call('POST', `/api/applications/${rohan.id}/feedback`, { token: int1.token, body: { text: '   ' } })).status === 400);
  check('unknown feedback field is 400',
    (await call('POST', `/api/applications/${rohan.id}/feedback`, { token: int1.token, body: { text: 'hi', extra: 1 } })).status === 400);
  check('interviewer cannot advance a stage (403)',
    (await call('POST', `/api/applications/${rohan.id}/advance`, { token: int1.token })).status === 403);

  if (!mutate) {
    console.log('\nSKIP panel, feedback, and lifecycle write checks (add --mutate to run them once)');
    return;
  }

  const stamp = new Date().toISOString();
  const createdOpening = await call('POST', '/api/openings', {
    token: R, body: { title: `[smoke] Batch B ${stamp}`, department: 'QA', description: 'Created by scripts/smoke-batchB.js' },
  });
  const openingId = createdOpening.json?.opening?.id;
  const createdApp = openingId
    ? await call('POST', '/api/applications', {
        token: R,
        body: {
          jobOpeningId: openingId,
          candidateName: 'Batch B Smoke Candidate',
          candidateEmail: `smoke.batchb.${Date.now()}@example.com`,
          source: 'Smoke',
        },
      })
    : null;
  const appId = createdApp?.json?.application?.id;
  check('setup: create opening and application for Batch B mutate checks', Boolean(openingId && appId));
  if (!openingId || !appId) throw new Error('cannot continue without smoke opening and application');

  const beforeAssign = Date.parse(createdApp.json.application.updatedAt);
  const assign2 = await call('POST', `/api/applications/${appId}/interviewers`, { token: R, body: { userId: int2.user.id } });
  check('recruiter assigns interviewer2 (201, panel contains Neha Gupta)',
    assign2.status === 201 && assign2.json.panel.some((p) => p.userId === int2.user.id), assign2);
  const assignEv = await prisma.applicationEvent.findFirst({
    where: { applicationId: appId, type: 'INTERVIEWER_ASSIGNED', subjectUserId: int2.user.id },
  });
  const appAfterAssign = await prisma.application.findUnique({ where: { id: appId } });
  check('DB records INTERVIEWER_ASSIGNED event and bumps application updatedAt',
    Boolean(assignEv) && assignEv.actorId === rec.user.id && appAfterAssign.updatedAt.getTime() >= beforeAssign);

  const assign1 = await call('POST', `/api/applications/${appId}/interviewers`, { token: R, body: { userId: int1.user.id } });
  check('recruiter assigns second interviewer (panel size 2)',
    assign1.status === 201 && assign1.json.panel.length === 2, assign1);

  const int2List = await get('/api/applications?pageSize=100', int2.token);
  const int2Detail = await get(`/api/applications/${appId}`, int2.token);
  const int2Tl = await get(`/api/applications/${appId}/timeline`, int2.token);
  check('interviewer2 sees newly assigned application in list, detail, and timeline',
    int2List.json.data.some((a) => a.id === appId) && int2Detail.status === 200 && int2Tl.status === 200);

  const fbRes = await call('POST', `/api/applications/${appId}/feedback`, {
    token: int2.token, body: { text: 'Strong systems fundamentals.' },
  });
  const fbId = fbRes.json?.event?.id;
  check('interviewer2 posts feedback (201, FEEDBACK event with summary "Neha Gupta left feedback")',
    fbRes.status === 201 && fbRes.json.event.type === 'FEEDBACK'
      && fbRes.json.event.actor.id === int2.user.id && fbRes.json.event.summary === 'Neha Gupta left feedback', fbRes);

  const recTlAfterFb = await get(`/api/applications/${appId}/timeline`);
  const int1TlAfterFb = await get(`/api/applications/${appId}/timeline`, int1.token);
  check('feedback is visible in timeline to both recruiter and co-panelist interviewer1',
    recTlAfterFb.json.events.some((e) => e.id === fbId && e.body === 'Strong systems fundamentals.')
      && int1TlAfterFb.json.events.some((e) => e.id === fbId));

  const recFbAttempt = await call('POST', `/api/applications/${appId}/feedback`, { token: R, body: { text: 'nope' } });
  const int3FbAttempt = await call('POST', `/api/applications/${appId}/feedback`, { token: int3.token, body: { text: 'nope' } });
  check('recruiter (403) and unassigned interviewer3 (404) cannot post feedback',
    recFbAttempt.status === 403 && int3FbAttempt.status === 404);

  await call('POST', `/api/applications/${appId}/advance`, { token: R });
  const tlAfterAdv = await get(`/api/applications/${appId}/timeline`);
  check('advancing records STAGE_CHANGED from Applied to Screening by recruiter',
    tlAfterAdv.json.events.some(
      (e) => e.type === 'STAGE_CHANGED' && e.fromStage === 'APPLIED' && e.toStage === 'SCREENING'
        && e.actor.id === rec.user.id && e.summary === 'Priya Sharma moved the application from Applied to Screening',
    ));

  await call('POST', `/api/applications/${appId}/reject`, { token: R, body: { reason: 'smoke check' } });
  await call('POST', `/api/applications/${appId}/reinstate`, { token: R });
  const tlAfterReinstate = await get(`/api/applications/${appId}/timeline`);
  const typesAfterReinstate = tlAfterReinstate.json.events.map((e) => e.type);
  check('full lifecycle event order matches exact sequence and timestamps never decrease',
    JSON.stringify(typesAfterReinstate)
      === JSON.stringify(['CREATED', 'INTERVIEWER_ASSIGNED', 'INTERVIEWER_ASSIGNED', 'FEEDBACK', 'STAGE_CHANGED', 'REJECTED', 'REINSTATED'])
      && ascending(tlAfterReinstate.json.events),
    typesAfterReinstate);

  const rem2 = await call('DELETE', `/api/applications/${appId}/interviewers/${int2.user.id}`, { token: R });
  const remEv = await prisma.applicationEvent.findFirst({
    where: { applicationId: appId, type: 'INTERVIEWER_REMOVED', subjectUserId: int2.user.id },
  });
  check('removing interviewer2 returns 200, updates panel, and records INTERVIEWER_REMOVED',
    rem2.status === 200 && !rem2.json.panel.some((p) => p.userId === int2.user.id) && Boolean(remEv), rem2);

  check('removed interviewer2 gets 404 on detail, timeline, and feedback',
    (await get(`/api/applications/${appId}`, int2.token)).status === 404
      && (await get(`/api/applications/${appId}/timeline`, int2.token)).status === 404
      && (await call('POST', `/api/applications/${appId}/feedback`, { token: int2.token, body: { text: 'late' } })).status === 404);

  const recTlFinal = await get(`/api/applications/${appId}/timeline`);
  check('recruiter timeline STILL preserves removed interviewer2 feedback',
    recTlFinal.json.events.some((e) => e.id === fbId && e.body === 'Strong systems fundamentals.'));

  const rem2Again = await call('DELETE', `/api/applications/${appId}/interviewers/${int2.user.id}`, { token: R });
  check('removing interviewer2 a second time returns 404 NOT_ASSIGNED',
    rem2Again.status === 404 && rem2Again.json?.error?.code === 'NOT_ASSIGNED', rem2Again);

  await call('POST', `/api/openings/${openingId}/archive`, { token: R });
  console.log('\nNote: the "[smoke] Batch B" opening and its application remain (archived, hidden by default). That is expected.');
}

main()
  .catch((e) => { console.error(e); failures++; })
  .finally(async () => {
    console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
    await prisma.$disconnect();
    process.exit(failures ? 1 : 0);
  });