import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, cookieFor, fullState } from './helpers.mjs';

const ctx = await startServer('finance-origin-');
test.after(ctx.close);
const C = cookieFor('origin-user');
const own = ctx.base; // http://127.0.0.1:port
const put = (headers = {}, user = C) => fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { ...(user ? { cookie: user } : {}), 'content-type': 'application/json', 'if-match': '"0"', ...headers }, body: JSON.stringify(fullState()) });
const post = (headers = {}, type = 'application/octet-stream') => fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { cookie: C, ...(type ? { 'content-type': type } : {}), 'x-import-counts': '{"accepted":1,"duplicate":0,"invalid":0}', 'sec-fetch-site': 'same-origin', ...headers }, body: Buffer.from('a,b\n1,2\n') });

test('Sec-Fetch-Site matrix', async () => {
  for (const [site, status] of [['same-origin', 200], ['none', 200], ['same-site', 403], ['cross-site', 403]]) {
    const res = await put({ 'sec-fetch-site': site }, cookieFor(`sfs-${site}`));
    assert.equal(res.status, status, site);
    if (status === 403) assert.deepEqual(await res.json(), { error: 'bad origin' });
  }
});

test('without Sec-Fetch-Site the Origin must be the request own origin', async () => {
  assert.equal((await put({}, cookieFor('o1'))).status, 403, 'neither header');
  assert.equal((await put({ origin: own }, cookieFor('o2'))).status, 200);
  assert.equal((await put({ origin: 'https://evil.example' }, cookieFor('o3'))).status, 403);
  assert.equal((await put({ origin: 'null' }, cookieFor('o4'))).status, 403);
  assert.equal((await put({ origin: own, 'sec-fetch-site': 'cross-site' }, cookieFor('o5'))).status, 403, 'fetch metadata wins');
});

test('X-Forwarded-Host/Proto aware own origin and PUBLIC_ORIGIN / ALLOWED_ORIGINS', async () => {
  assert.equal((await put({ origin: 'https://finance.example', 'x-forwarded-host': 'finance.example', 'x-forwarded-proto': 'https' }, cookieFor('f1'))).status, 200);
  assert.equal((await put({ origin: 'https://evil.example', 'x-forwarded-host': 'finance.example', 'x-forwarded-proto': 'https' }, cookieFor('f2'))).status, 403);
  assert.equal((await put({ origin: 'https://finance.khsqowp1.my' }, cookieFor('f3'))).status, 200, 'default public origin');
  process.env.PUBLIC_ORIGIN = 'https://pub.example';
  try {
    assert.equal((await put({ origin: 'https://pub.example' }, cookieFor('f4'))).status, 200);
    assert.equal((await put({ origin: 'https://finance.khsqowp1.my' }, cookieFor('f5'))).status, 403, 'default replaced');
    process.env.ALLOWED_ORIGINS = 'https://a.example, https://b.example/';
    assert.equal((await put({ origin: 'https://b.example' }, cookieFor('f6'))).status, 200);
    assert.equal((await put({ origin: 'https://pub.example' }, cookieFor('f7'))).status, 403, 'ALLOWED_ORIGINS has priority');
  } finally { delete process.env.PUBLIC_ORIGIN; delete process.env.ALLOWED_ORIGINS; }
});

test('safe methods are not origin-checked; auth precedes origin', async () => {
  assert.equal((await fetch(`${ctx.base}/api/state`, { headers: { cookie: C, 'sec-fetch-site': 'cross-site' } })).status, 200);
  assert.equal((await put({}, null)).status, 401);
});

test('content types: PUT /api/state needs application/json, POST /api/imports a csv/text/binary type', async () => {
  assert.equal((await put({ 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }, cookieFor('ct1'))).status, 415);
  assert.equal((await put({ 'sec-fetch-site': 'same-origin', 'content-type': 'application/json; charset=utf-8' }, cookieFor('ct2'))).status, 200);
  for (const type of ['text/csv', 'text/plain', 'application/octet-stream', 'text/csv; charset=euc-kr']) assert.equal((await post({}, type)).status, 201, type);
  for (const type of ['application/json', 'multipart/form-data; boundary=x', 'text/html', 'application/x-www-form-urlencoded', null]) assert.equal((await post({}, type)).status, 415, String(type));
  assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403);
});
