const { ALL_STAGES } = require('./pipeline');

const WEEKLY_BUCKETS = 13;
const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;

function startOfUtcWeek(date) {
  const d = date instanceof Date ? date : new Date(date);
  const day = d.getUTCDay();
  const diffToMonday = (day + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMonday, 0, 0, 0, 0));
}

function startOfUtcMonth(date) {
  const d = date instanceof Date ? date : new Date(date);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0));
}

function weekBuckets(now, weeks = WEEKLY_BUCKETS) {
  const currentWeekStart = startOfUtcWeek(now).getTime();
  const result = new Array(weeks);
  for (let i = 0; i < weeks; i += 1) {
    const offsetWeeks = weeks - 1 - i;
    result[i] = new Date(currentWeekStart - offsetWeeks * WEEK_MS);
  }
  return result;
}

function isoDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().slice(0, 10);
}

function bucketByWeek(dates, now, weeks = WEEKLY_BUCKETS) {
  const buckets = weekBuckets(now, weeks);
  const counts = new Array(weeks).fill(0);
  if (weeks > 0) {
    const firstStart = buckets[0].getTime();
    const endExclusive = buckets[weeks - 1].getTime() + WEEK_MS;
    for (const raw of dates) {
      const ts = raw instanceof Date ? raw.getTime() : Date.parse(raw);
      if (Number.isNaN(ts) || ts < firstStart || ts >= endExclusive) continue;
      const idx = Math.floor((ts - firstStart) / WEEK_MS);
      counts[idx] += 1;
    }
  }
  return buckets.map((b, idx) => ({ weekStart: isoDate(b), count: counts[idx] }));
}

function sumStageCounts(openings) {
  const totals = {};
  for (const stage of ALL_STAGES) {
    totals[stage] = 0;
  }
  for (const opening of openings) {
    const byStage = opening?.counts?.byStage || {};
    for (const stage of ALL_STAGES) {
      totals[stage] += byStage[stage] || 0;
    }
  }
  return totals;
}

module.exports = {
  WEEKLY_BUCKETS,
  startOfUtcWeek,
  startOfUtcMonth,
  weekBuckets,
  isoDate,
  bucketByWeek,
  sumStageCounts,
};