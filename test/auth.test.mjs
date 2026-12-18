import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { parseCookies, requireAdmin, requireAuth } from '../src/auth.mjs';

function invoke(token, secret = 'test-secret-test-secret-test-secret-0123456789', unset = false) {
  if (unset) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret;
  const req = { headers: { cookie: token === undefined ? '' : `other=x; orchestration_session=${token}` } };
  const res = { code: 200, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  let next = false; requireAuth(req, res, () => { next = true; });
  return { req, res, next };
}

test('parseCookies handles multiple and URL encoded values', () => assert.deepEqual(parseCookies('a=one; b=hello%20world'), { a: 'one', b: 'hello world' }));
test('parseCookies handles missing and malformed segments', () => {
  assert.deepEqual(parseCookies(undefined), {});
  assert.deepEqual(parseCookies('broken; a=b=c'), { a: 'b=c' });
});
for (const algorithm of ['HS256', 'HS384', 'HS512']) test(`requireAuth accepts ${algorithm}`, () => {
  const secret = 'a sufficiently long test secret 0123456789'; const token = jwt.sign({ sub: 'user-1' }, secret, { algorithm, expiresIn: '1h' });
  const result = invoke(token, secret); assert.equal(result.next, true); assert.equal(result.req.userId, 'user-1');
});
test('requireAuth rejects expired token and wrong secret', () => {
  const secret = 'a sufficiently long test secret 0123456789';
  assert.equal(invoke(jwt.sign({ sub: 'x', exp: 1 }, secret), secret).res.code, 401);
  assert.equal(invoke(jwt.sign({ sub: 'x' }, secret, { expiresIn: '1h' }), 'another sufficiently long secret 0123456789').res.code, 401);
});
test('requireAuth rejects missing cookie and unset JWT_SECRET', () => {
  assert.equal(invoke(undefined).res.code, 401);
  assert.equal(invoke('anything', '', true).res.code, 500);
});

test('requireAdmin accepts ADMIN and rejects USER or missing role', () => {
  const secret = 'a sufficiently long test secret 0123456789';
  const admin = jwt.sign({ sub: 'admin-1', role: 'ADMIN' }, secret, { expiresIn: '1h' });
  const user = jwt.sign({ sub: 'user-1', role: 'USER' }, secret, { expiresIn: '1h' });
  const legacy = jwt.sign({ sub: 'legacy-1' }, secret, { expiresIn: '1h' });
  const invokeAdmin = (token) => {
    process.env.JWT_SECRET = secret;
    const req = { headers: { cookie: `orchestration_session=${token}` } };
    const res = { code: 200, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    let next = false;
    requireAdmin(req, res, () => { next = true; });
    return { req, res, next };
  };

  const accepted = invokeAdmin(admin);
  assert.equal(accepted.next, true);
  assert.equal(accepted.req.role, 'ADMIN');
  assert.equal(invokeAdmin(user).res.code, 403);
  assert.equal(invokeAdmin(legacy).res.code, 403);
});
