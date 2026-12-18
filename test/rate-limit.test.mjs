import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { createTokenBucketLimiter, clientIp } from '../src/rate-limit.mjs';
import { SECRET, cookieFor, fullState } from './helpers.mjs';

test('token bucket: burst up to capacity, then 429 info with Retry-After, refills with the clock, keys are isolated', () => {
  let t = 0; const limiter = createTokenBucketLimiter({ capacity: 3, windowMs: 60_000, now: () => t });
  for (let i = 0; i < 3; i++) assert.equal(limiter.take('a').allowed, true);
  const denied = limiter.take('a');
  assert.equal(denied.allowed, false); assert.equal(denied.retryAfterSeconds, 20, '60s/3 per token');
  assert.equal(limiter.take('b').allowed, true, 'other key unaffected');
  t = 19_999; assert.equal(limiter.take('a').allowed, false);
  t = 20_000; assert.equal(limiter.take('a').allowed, true);
  assert.equal(limiter.take('a').allowed, false);
  t = 10 * 60_000; for (let i = 0; i < 3; i++) assert.equal(limiter.take('a').allowed, true, 'full refill, capped at capacity');
  assert.equal(limiter.take('a').allowed, false);
});

test('token bucket evicts idle keys (bounded memory)', () => {
  let t = 0; const limiter = createTokenBucketLimiter({ capacity: 2, windowMs: 1000, now: () => t, maxKeys: 50 });
  for (let i = 0; i < 40; i++) limiter.take(`k${i}`);
  t = 10_000; for (let i = 40; i < 120; i++) limiter.take(`k${i}`);
  assert.ok(limiter.size() <= 80, `size ${limiter.size()}`);
});

test('clientIp trusts CF-Connecting-IP only when the socket peer is a private/docker address', () => {
  const h = (v) => ({ 'cf-connecting-ip': v });
  assert.equal(clientIp('172.18.0.5', h('203.0.113.9')), '203.0.113.9');
  assert.equal(clientIp('::ffff:172.18.0.5', h('203.0.113.9')), '203.0.113.9');
  assert.equal(clientIp('127.0.0.1', h('2001:db8::1')), '2001:db8::1');
  assert.equal(clientIp('198.51.100.7', h('203.0.113.9')), '198.51.100.7', 'public peer cannot spoof');
  assert.equal(clientIp('172.18.0.5', h('not-an-ip')), '172.18.0.5', 'garbage header ignored');
  assert.equal(clientIp('172.18.0.5', {}), '172.18.0.5');
  assert.equal(clientIp(undefined, {}), 'unknown');
});

async function boot(limits) {
  process.env.JWT_SECRET = SECRET;
  process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), 'finance-rate-'));
  const { createApp } = await import('../src/app.mjs');
  let t = 1_000_000; const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const server = createApp({ clock, limits }).listen(0);
  await new Promise((r) => server.once('listening', r));
  return { clock, base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

test('HTTP: general per-IP limit returns 429 + Retry-After; /healthz is exempt', async () => {
  const s = await boot({ general: 5, statePut: 100, importPost: 100 });
  try {
    const hit = () => fetch(`${s.base}/api/state`);
    for (let i = 0; i < 5; i++) assert.equal((await hit()).status, 401);
    const limited = await hit();
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
    assert.deepEqual(await limited.json(), { error: '요청이 너무 많습니다. 잠시 후 다시 시도하세요.', code: 'rate_limited' });
    assert.equal((await fetch(`${s.base}/healthz`)).status, 200);
    s.clock.advance(60_000);
    assert.equal((await hit()).status, 401, 'recovers after the window');
  } finally { await s.close(); }
});

test('HTTP: PUT /api/state and POST /api/imports have their own per-user limits', async () => {
  const s = await boot({ general: 1000, statePut: 3, importPost: 2 });
  try {
    const put = (rev) => fetch(`${s.base}/api/state`, { method: 'PUT', headers: { cookie: cookieFor('rl-user'), 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'if-match': `"${rev}"` }, body: JSON.stringify(fullState()) });
    for (let i = 0; i < 3; i++) assert.equal((await put(i)).status, 200);
    const limited = await put(3);
    assert.equal(limited.status, 429); assert.ok(limited.headers.get('retry-after'));
    assert.equal((await fetch(`${s.base}/api/state`, { headers: { cookie: cookieFor('rl-user') } })).status, 200, 'reads are not limited by the write bucket');
    const post = (user) => fetch(`${s.base}/api/imports`, { method: 'POST', headers: { cookie: cookieFor(user), 'sec-fetch-site': 'same-origin', 'content-type': 'application/octet-stream', 'x-import-counts': '{"accepted":1,"duplicate":0,"invalid":0}' }, body: Buffer.from('a,b\n1,2\n') });
    assert.equal((await post('rl-user')).status, 201); assert.equal((await post('rl-user')).status, 201);
    assert.equal((await post('rl-user')).status, 429);
    assert.equal((await post('rl-other')).status, 201, 'another user has their own bucket');
    s.clock.advance(60 * 60_000);
    assert.equal((await post('rl-user')).status, 201, 'hour window refills');
  } finally { await s.close(); }
});
