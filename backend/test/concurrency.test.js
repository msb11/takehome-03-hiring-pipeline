const test = require('node:test');
const assert = require('node:assert/strict');
const { mapWithConcurrency } = require('../src/lib/concurrency');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('mapWithConcurrency preserves input order and caps active workers at limit', async () => {
  const delays = [30, 5, 25, 1, 15, 10];
  let inFlight = 0;
  let maxObserved = 0;

  const out = await mapWithConcurrency(delays, 3, async (ms, index) => {
    inFlight += 1;
    if (inFlight > maxObserved) maxObserved = inFlight;
    await wait(ms);
    inFlight -= 1;
    return `${index}:${ms}`;
  });

  assert.deepEqual(out, ['0:30', '1:5', '2:25', '3:1', '4:15', '5:10']);
  assert.equal(maxObserved, 3);
});

test('mapWithConcurrency handles empty input, invalid limits, and rejections', async () => {
  assert.deepEqual(await mapWithConcurrency([], 3, async () => 1), []);
  for (const bad of [0, -1, 1.5, NaN]) {
    assert.throws(() => mapWithConcurrency([1], bad, async (x) => x), RangeError);
  }
  await assert.rejects(
    () => mapWithConcurrency([1, 2, 3], 2, async (x) => {
      if (x === 2) throw new Error('boom');
      return x;
    }),
    /boom/,
  );
});