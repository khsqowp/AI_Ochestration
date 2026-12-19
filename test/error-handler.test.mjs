import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod } from 'node:fs/promises';
import { startServer, cookieFor, fullState } from './helpers.mjs';
import { errorHandler } from '../src/error-handler.mjs';

const ctx = await startServer('finance-errors-');
test.after(ctx.close);
const C = cookieFor('err-user');
const H = { 'sec-fetch-site': 'same-origin' };

test('unknown /api path is a JSON 404 without internals', async () => {
  const res = await fetch(`${ctx.base}/api/nope`, { headers: { cookie: C } });
  assert.equal(res.status, 404); assert.match(res.headers.get('content-type'), /json/);
  assert.deepEqual(await res.json(), { error: '찾을 수 없습니다.', code: 'not_found' });
});

test('malformed JSON is 400 bad_json; unsupported charset 415; oversize 413 — all JSON, no stack', async () => {
  const put = (body, type = 'application/json') => fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { ...H, cookie: C, 'content-type': type, 'if-match': '"0"' }, body });
  const bad = await put('{"salary": 1,'); assert.equal(bad.status, 400);
  const body = await bad.json(); assert.equal(body.code, 'bad_json'); assert.doesNotMatch(JSON.stringify(body), /SyntaxError|at |node_modules/);
  const charset = await put('{}', 'application/json; charset=klingon'); assert.equal(charset.status, 415);
  const huge = await put(`{"pad":"${'x'.repeat(11 * 1024 * 1024)}"}`); assert.equal(huge.status, 413);
  assert.equal((await huge.json()).code, 'payload_too_large');
});

test('unexpected failure: 500 with a correlation id, details only in the server log', async () => {
  await chmod(ctx.dataDir, 0o500); // 쓰기 불가 -> 저장 중 EACCES
  const logs = []; const original = console.error; console.error = (...a) => logs.push(a.join(' '));
  let res, body;
  try {
    res = await fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { ...H, cookie: cookieFor('eacces-user'), 'content-type': 'application/json', 'if-match': '"0"' }, body: JSON.stringify(fullState()) });
    body = await res.json();
  } finally { console.error = original; await chmod(ctx.dataDir, 0o700); }
  assert.equal(res.status, 500);
  assert.deepEqual(Object.keys(body).sort(), ['code', 'error', 'requestId']);
  assert.equal(body.error, '서버 오류');
  assert.doesNotMatch(JSON.stringify(body), /EACCES|\/tmp|finance-errors|\.json/);
  const line = logs.find((l) => l.includes(body.requestId));
  assert.ok(line, 'correlation id is in the log'); assert.match(line, /EACCES/);
});

test('errorHandler ignores already-sent responses and never leaks the error object', () => {
  let sent = false; const res = { headersSent: true, status() { sent = true; return this; }, json() { sent = true; } };
  errorHandler(new Error('x'), { path: '/x', method: 'GET' }, res, () => {});
  assert.equal(sent, false);
});
