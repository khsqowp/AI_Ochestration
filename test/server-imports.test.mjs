import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const secret = 'imports-test-secret-imports-test-secret-0123';
process.env.JWT_SECRET = secret;
process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), 'finance-imports-'));
const { createApp } = await import('../src/app.mjs');
const { toCsv } = await import('../src/csv.mjs');
const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
test.after(() => new Promise((resolve) => server.close(resolve)));
const base = `http://127.0.0.1:${server.address().port}`;
const cookie = (sub, role = 'ADMIN') => `orchestration_session=${jwt.sign({ sub, role }, secret, { expiresIn: '1h' })}`;
const ADMIN = cookie('user-a'); const OTHER = cookie('user-b');
const upload = (bytes, { cookie: c = ADMIN, counts = { accepted: 2, duplicate: 0, invalid: 0 }, name = '카드.csv' } = {}) => fetch(`${base}/api/imports`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', cookie: c, 'content-type': 'application/octet-stream', 'x-filename': encodeURIComponent(name), 'x-import-counts': JSON.stringify(counts) }, body: bytes });
const revisionOf = async (c) => (await (await fetch(`${base}/api/state`, { headers: { cookie: c } })).json()).revision;
const putState = async (state, c = ADMIN, revision) => fetch(`${base}/api/state`, { method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', cookie: c, 'content-type': 'application/json', 'if-match': `"${revision ?? await revisionOf(c)}"` }, body: JSON.stringify(state) });
const get = (p, c = ADMIN) => fetch(`${base}${p}`, { headers: c ? { cookie: c } : {} });
const dirOf = (userId, id) => path.join(process.env.DATA_DIR, 'imports', userId, id);
const stateWith = (txs, extra = {}) => ({ salary: 2500000, monthlyExpenses: [], annualExpenses: [], categories: [{ id: 'expense-food', name: '식비', kind: 'expense' }, { id: 'expense-shopping', name: '쇼핑', kind: 'expense' }], transactions: txs, ...extra });
const tx = (id, importId, o = {}) => ({ id, importId, date: '2026-12-15', type: 'expense', amount: 5800, categoryId: 'expense-food', note: '=HYPERLINK("x")', ...o });

// cp949 bytes for "날짜,상호,금액\n" + ascii row
const eucKr = Buffer.concat([Buffer.from([0xb3, 0xaf, 0xc2, 0xa5, 0x2c, 0xbb, 0xf3, 0xc8, 0xa3, 0x2c, 0xb1, 0xdd, 0xbe, 0xd7, 0x0a]), Buffer.from('2026-12-15,cafe,5800\n')]);

test('original is stored byte-identical, 0600, immutable; duplicates reported and both kept', async () => {
  const res = await upload(eucKr);
  assert.equal(res.status, 201);
  const body = await res.json();
  const file = path.join(dirOf('user-a', body.importId), 'original.csv');
  assert.deepEqual(await readFile(file), eucKr);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  const meta = JSON.parse(await readFile(path.join(dirOf('user-a', body.importId), 'meta.json'), 'utf8'));
  assert.equal(meta.sha256, crypto.createHash('sha256').update(eucKr).digest('hex'));
  assert.equal(meta.encoding, 'euc-kr'); assert.equal(meta.filename, '카드.csv'); assert.equal(meta.counts.rows, 1, 'counted from the file'); assert.equal(meta.clientCounts.accepted, 2, 'header kept as advisory only');
  const again = await (await upload(eucKr)).json();
  assert.deepEqual(again.duplicateOf, [body.importId]);
  assert.notEqual(again.importId, body.importId);
  assert.deepEqual(await readFile(file), eucKr);
  const list = await (await get('/api/imports')).json();
  assert.equal(list.imports.length >= 2, true);
});

test('rejects binary, empty, bad counts and oversize bodies; filename never used as a path', async () => {
  assert.equal((await upload(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01]))).status, 415);
  assert.equal((await upload(Buffer.alloc(0))).status, 400);
  const advisory = await upload('a,b\n1,2\n3,4\n', { counts: { accepted: -1, duplicate: 0, invalid: 0 } });
  assert.equal(advisory.status, 201, 'bad advisory header is ignored, not trusted and not fatal');
  assert.equal(JSON.parse(await readFile(path.join(dirOf('user-a', (await advisory.json()).importId), 'meta.json'), 'utf8')).clientCounts, null);
  assert.equal((await upload(Buffer.alloc(5 * 1024 * 1024 + 10, 0x61))).status, 413);
  const res = await upload('a,b\n1,2\n', { name: '../../etc/passwd' });
  assert.equal(res.status, 201);
  const { importId } = await res.json();
  assert.deepEqual((await readdir(dirOf('user-a', importId))).sort(), ['meta.json', 'original.csv']);
  const meta = JSON.parse(await readFile(path.join(dirOf('user-a', importId), 'meta.json'), 'utf8'));
  assert.equal(meta.filename.includes('/'), false);
});

test('quota error is clear (413)', async () => {
  process.env.IMPORT_MAX_COUNT = '1';
  try {
    const res = await upload('x,y\n1,2\n', { cookie: cookie('quota-user') });
    assert.equal(res.status, 201);
    const second = await upload('x,y\n3,4\n', { cookie: cookie('quota-user') });
    assert.equal(second.status, 413);
    assert.match((await second.json()).error, /초과/);
  } finally { delete process.env.IMPORT_MAX_COUNT; }
});

test('downloads: headers, traversal rejected, other user gets 404, roles enforced', async () => {
  const { importId } = await (await upload('a,b\n1,2\n')).json();
  const ok = await get(`/api/imports/${importId}/original.csv`);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-disposition'), /^attachment; filename="import-[0-9a-f]{8}-original\.csv"$/);
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(ok.headers.get('cache-control'), 'private, no-store');
  for (const id of ['../x', '..%2f..%2fetc', '%2e%2e', 'a'.repeat(300), 'not-a-uuid', '00000000-0000-0000-0000-000000000000']) {
    assert.equal((await get(`/api/imports/${id}/original.csv`)).status, 404, id);
  }
  assert.equal((await get(`/api/imports/${importId}/original.csv`, OTHER)).status, 404);
  assert.equal((await get(`/api/imports/${importId}/original.csv`, null)).status, 401);
  assert.equal((await get(`/api/imports/${importId}/original.csv`, cookie('user-a', 'USER'))).status, 403);
  assert.equal((await get(`/api/imports/${importId}/secret.txt`)).status, 404);
  assert.equal((await get(`/api/imports/${importId}/current.csv`)).status, 404);
});

test('current.csv / deleted.csv regenerate after edit, recategorize, delete; original untouched; unknown importId stripped', async () => {
  const bytes = Buffer.from('date,merchant,amount\n2026-12-15,a,5800\n');
  const { importId } = await (await upload(bytes)).json();
  const original = path.join(dirOf('user-a', importId), 'original.csv');
  await putState(stateWith([tx('t1', importId), tx('t2', importId, { amount: 7000, note: 'b' })]));
  const read = async (n) => (await readFile(path.join(dirOf('user-a', importId), n), 'utf8'));
  let current = await read('current.csv');
  assert.ok(current.startsWith('﻿날짜,시간,상호,금액,카테고리,더치페이(분담인원),메모,고유ID,수정여부\r\n'));
  assert.ok(current.includes(`"'=HYPERLINK(""x"")"`), 'formula guarded and quoted');
  assert.equal((current.match(/,N\r\n/g) || []).length, 2);
  await putState(stateWith([tx('t1', importId, { categoryId: 'expense-shopping', splitCount: 2 }), tx('t2', importId, { amount: 7000, note: 'b' })]));
  current = await read('current.csv');
  assert.ok(/쇼핑,2,,,Y\r\n/.test(current)); assert.equal((current.match(/,N\r\n/g) || []).length, 1);
  await putState(stateWith([tx('t2', importId, { amount: 7000, note: 'b' })]));
  const deleted = await read('deleted.csv');
  assert.match(deleted, /삭제일시/); assert.match(deleted, /5800/);
  const stamp = deleted.match(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/)[0];
  await putState(stateWith([tx('t2', importId, { amount: 7000, note: 'c' })]));
  assert.ok((await read('deleted.csv')).includes(stamp), 'deletedAt stable');
  assert.deepEqual(await readFile(original), bytes);
  const cur = await get(`/api/imports/${importId}/current.csv`);
  assert.equal(cur.status, 200);
  const stripped = await (await putState(stateWith([tx('t9', '11111111-1111-4111-8111-111111111111')]))).json();
  assert.equal(stripped.transactions[0].importId, undefined);
});

test('concurrent PUTs leave valid derived files and state', async () => {
  const { importId } = await (await upload('d,m,a\n')).json();
  const revision = await revisionOf(ADMIN);
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => putState(stateWith([tx('t1', importId, { amount: 1000 + i })]), ADMIN, revision)));
  assert.equal(results.filter((r) => r.status === 200).length, 1, 'exactly one writer wins the revision');
  assert.equal(results.filter((r) => r.status === 409).length, 19);
  const state = await (await get('/api/state')).json();
  assert.equal(state.transactions.length, 1);
  const current = await readFile(path.join(dirOf('user-a', importId), 'current.csv'), 'utf8');
  assert.ok(current.includes(String(state.transactions[0].amount)));
  JSON.parse(await readFile(path.join(dirOf('user-a', importId), 'deleted.json'), 'utf8'));
});

test('csv formula injection and quoting', () => {
  const out = toCsv([['=1+1', '+1', '-1', '@x', '\tx', '\rx', 'a,b', 'q"q', 'l\nl', 5800, null]]);
  assert.equal(out, "﻿'=1+1,'+1,'-1,'@x,'\tx,\"'\rx\",\"a,b\",\"q\"\"q\",\"l\nl\",5800,\r\n");
});

test('valid CP949 with extended hangul (pairs Node\'s fatal euc-kr decoder rejects) is accepted; broken bytes are 415', async () => {
  // 0x818e = '갂' 계열 확장 완성형(UHC) — KS X 1001 밖이라 TextDecoder('euc-kr', {fatal}) 이 던지는 실제 유효 바이트.
  const real = Buffer.concat([Buffer.from('a,b\n'), Buffer.from([0x81, 0x8e, 0x81, 0xa1, 0x8c, 0x63]), Buffer.from(',100\n')]);
  const res = await upload(real);
  assert.equal(res.status, 201);
  const { importId } = await res.json();
  assert.equal(JSON.parse(await readFile(path.join(dirOf('user-a', importId), 'meta.json'), 'utf8')).encoding, 'euc-kr');
  assert.deepEqual(await readFile(path.join(dirOf('user-a', importId), 'original.csv')), real, 'bytes stored exactly');
  for (const bad of [[0x41, 0xff, 0x42], [0x41, 0x81], [0x41, 0x81, 0x20], [0x80, 0x41]]) assert.equal((await upload(Buffer.from(bad))).status, 415, bad.join(','));
});
