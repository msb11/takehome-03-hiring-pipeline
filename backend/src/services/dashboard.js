const prisma = require('../prisma');
const { listOpenings } = require('./openings');
const {
  WEEKLY_BUCKETS,
  startOfUtcWeek,
  startOfUtcMonth,
  weekBuckets,
  bucketByWeek,
  sumStageCounts,
} = require('../domain/dashboard');

async function getDashboard({ now = new Date() } = {}) {
  const buckets = weekBuckets(now, WEEKLY_BUCKETS);
  const firstWeekStart = buckets[0];
  const weekStart = startOfUtcWeek(now);
  const monthStart = startOfUtcMonth(now);

  const [{ data: rawOpenings }, interviewsThisWeek, hiresThisMonth, recentApps] = await Promise.all([
    listOpenings({ archived: 'exclude' }),
    prisma.application.count({
      where: {
        stage: 'INTERVIEW',
        stageEnteredAt: { gte: weekStart },
        jobOpening: { archivedAt: null },
      },
    }),
    prisma.application.count({
      where: {
        stage: 'HIRED',
        stageEnteredAt: { gte: monthStart },
        jobOpening: { archivedAt: null },
      },
    }),
    prisma.application.findMany({
      where: {
        createdAt: { gte: firstWeekStart },
        jobOpening: { archivedAt: null },
      },
      select: { createdAt: true },
    }),
  ]);

  const byOpening = rawOpenings
    .map((o) => ({
      id: o.id,
      title: o.title,
      department: o.department,
      status: o.status,
      counts: o.counts,
    }))
    .sort((a, b) => (b.counts.active - a.counts.active) || a.title.localeCompare(b.title));

  const byStage = sumStageCounts(byOpening);
  const openPositions = byOpening.filter((o) => o.status === 'OPEN').length;
  const activeApplications = byOpening.reduce((sum, o) => sum + o.counts.active, 0);
  const weekly = bucketByWeek(recentApps.map((a) => a.createdAt), now, WEEKLY_BUCKETS);

  return {
    generatedAt: now.toISOString(),
    headline: {
      openPositions,
      activeApplications,
      interviewsThisWeek,
      hiresThisMonth,
    },
    byStage,
    byOpening,
    weekly,
  };
}

module.exports = { getDashboard };