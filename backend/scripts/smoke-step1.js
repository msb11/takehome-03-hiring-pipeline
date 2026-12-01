require('dotenv').config({ quiet: true });
const jwt = require('jsonwebtoken');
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

const login = (email, password = 'password123') => call('POST', '/api/auth/login', { body: { email, password } });
const byEmail = (email, stage) =>
  prisma.application.findFirst({ where: { candidateEmail: email, ...(stage ? { stage } : {}) } });

async function main() {
  const healthRes = await fetch(BASE + '/api/health');
  check('health', healthRes.status === 200);
  check('security headers on, X-Powered-By hidden',
    healthRes.headers.get('x-content-type-options') === 'nosniff' && !healthRes.headers.get('x-powered-by'));

  const badJsonRes = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json',
  });
  const badJson = await badJsonRes.json().catch(() => null);
  check('malformed JSON is a clean 400', badJsonRes.status === 400 && badJson?.error?.code === 'INVALID_JSON', badJson);

  const rec = await login('recruiter@demo.com');
  const int = await login('interviewer1@demo.com');
  check('recruiter can log in', rec.status === 200 && rec.json?.token, rec);
  check('interviewer can log in', int.status === 200 && int.json?.token, int);
  check('inactive user cannot log in', (await login('inactive@demo.com')).status === 401);
  check('wrong password is 401', (await login('recruiter@demo.com', 'nope')).status === 401);

  check('no token is 401', (await call('GET', '/api/auth/me')).status === 401);
  const me = await call('GET', '/api/auth/me', { token: rec.json.token });
  check('/me returns the recruiter role', me.json?.user?.role === 'RECRUITER', me);

  const forgedWrongSecret = jwt.sign({ sub: me.json.user.id }, 'not-the-real-secret');
  check('token signed with the wrong secret is 401',
    (await call('GET', '/api/auth/me', { token: forgedWrongSecret })).status === 401);
  const forgedNone = jwt.sign({ sub: me.json.user.id }, '', { algorithm: 'none' });
  check('unsigned (alg "none") token is 401',
    (await call('GET', '/api/auth/me', { token: forgedNone })).status === 401);

  const rohan = await byEmail('rohan.mehta@example.com');
  const tanvi = await byEmail('tanvi.desai@example.com');

  const asInterviewer = await call('POST', `/api/applications/${rohan.id}/advance`, { token: int.json.token });
  check('interviewer cannot move a candidate (403)', asInterviewer.status === 403, asInterviewer);

  const skip = await call('POST', `/api/applications/${rohan.id}/move`, { token: rec.json.token, body: { toStage: 'OFFER' } });
  check('skipping Screening -> Offer is refused (422) with a reason',
    skip.status === 422 && /skip/i.test(skip.json?.error?.message || ''), skip);

  check('unknown application is 404',
    (await call('POST', '/api/applications/does-not-exist/advance', { token: rec.json.token })).status === 404);

  const adv = await call('POST', `/api/applications/${tanvi.id}/advance`, { token: rec.json.token });
  check('rejected application cannot advance (422)', adv.status === 422 && /Reinstate/.test(adv.json?.error?.message || ''), adv);

  const badReinstate = await call('POST', `/api/applications/${rohan.id}/reinstate`, { token: rec.json.token });
  check('reinstating a non-rejected application is refused (422)', badReinstate.status === 422, badReinstate);

  const yash = await byEmail('yash.trivedi@example.com', 'REJECTED');
  if (yash) {
    const r = await call('POST', `/api/applications/${yash.id}/reinstate`, { token: rec.json.token });
    check('reinstating while a newer active application exists is refused (409)',
      r.status === 409 && r.json?.error?.code === 'ACTIVE_APPLICATION_EXISTS', r);
  } else {
    console.log('SKIP  same-opening reapplicant case (add Yash Trivedi to the seed to enable)');
  }

  if (mutate) {
    const dev = await byEmail('dev.malhotra@example.com');
    if (dev?.stage === 'REJECTED' && dev.rejectedFromStage === 'APPLIED') {
      const before = await prisma.applicationEvent.count({ where: { applicationId: dev.id } });
      const back = await call('POST', `/api/applications/${dev.id}/reinstate`, { token: rec.json.token });
      check('reinstate returns the exact stage (Applied)', back.status === 200 && back.json?.application?.stage === 'APPLIED', back);
      const again = await call('POST', `/api/applications/${dev.id}/reject`, { token: rec.json.token, body: { reason: 'smoke test' } });
      check('reject records where it was rejected from',
        again.status === 200 && again.json?.application?.stage === 'REJECTED' && again.json?.application?.rejectedFromStage === 'APPLIED', again);
      const after = await prisma.applicationEvent.count({ where: { applicationId: dev.id } });
      check('two timeline events were appended', after === before + 2, { before, after });
    } else {
      console.log('SKIP  mutate checks (Dev Malhotra is not REJECTED-from-APPLIED any more)');
    }
  }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
}

main()
  .catch((e) => { console.error(e); failures++; })
  .finally(async () => { await prisma.$disconnect(); process.exit(failures ? 1 : 0); });