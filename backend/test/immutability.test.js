const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = 'a'.repeat(48);

const applicationsRouter = require('../src/routes/applications');

function collectRoutes(router) {
  const routes = [];
  for (const layer of router.stack) {
    if (!layer.route) continue;
    const methods = layer.route.methods
      ? Object.keys(layer.route.methods).filter((m) => layer.route.methods[m]).map((m) => m.toUpperCase())
      : layer.route.stack.map((l) => l.method.toUpperCase());
    routes.push({ path: layer.route.path, methods: [...new Set(methods)] });
  }
  return routes;
}

test('applications router exposes no PUT/PATCH/DELETE on timeline, events, or feedback', () => {
  const routes = collectRoutes(applicationsRouter);
  assert.ok(routes.length > 0, 'expected mounted routes on applications router');

  for (const { path, methods } of routes) {
    if (/timeline|events|feedback/i.test(path)) {
      for (const forbidden of ['PUT', 'PATCH', 'DELETE']) {
        assert.ok(!methods.includes(forbidden), `unexpected ${forbidden} on ${path}`);
      }
    }
  }

  const timelineRoute = routes.find((r) => r.path === '/:id/timeline');
  assert.deepEqual(timelineRoute?.methods, ['GET']);

  const feedbackRoute = routes.find((r) => r.path === '/:id/feedback');
  assert.deepEqual(feedbackRoute?.methods, ['POST']);

  const deleteRoutes = routes.filter((r) => r.methods.includes('DELETE')).map((r) => r.path);
  assert.deepEqual(deleteRoutes, ['/:id/interviewers/:userId']);
});