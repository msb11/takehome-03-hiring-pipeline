/**
 * Demo seed for the hiring pipeline.
 *
 * - Idempotent: users are upserted; pipeline data is only written to an EMPTY database.
 * - Atomic: all openings/applications/events are created in ONE transaction.
 * - Consistent: every application is built by seedApplication(), which generates the
 *   full event chain (CREATED -> STAGE_CHANGED... -> REJECTED/REINSTATED), backdated so
 *   timestamps agree with stageEnteredAt, createdAt and updatedAt.
 * - Relative dates: everything is "N days before now", so alerts and charts stay
 *   meaningful whenever a reviewer opens the app.
 *
 * Run against the DIRECT connection (not the pooler):  node prisma/seed.js
 * Re-seed from scratch with:                            npx prisma migrate reset
 * (The immutability trigger on application_events blocks deleteMany by design.)
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const targetUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
const prisma = new PrismaClient({ datasources: { db: { url: targetUrl } } });

// ---------------------------------------------------------------- constants
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const NOW = Date.now();
const PIPELINE = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
const ACTIVE_STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'];
const STALL_DAYS = 10; // keep in sync with the app's alert threshold constant
const FILLER_PER_OPENING = 5;
const DEMO_PASSWORD = process.env.SEED_PASSWORD || 'password123';

const daysAgo = (d) => new Date(NOW - d * DAY);
const idx = (stage) => PIPELINE.indexOf(stage);

// "Hires this month" must stay true whenever the seed runs: clamp to the current month.
const MONTH_START = (() => {
  const d = new Date(NOW);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
})();
const thisMonth = (days) =>
  Math.max(0.01, Math.min(days, (NOW - MONTH_START) / DAY - 0.02));

// ------------------------------------------------- deterministic randomness
// Seeded PRNG so every run produces the same shape of data.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20260101);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pickN = (arr, n) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
};
const weighted = (pairs) => {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [value, w] of pairs) {
    if ((r -= w) <= 0) return value;
  }
  return pairs[pairs.length - 1][0];
};

// ------------------------------------------------------------- sample text
const FIRST = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rhea', 'Yash', 'Tara', 'Imran', 'Sneha', 'Nikhil',
  'Priyanka', 'Harsh', 'Zoya', 'Ravi', 'Anjali', 'Siddharth', 'Kriti', 'Omar', 'Lata', 'Dhruv'];
const LAST = ['Agarwal', 'Bhatt', 'Chopra', 'Dutta', 'Eapen', 'Fernandes', 'Ghosh', 'Hegde', 'Kulkarni',
  'Lal', 'Mishra', 'Naidu', 'Oberoi', 'Patel', 'Qureshi', 'Rastogi', 'Saxena', 'Thakur', 'Upadhyay', 'Varma'];
const SOURCES = ['LinkedIn', 'Referral', 'Careers page', 'Job board', 'Agency', 'Cold outreach', 'Career fair'];
const POSITIVE_FEEDBACK = [
  'Strong fundamentals and a clear communicator. Recommend moving forward.',
  'Solid problem-solving; asked thoughtful questions about the team.',
  'Good culture fit. Some gaps in depth, but coachable.',
  'Excellent walkthrough of past work. Would be happy to work with them.',
];
const NEGATIVE_FEEDBACK = [
  'Struggled with the core exercise; not a fit at this level right now.',
  'Answers lacked depth and communication was unclear.',
  'Interest in the role seemed low; concerns about motivation.',
];
const REJECTION_REASONS = [
  'Skills do not match the role requirements.',
  'Compensation expectations out of range.',
  'Withdrew after process timeline.',
  'Position filled by another candidate.',
];

// -------------------------------------------------------------------- users
async function upsertUsers() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const make = (email, name, role, isActive = true) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name, role, isActive, passwordHash },
    });

  const [recruiter, recruiter2, i1, i2, i3, inactive] = await Promise.all([
    make('recruiter@demo.com', 'Priya Sharma', 'RECRUITER'),
    make('recruiter2@demo.com', 'Sanjay Rao', 'RECRUITER'),
    make('interviewer1@demo.com', 'Arjun Verma', 'INTERVIEWER'),
    make('interviewer2@demo.com', 'Neha Gupta', 'INTERVIEWER'),
    make('interviewer3@demo.com', 'Karan Malhotra', 'INTERVIEWER'),
    make('inactive@demo.com', 'Former Interviewer', 'INTERVIEWER', false),
  ]);
  return { recruiter, recruiter2, i1, i2, i3, inactive };
}

// ------------------------------------------------------- application helper
/**
 * Creates one application with a complete, internally consistent history.
 *
 * spec.stage          final stage: APPLIED | SCREENING | INTERVIEW | OFFER | HIRED | REJECTED
 * spec.rejectedFrom   required when stage === 'REJECTED' (the stage it was rejected from)
 * spec.reinstated     true => was rejected from `stage`, then reinstated back to it
 * spec.createdDaysAgo when the application was received
 * spec.daysInStage    days since the latest stage change (ignored for plain APPLIED)
 * spec.panel          interviewer users assigned to the application
 * spec.feedback       [{ by: user, text }] — author must be on the panel
 * spec.dismissed      true => a recruiter dismissed the stalled alert for the current stall
 */
async function seedApplication(tx, ctx, spec) {
  const {
    opening, name, email, source, notes = null, stage, rejectedFrom = null,
    reinstated = false, createdDaysAgo, daysInStage = 0, panel = [], feedback = [],
    dismissed = false,
  } = spec;

  if (email !== email.toLowerCase()) throw new Error(`Email must be lowercase: ${email}`);
  if (stage === 'REJECTED' && !rejectedFrom) throw new Error(`${name}: rejectedFrom required`);
  if (stage === 'REJECTED' && rejectedFrom === 'HIRED') throw new Error(`${name}: cannot reject from HIRED`);
  if (reinstated && !ACTIVE_STAGES.includes(stage)) throw new Error(`${name}: reinstated needs an active stage`);

  const peak = stage === 'REJECTED' ? rejectedFrom : stage;

  // 1. The ordered list of state changes after creation.
  const moves = [];
  for (let i = 1; i <= idx(peak); i++) {
    moves.push({ type: 'STAGE_CHANGED', fromStage: PIPELINE[i - 1], toStage: PIPELINE[i] });
  }
  if (stage === 'REJECTED' || reinstated) {
    moves.push({ type: 'REJECTED', fromStage: peak, toStage: 'REJECTED', body: pick(REJECTION_REASONS) });
  }
  if (reinstated) {
    moves.push({ type: 'REINSTATED', fromStage: 'REJECTED', toStage: peak });
  }

  // 2. Timestamps: the last move lands exactly on stageEnteredAt; earlier moves are spread evenly.
  const createdAt = daysAgo(createdDaysAgo);
  if (moves.length > 0 && daysInStage >= createdDaysAgo) {
    throw new Error(`${name}: daysInStage (${daysInStage}) must be < createdDaysAgo (${createdDaysAgo})`);
  }
  const stageEnteredAt = moves.length > 0 ? daysAgo(daysInStage) : createdAt;
  const span = stageEnteredAt.getTime() - createdAt.getTime();

  const events = [{
    type: 'CREATED',
    actorId: pick(ctx.recruiters).id,
    toStage: 'APPLIED',
    body: `Application received via ${source}`,
    createdAt,
  }];
  moves.forEach((m, i) => {
    events.push({
      ...m,
      actorId: pick(ctx.recruiters).id,
      createdAt: new Date(createdAt.getTime() + (span * (i + 1)) / moves.length),
    });
  });

  // 3. Interview panel: assignment rows + matching timeline events.
  const assignedAt = new Date(Math.min(createdAt.getTime() + HOUR, NOW));
  for (const user of panel) {
    events.push({
      type: 'INTERVIEWER_ASSIGNED',
      actorId: pick(ctx.recruiters).id,
      subjectUserId: user.id,
      createdAt: assignedAt,
    });
  }

  // 4. Feedback: always after assignment, never in the future, authored by a panelist.
  const panelIds = new Set(panel.map((u) => u.id));
  const feedbackBase = Math.max(assignedAt.getTime() + HOUR, createdAt.getTime() + span / 2);
  feedback.forEach((f, i) => {
    if (!panelIds.has(f.by.id)) throw new Error(`${name}: feedback author is not on the panel`);
    events.push({
      type: 'FEEDBACK',
      actorId: f.by.id,
      body: f.text,
      createdAt: new Date(Math.min(feedbackBase + i * HOUR, NOW - HOUR)),
    });
  });

  // 5. updatedAt = most recent thing that happened to the application.
  const updatedAt = new Date(Math.max(...events.map((e) => e.createdAt.getTime())));

  const finalStage = stage;
  const app = await tx.application.create({
    data: {
      jobOpeningId: opening.id,
      candidateName: name,
      candidateEmail: email,
      source,
      notes,
      stage: finalStage,
      rejectedFromStage: finalStage === 'REJECTED' ? rejectedFrom : null,
      stageEnteredAt,
      createdAt,
      updatedAt,
    },
  });

  await tx.applicationEvent.createMany({
    data: events.map((e) => ({ ...e, applicationId: app.id })),
  });

  if (panel.length > 0) {
    await tx.applicationInterviewer.createMany({
      data: panel.map((u) => ({ applicationId: app.id, userId: u.id, assignedAt })),
    });
  }

  if (dismissed) {
    const stalledDays = (NOW - stageEnteredAt.getTime()) / DAY;
    if (!ACTIVE_STAGES.includes(finalStage) || stalledDays <= STALL_DAYS) {
      throw new Error(`${name}: can only dismiss an alert that is actually firing`);
    }
    await tx.alertDismissal.create({
      data: {
        applicationId: app.id,
        stage: finalStage,
        stageEnteredAt, // the exact value stored on the application row
        dismissedById: ctx.recruiters[0].id,
        dismissedAt: new Date(Math.min(stageEnteredAt.getTime() + (STALL_DAYS + 1) * DAY, NOW - HOUR)),
      },
    });
  }
  return app;
}

// ------------------------------------------------------------ filler data
let emailSeq = 1;
function fillerSpec(ctx, opening) {
  const first = pick(FIRST);
  const last = pick(LAST);
  const stage = weighted([
    ['APPLIED', 22], ['SCREENING', 24], ['INTERVIEW', 22],
    ['OFFER', 8], ['HIRED', 6], ['REJECTED', 18],
  ]);

  const spec = {
    opening,
    name: `${first} ${last}`,
    email: `${first}.${last}${emailSeq++}@example.com`.toLowerCase(),
    source: pick(SOURCES),
    notes: rand() < 0.25 ? pick(['Strong portfolio.', 'Referred by an employee.', 'Open to relocation.']) : null,
    stage,
    panel: [],
    feedback: [],
  };

  // Filler stays under the stall threshold on purpose; stalled cases are hand-written below.
  if (stage === 'APPLIED') {
    spec.createdDaysAgo = round1(0.5 + rand() * 8);
  } else if (stage === 'HIRED') {
    spec.createdDaysAgo = round1(30 + rand() * 55);
    spec.daysInStage = thisMonth(1 + rand() * 20);
  } else if (stage === 'REJECTED') {
    spec.rejectedFrom = pick(ACTIVE_STAGES);
    spec.createdDaysAgo = round1(5 + rand() * 83);
    spec.daysInStage = round1(1 + rand() * Math.min(40, spec.createdDaysAgo - 2));
  } else {
    spec.createdDaysAgo = round1(3 + rand() * 85);
    spec.daysInStage = round1(0.5 + rand() * Math.min(8, spec.createdDaysAgo - 1));
  }

  const peak = stage === 'REJECTED' ? spec.rejectedFrom : stage;
  if (idx(peak) >= 1) spec.panel = pickN(ctx.interviewers, rand() < 0.4 ? 2 : 1);
  if (idx(peak) >= 2 && rand() < 0.7) {
    const texts = stage === 'REJECTED' ? NEGATIVE_FEEDBACK : POSITIVE_FEEDBACK;
    spec.feedback = spec.panel.slice(0, rand() < 0.4 ? 2 : 1).map((by) => ({ by, text: pick(texts) }));
  }
  return spec;
}
const round1 = (n) => Math.round(n * 10) / 10;

// -------------------------------------------------------------------- main
async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
    throw new Error('Refusing to seed with NODE_ENV=production. Set ALLOW_PRODUCTION_SEED=true to override.');
  }
  try {
    console.log(`Seeding database host: ${new URL(targetUrl).hostname}`); // never print credentials
  } catch {
    console.log('Seeding database (could not parse connection URL for display)');
  }

  const users = await upsertUsers();
  const { recruiter, recruiter2, i1, i2, i3, inactive } = users;

  const [openingCount, applicationCount] = await Promise.all([
    prisma.jobOpening.count(),
    prisma.application.count(),
  ]);
  if (openingCount > 0 || applicationCount > 0) {
    console.log('Pipeline data already present — skipping. Use `npx prisma migrate reset` to re-seed.');
    return;
  }

  const fb = (by, text) => ({ by, text });
  const interviewers = [i1, i2, i3];

  await prisma.$transaction(
    async (tx) => {
      // ---- job openings (open x5, closed x1, archived x1)
      const mk = (key, title, department, description, extra = {}, ageDays = 92) =>
        tx.jobOpening
          .create({
            data: {
              title, department, description,
              status: 'OPEN',
              createdById: recruiter.id,
              createdAt: daysAgo(ageDays),
              ...extra,
            },
          })
          .then((o) => [key, o]);

      const entries = await Promise.all([
        mk('backend', 'Backend Engineer', 'Engineering', 'Build and scale Node.js + PostgreSQL services.'),
        mk('frontend', 'Frontend Engineer', 'Engineering', 'Own the React web app and design system.'),
        mk('ae', 'Account Executive', 'Sales', 'Run full-cycle enterprise sales in the India market.'),
        mk('sdr', 'Sales Development Representative', 'Sales', 'Generate and qualify outbound pipeline.'),
        mk('support', 'Customer Support Specialist', 'Support', 'First-line support for web and mobile customers.', {}, 80),
        mk('supportLead', 'Support Team Lead', 'Support', 'Lead a team of six support specialists.', { status: 'CLOSED' }, 90),
        mk('analyst', 'Junior Data Analyst', 'Engineering', 'Dashboards and ad-hoc analysis for product teams.',
          { status: 'CLOSED', archivedAt: daysAgo(40) }, 110),
      ]);
      const open = Object.fromEntries(entries);
      const ctx = { recruiters: [recruiter, recruiter2], interviewers };
      const add = (spec) => seedApplication(tx, ctx, spec);

      // ---- showcase: stalled alerts (5 firing + 1 dismissed)
      await add({ opening: open.backend, name: 'Rohan Mehta', email: 'rohan.mehta@example.com', source: 'LinkedIn',
        stage: 'SCREENING', createdDaysAgo: 16, daysInStage: 12, panel: [i1] });
      await add({ opening: open.backend, name: 'Ananya Iyer', email: 'ananya.iyer@example.com', source: 'Referral',
        stage: 'INTERVIEW', createdDaysAgo: 30, daysInStage: 14, panel: [i1, i2],
        feedback: [fb(i1, 'Great systems thinking; waiting on second interview round.')],
        dismissed: true, notes: 'Alert dismissed — recruiter knows she is on leave until next week.' });
      await add({ opening: open.frontend, name: 'Vikram Singh', email: 'vikram.singh@example.com', source: 'Careers page',
        stage: 'OFFER', createdDaysAgo: 40, daysInStage: 11, panel: [i2, i3],
        feedback: [fb(i2, POSITIVE_FEEDBACK[0]), fb(i3, POSITIVE_FEEDBACK[3])],
        notes: 'Offer sent; no response yet.' });
      await add({ opening: open.ae, name: 'Ishita Kapoor', email: 'ishita.kapoor@example.com', source: 'Agency',
        stage: 'APPLIED', createdDaysAgo: 13 });
      await add({ opening: open.sdr, name: 'Manish Joshi', email: 'manish.joshi@example.com', source: 'Job board',
        stage: 'SCREENING', createdDaysAgo: 25, daysInStage: 18, panel: [i3] });
      await add({ opening: open.support, name: 'Pooja Nair', email: 'pooja.nair@example.com', source: 'Referral',
        stage: 'INTERVIEW', createdDaysAgo: 22, daysInStage: 12, panel: [i1, i3] });

      // ---- showcase: reinstatement + rejections
      await add({ opening: open.backend, name: 'Sameer Khan', email: 'sameer.khan@example.com', source: 'LinkedIn',
        stage: 'INTERVIEW', reinstated: true, createdDaysAgo: 45, daysInStage: 3, panel: [i1, i2],
        feedback: [fb(i2, 'Reconsidered after a stronger take-home. Worth a second look.')] });
      await add({ opening: open.frontend, name: 'Tanvi Desai', email: 'tanvi.desai@example.com', source: 'Referral',
        stage: 'REJECTED', rejectedFrom: 'INTERVIEW', createdDaysAgo: 35, daysInStage: 9, panel: [i2],
        feedback: [fb(i2, NEGATIVE_FEEDBACK[0])] });
      await add({ opening: open.sdr, name: 'Dev Malhotra', email: 'dev.malhotra@example.com', source: 'Cold outreach',
        stage: 'REJECTED', rejectedFrom: 'APPLIED', createdDaysAgo: 20, daysInStage: 15 });

      // ---- showcase: hires this month
      await add({ opening: open.backend, name: 'Aditi Rao', email: 'aditi.rao@example.com', source: 'Referral',
        stage: 'HIRED', createdDaysAgo: 50, daysInStage: thisMonth(4), panel: [i1, i2],
        feedback: [fb(i1, POSITIVE_FEEDBACK[0]), fb(i2, POSITIVE_FEEDBACK[1])] });
      await add({ opening: open.ae, name: 'Rahul Bose', email: 'rahul.bose@example.com', source: 'LinkedIn',
        stage: 'HIRED', createdDaysAgo: 60, daysInStage: thisMonth(9), panel: [i2],
        feedback: [fb(i2, POSITIVE_FEEDBACK[2])] });

      // ---- showcase: interviews this week (different, overlapping panels)
      await add({ opening: open.frontend, name: 'Neel Shah', email: 'neel.shah@example.com', source: 'LinkedIn',
        stage: 'INTERVIEW', createdDaysAgo: 14, daysInStage: 1, panel: [i1] });
      await add({ opening: open.ae, name: 'Sara George', email: 'sara.george@example.com', source: 'Job board',
        stage: 'INTERVIEW', createdDaysAgo: 12, daysInStage: 2, panel: [i2] });
      await add({ opening: open.backend, name: 'Karthik Reddy', email: 'karthik.reddy@example.com', source: 'Careers page',
        stage: 'INTERVIEW', createdDaysAgo: 9, daysInStage: 0.5, panel: [i1, i3] });
      await add({ opening: open.support, name: 'Divya Menon', email: 'divya.menon@example.com', source: 'Referral',
        stage: 'INTERVIEW', createdDaysAgo: 8, daysInStage: 3, panel: [i3] });

      // ---- showcase: a reapplicant — rejected in the archived opening, applying again elsewhere
      await add({ opening: open.analyst, name: 'Kavita Rao', email: 'kavita.rao@example.com', source: 'Career fair',
        stage: 'REJECTED', rejectedFrom: 'INTERVIEW', createdDaysAgo: 100, daysInStage: 70, panel: [i2],
        feedback: [fb(i2, 'Good analytical skills but SQL was too weak for the role at the time.')] });
      await add({ opening: open.support, name: 'Kavita Rao', email: 'kavita.rao@example.com', source: 'Careers page',
        stage: 'APPLIED', createdDaysAgo: 5, notes: 'Reapplicant: previously interviewed for Junior Data Analyst.' });

      // ---- showcase: archived + closed openings (terminal stages only, so no stale alerts)
      await add({ opening: open.analyst, name: 'Mohit Jain', email: 'mohit.jain@example.com', source: 'Job board',
        stage: 'HIRED', createdDaysAgo: 105, daysInStage: 60, panel: [inactive, i1],
        feedback: [fb(inactive, 'Excellent. Strong yes from me.'), fb(i1, POSITIVE_FEEDBACK[1])],
        notes: 'Feedback author has since left; history is preserved.' });
      await add({ opening: open.analyst, name: 'Lakshmi Pillai', email: 'lakshmi.pillai@example.com', source: 'Agency',
        stage: 'REJECTED', rejectedFrom: 'SCREENING', createdDaysAgo: 95, daysInStage: 80 });
      await add({ opening: open.analyst, name: 'Arvind Das', email: 'arvind.das@example.com', source: 'Referral',
        stage: 'REJECTED', rejectedFrom: 'OFFER', createdDaysAgo: 104, daysInStage: 65, panel: [i3],
        feedback: [fb(i3, NEGATIVE_FEEDBACK[2])] });
      await add({ opening: open.supportLead, name: 'Farah Ali', email: 'farah.ali@example.com', source: 'LinkedIn',
        stage: 'HIRED', createdDaysAgo: 85, daysInStage: 25, panel: [i1, i3],
        feedback: [fb(i1, POSITIVE_FEEDBACK[0]), fb(i3, POSITIVE_FEEDBACK[3])] });
      await add({ opening: open.supportLead, name: 'Gaurav Sethi', email: 'gaurav.sethi@example.com', source: 'Job board',
        stage: 'REJECTED', rejectedFrom: 'SCREENING', createdDaysAgo: 70, daysInStage: 50 });
      await add({ opening: open.supportLead, name: 'Nisha Pandey', email: 'nisha.pandey@example.com', source: 'Referral',
        stage: 'REJECTED', rejectedFrom: 'INTERVIEW', createdDaysAgo: 75, daysInStage: 45, panel: [i1],
        feedback: [fb(i1, NEGATIVE_FEEDBACK[1])] });

      // ---- filler: a realistic spread across the five open openings
      for (const key of ['backend', 'frontend', 'ae', 'sdr', 'support']) {
        for (let n = 0; n < FILLER_PER_OPENING; n++) {
          await add(fillerSpec(ctx, open[key]));
        }
      }
    },
    { timeout: 300000, maxWait: 30000 },
  );

  // ---- summary
  const byStage = await prisma.application.groupBy({ by: ['stage'], _count: { _all: true } });
  const stalled = await prisma.application.count({
    where: { stage: { in: ACTIVE_STAGES }, stageEnteredAt: { lt: daysAgo(STALL_DAYS) } },
  });
  console.log('Applications by stage:', Object.fromEntries(byStage.map((r) => [r.stage, r._count._all])));
  console.log(`Stalled > ${STALL_DAYS} days (before dismissals): ${stalled}`);
  console.log('Seed completed.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });