import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { requireAuth, requireAdmin, assertAuthConfig } from '../src/auth.mjs';
import { safeUserId } from '../src/db.mjs';

const SECRET = 'a-sufficiently-long-secret-for-hs512-0123456789abcdef';
const now = () => Math.floor(Date.now() / 1000);
function run(token, { secret = SECRET, gate = requireAuth } = {}) {
  if (secret === null) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret;
  const req = { headers: { cookie: token === undefined ? '' : `orchestration_session=${token}` } };
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  let next = false; gate(req, res, () => { next = true; });
  return { req, res, next };
}
const sign = (claims, opts = {}) => jwt.sign(claims, SECRET, { algorithm: 'HS512', ...opts });
const good = { sub: 'user-1', role: 'ADMIN' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const quiet = (fn) => { const e = console.error; const logs = []; console.error = (...a) => logs.push(a.join(' ')); try { return [fn(), logs]; } finally { console.error = e; } };

test('valid ADMIN token passes; claims reach the request', () => {
  const r = run(sign(good, { expiresIn: '1h' }));
  assert.equal(r.next, true); assert.equal(r.req.userId, 'user-1'); assert.equal(r.req.role, 'ADMIN');
});

test('token without exp is rejected', () => assert.equal(run(sign(good)).res.code, 401));
test('expired token is rejected', () => assert.equal(run(sign({ ...good, exp: now() - 10 })).res.code, 401));
test('exp further than the 8 day cap is rejected, 7 day tokens (the main app issues) pass', () => {
  assert.equal(run(sign(good, { expiresIn: '9d' })).res.code, 401);
  assert.equal(run(sign(good, { expiresIn: '7d' })).next, true);
});
test('alg none, RS256-header and tampered signatures are rejected', () => {
  const body = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...good, exp: now() + 600 })}.`;
  assert.equal(run(body).res.code, 401);
  const rs = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ ...good, exp: now() + 600 })}.${crypto.createHmac('sha256', SECRET).update('x').digest('base64url')}`;
  assert.equal(run(rs).res.code, 401);
  const token = sign(good, { expiresIn: '1h' });
  const [h, p, s] = token.split('.');
  assert.equal(run(`${h}.${p}.${s.slice(0, -2)}AA`).res.code, 401);
  assert.equal(run(`${h}.${b64({ ...good, role: 'ADMIN', sub: 'other', exp: now() + 600 })}.${s}`).res.code, 401);
  assert.equal(run(jwt.sign({ ...good }, 'another-long-secret-another-long-secret-123456', { expiresIn: '1h' })).res.code, 401);
});
test('sub must match the id grammar (no silent sanitizing)', () => {
  for (const sub of ['../x', 'a/b', 'a b', '', 'x'.repeat(65), 'ü', 'a.b', 123, null, undefined]) assert.equal(run(sign({ ...good, sub }, { expiresIn: '1h' })).res.code, 401, String(sub));
  for (const sub of ['a5a0441d-c58a-4546-a1b4-8107d9c07fa9', 'user_1', 'U-1', 'x'.repeat(64)]) assert.equal(run(sign({ ...good, sub }, { expiresIn: '1h' })).next, true, sub);
});
test('role: non-string is 401; missing role authenticates but is not admin; USER is 403', () => {
  assert.equal(run(sign({ sub: 'u', role: 5 }, { expiresIn: '1h' })).res.code, 401);
  assert.equal(run(sign({ sub: 'u', role: ['ADMIN'] }, { expiresIn: '1h' })).res.code, 401);
  assert.equal(run(sign({ sub: 'u' }, { expiresIn: '1h' }), { gate: requireAdmin }).res.code, 403);
  assert.equal(run(sign({ sub: 'u', role: 'USER' }, { expiresIn: '1h' }), { gate: requireAdmin }).res.code, 403);
  assert.equal(run(sign(good, { expiresIn: '1h' }), { gate: requireAdmin }).next, true);
});
test('missing/short JWT_SECRET: generic 500, details only in the server log, never the token', () => {
  const token = sign(good, { expiresIn: '1h' });
  for (const secret of [null, '', 'short-secret']) {
    const [r, logs] = quiet(() => run(token, { secret }));
    assert.equal(r.res.code, 500); assert.deepEqual(r.res.body, { error: 'server misconfigured' });
    assert.ok(!JSON.stringify(r.res.body).includes('JWT'), 'no config detail in response');
    assert.ok(!logs.join('').includes(token), 'token never logged');
  }
});
test('assertAuthConfig fails fast for missing or <32 byte secrets', () => {
  const saved = process.env.JWT_SECRET;
  try {
    delete process.env.JWT_SECRET; assert.throws(() => assertAuthConfig(), /JWT_SECRET/);
    process.env.JWT_SECRET = 'x'.repeat(31); assert.throws(() => assertAuthConfig(), /32/);
    process.env.JWT_SECRET = 'x'.repeat(32); assert.doesNotThrow(() => assertAuthConfig());
  } finally { process.env.JWT_SECRET = saved; }
});
test('safeUserId throws on invalid ids instead of collapsing them into collisions', () => {
  for (const bad of ['', '../a', 'a/b', 'a.b', 'a b', 'x'.repeat(65), 5, null, undefined]) assert.throws(() => safeUserId(bad), /invalid userId/, String(bad));
  assert.equal(safeUserId('a_b-C9'), 'a_b-C9');
});
