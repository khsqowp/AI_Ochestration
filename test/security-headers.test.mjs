import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, cookieFor } from './helpers.mjs';

const ctx = await startServer('finance-headers-');
test.after(ctx.close);
const C = cookieFor('hdr-user');
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const req = (p, opts = {}) => fetch(`${ctx.base}${p}`, { redirect: 'manual', ...opts, headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.headers ?? {}) } });

function assertBase(res, label) {
  const h = (n) => res.headers.get(n);
  assert.equal(h('x-powered-by'), null, `${label} x-powered-by`);
  assert.equal(h('content-security-policy'), CSP, `${label} csp`);
  assert.equal(h('x-frame-options'), 'DENY', label);
  assert.equal(h('x-content-type-options'), 'nosniff', label);
  assert.equal(h('referrer-policy'), 'no-referrer', label);
  assert.equal(h('permissions-policy'), 'camera=(), microphone=(), geolocation=(), payment=()', label);
  assert.equal(h('cross-origin-opener-policy'), 'same-origin', label);
  assert.equal(h('strict-transport-security'), null, `${label} no HSTS over plain http`);
}

test('headers on /healthz, static, API 401, API 200, 404 and downloads', async () => {
  assertBase(await req('/healthz'), 'healthz');
  assertBase(await req('/test/app.mjs', { cookie: C }), 'static js');
  assertBase(await req('/api/state'), 'api 401');
  const ok = await req('/api/state', { cookie: C });
  assert.equal(ok.status, 200); assertBase(ok, 'api 200');
  assertBase(await req('/api/nope', { cookie: C }), 'api 404');
  assertBase(await req('/api/state', { cookie: cookieFor('x', 'USER') }), 'api 403');
  const up = await fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', cookie: C, 'content-type': 'application/octet-stream', 'x-import-counts': '{"accepted":1,"duplicate":0,"invalid":0}' }, body: 'a,b\n1,2\n' });
  const { importId } = await up.json();
  const dl = await req(`/api/imports/${importId}/original.csv`, { cookie: C });
  assert.equal(dl.status, 200); assertBase(dl, 'download');
});

test('HTML is no-store; HSTS only when forwarded as https', async () => {
  for (const p of ['/', '/test/', '/index.html']) assert.equal((await req(p, { cookie: C })).headers.get('cache-control'), 'no-store', p);
  assert.notEqual((await req('/test/app.mjs', { cookie: C })).headers.get('cache-control'), 'no-store', 'JS keeps normal caching');
  const https = await req('/healthz', { headers: { 'x-forwarded-proto': 'https' } });
  assert.equal(https.headers.get('strict-transport-security'), 'max-age=15552000; includeSubDomains');
  assert.equal((await req('/healthz', { headers: { 'x-forwarded-proto': 'http' } })).headers.get('strict-transport-security'), null);
});
