import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import jwt from 'jsonwebtoken';

const secret = 'gate-test-secret-gate-test-secret-0123456789';
process.env.JWT_SECRET = secret;
process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), 'finance-gate-'));
const { createApp } = await import('../src/app.mjs');
const app = createApp();
const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
test.after(() => new Promise((resolve) => server.close(resolve)));
const base = `http://127.0.0.1:${server.address().port}`;
const UUID = '22222222-2222-4222-8222-222222222222';

// 등록된 모든 라우트를 순회한다. 앞으로 추가되는 라우트가 게이트 뒤에 있지 않으면 여기서 실패한다.
function collect(stack, found = [], gate = { seen: false }) {
  for (const layer of stack) {
    if (layer.name === 'requireAdmin') gate.seen = true;
    if (layer.route) found.push({ path: layer.route.path, methods: Object.keys(layer.route.methods), beforeGate: !gate.seen });
    else if (layer.handle?.stack) collect(layer.handle.stack, found, gate);
  }
  return found;
}
const routes = collect(app.router.stack);

test('the only route registered before requireAdmin is GET /healthz', () => {
  const open = routes.filter((r) => r.beforeGate);
  assert.deepEqual(open.map((r) => `${r.methods}:${r.path}`), ['get:/healthz']);
  assert.ok(routes.length >= 5, 'route enumeration found the API routes');
});

const cookie = (role) => `orchestration_session=${jwt.sign({ sub: 'gate-user', role }, secret, { expiresIn: '1h' })}`;
const call = (method, p, c) => fetch(`${base}${p}`, { method, headers: { 'sec-fetch-site': 'same-origin', ...(c ? { cookie: c } : {}), 'content-type': 'application/json' }, body: ['GET', 'HEAD'].includes(method) ? undefined : (p.includes('/api/state') ? '{}' : 'a,b\n') });

test('every non-public route and the static site: 401 without cookie, 403 for USER, allowed for ADMIN', async () => {
  const targets = routes.filter((r) => !r.beforeGate).flatMap((r) => r.methods.map((m) => [m.toUpperCase(), r.path.replace(':id', UUID).replace(':kind', 'original.csv')]));
  targets.push(['GET', '/'], ['GET', '/test/'], ['GET', '/app.mjs'], ['GET', '/test/app.mjs']);
  for (const [method, p] of targets) {
    assert.equal((await call(method, p)).status, 401, `${method} ${p} no cookie`);
    assert.equal((await call(method, p, cookie('USER'))).status, 403, `${method} ${p} USER`);
    const admin = (await call(method, p, cookie('ADMIN'))).status;
    assert.ok(![401, 403].includes(admin), `${method} ${p} ADMIN got ${admin}`);
  }
});

test('/healthz is public and exposes nothing sensitive; /api responses are no-store', async () => {
  const res = await call('GET', '/healthz');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
  const state = await call('GET', '/api/state', cookie('ADMIN'));
  assert.equal(state.headers.get('cache-control'), 'private, no-store');
});
