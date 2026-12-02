const test = require('node:test');
const assert = require('node:assert/strict');
const { sortSources } = require('../src/domain/sources');

test('sortSources filters blank values and sorts case-insensitively', () => {
  assert.deepEqual(sortSources([]), []);
  assert.deepEqual(
    sortSources(['referral', 'Career Site', '', '   ', null, 'LinkedIn', 'agency', 'linkedin']),
    ['agency', 'Career Site', 'LinkedIn', 'linkedin', 'referral'],
  );
});

test('GET /sources is registered before GET /:id in applications router', () => {
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'test-secret-for-router-stack-check-32chars';
  }
  const router = require('../src/routes/applications');
  const getPaths = router.stack
    .filter((layer) => layer.route && layer.route.methods.get)
    .map((layer) => layer.route.path);

  const sourcesIdx = getPaths.indexOf('/sources');
  const detailIdx = getPaths.indexOf('/:id');
  assert.ok(sourcesIdx !== -1, 'GET /sources route must exist');
  assert.ok(detailIdx !== -1, 'GET /:id route must exist');
  assert.ok(sourcesIdx < detailIdx, 'GET /sources must be registered before GET /:id');
});