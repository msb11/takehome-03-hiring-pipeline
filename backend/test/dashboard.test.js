const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WEEKLY_BUCKETS, startOfUtcWeek, startOfUtcMonth,
  weekBuckets, isoDate, bucketByWeek, sumStageCounts,
} = require('../src/domain/dashboard');

test('startOfUtcWeek normalizes any UTC day/time to Monday 00:00:00.000Z', () => {
  assert.equal(startOfUtcWeek(new Date('2026-11-30T00:00:00.000Z')).toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(startOfUtcWeek(new Date('2026-11-30T23:59:59.999Z')).toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(startOfUtcWeek(new Date('2026-12-06T23:59:59.999Z')).toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(startOfUtcWeek(new Date('2026-12-02T14:30:00.000Z')).toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(startOfUtcWeek(new Date('2026-01-01T08:00:00.000Z')).toISOString(), '2025-12-29T00:00:00.000Z');
});

test('startOfUtcMonth and isoDate compute UTC boundaries', () => {
  assert.equal(startOfUtcMonth(new Date('2026-01-15T10:00:00.000Z')).toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(startOfUtcMonth(new Date('2026-12-31T23:59:59.999Z')).toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(isoDate(new Date('2026-01-05T00:00:00.000Z')), '2026-01-05');
});

test('weekBuckets produces 13 ascending Mondays ending at current UTC week start', () => {
  assert.equal(WEEKLY_BUCKETS, 13);
  const buckets = weekBuckets(new Date('2026-12-02T15:00:00.000Z'));
  assert.equal(buckets.length, 13);
  assert.equal(isoDate(buckets[0]), '2026-09-07');
  assert.equal(isoDate(buckets[12]), '2026-11-30');
  for (let i = 1; i < buckets.length; i += 1) {
    assert.equal(buckets[i].getTime() - buckets[i - 1].getTime(), 7 * 86400000);
    assert.equal(buckets[i].getUTCDay(), 1);
  }
});

test('bucketByWeek zero-fills, places boundary timestamps in later week, and ignores out-of-range dates', () => {
  const now = new Date('2026-12-02T15:00:00.000Z');
  const dates = [
    new Date('2026-09-06T23:59:59.999Z'),
    new Date('2026-09-07T00:00:00.000Z'),
    new Date('2026-11-30T00:00:00.000Z'),
    new Date('2026-12-06T23:59:59.999Z'),
    new Date('2026-12-07T00:00:00.000Z'),
  ];
  const result = bucketByWeek(dates, now);
  assert.equal(result.length, 13);
  assert.deepEqual(result[0], { weekStart: '2026-09-07', count: 1 });
  assert.deepEqual(result[1], { weekStart: '2026-09-14', count: 0 });
  assert.deepEqual(result[12], { weekStart: '2026-11-30', count: 2 });
});

test('sumStageCounts aggregates across openings and zero-fills all six stages', () => {
  assert.deepEqual(sumStageCounts([]), {
    APPLIED: 0, SCREENING: 0, INTERVIEW: 0, OFFER: 0, HIRED: 0, REJECTED: 0,
  });
  const openings = [
    { counts: { byStage: { APPLIED: 3, SCREENING: 2, INTERVIEW: 1, OFFER: 0, HIRED: 1, REJECTED: 4 } } },
    { counts: { byStage: { APPLIED: 1, SCREENING: 0, INTERVIEW: 2, OFFER: 1, HIRED: 0, REJECTED: 2 } } },
  ];
  assert.deepEqual(sumStageCounts(openings), {
    APPLIED: 4, SCREENING: 2, INTERVIEW: 3, OFFER: 1, HIRED: 1, REJECTED: 6,
  });
});