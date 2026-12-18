import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readdir, stat, utimes, writeFile, chmod } from 'node:fs/promises';
import path from 'node:path';
import { startServer, cookieFor, fullState, entry } from './helpers.mjs';

const ctx = await startServer('finance-store-');
test.after(ctx.close);
const store = await import('../src/imports-store.mjs');
const { audit, setAuditSink, flushAudit } = await import('../src/audit.mjs');
const H = { 'sec-fetch-site': 'same-origin' };
const upload = (user, body = 'a,b\n1,2\n', headers = {}) => fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { ...H, cookie: cookieFor(user), 'content-type': 'application/octet-stream', ...headers }, body: Buffer.from(body) });
const base = (user) => path.join(ctx.dataDir, 'imports', user);

test('failure after writing leaves no partial or temp directory behind and no import is visible', async () => {
  const user = 'atomic-user';
  await assert.rejects(store.createImport(user, { buffer: Buffer.from('a,b\n1,2\n'), filename: 'x.csv', encoding: 'utf-8', beforeRename: () => { throw Object.assign(new Error('boom'), { code: 'EIO' }); } }), /boom/);
  assert.deepEqual(await readdir(base(user)), []);
  assert.deepEqual(await store.listImports(user), []);
  const ok = await store.createImport(user, { buffer: Buffer.from('a,b\n1,2\n'), filename: 'x.csv', encoding: 'utf-8' });
  assert.deepEqual((await readdir(base(user))).sort(), [ok.meta.importId]);
  assert.deepEqual((await readdir(path.join(base(user), ok.meta.importId))).sort(), ['meta.json', 'original.csv']);
});

test('a failure never removes someone else\'s temp dir or finished imports', async () => {
  const user = 'atomic-user-2';
  const first = await store.createImport(user, { buffer: Buffer.from('a\n1\n'), filename: 'a.csv', encoding: 'utf-8' });
  const foreign = path.join(base(user), '.tmp-foreign'); await mkdir(foreign);
  await assert.rejects(store.createImport(user, { buffer: Buffer.from('b\n2\n'), filename: 'b.csv', encoding: 'utf-8', beforeRename: () => { throw new Error('x'); } }));
  const names = await readdir(base(user));
  assert.ok(names.includes('.tmp-foreign') && names.includes(first.meta.importId) && names.length === 2);
});

test('quota counts derived files, temp dirs and orphans, not just meta bytes', async () => {
  process.env.IMPORT_MAX_BYTES = '1000';
  try {
    const user = 'quota-bytes';
    await mkdir(path.join(base(user), '.tmp-leftover'), { recursive: true });
    await writeFile(path.join(base(user), '.tmp-leftover', 'big'), Buffer.alloc(900));
    const res = await upload(user, 'x'.repeat(200));
    assert.equal(res.status, 413); assert.equal((await res.json()).code, 'quota_exceeded');
    const roomy = 'quota-ok';
    assert.equal((await upload(roomy, 'a,b\n1,2\n')).status, 201);
    const { importId } = (await store.listImports(roomy))[0];
    await writeFile(path.join(base(roomy), importId, 'current.csv'), Buffer.alloc(995));
    assert.equal((await upload(roomy, 'a,b\n3,4\n')).status, 413, 'derived file bytes count');
    process.env.IMPORT_MAX_COUNT = '2';
    const crowded = 'quota-count';
    await mkdir(path.join(base(crowded), 'orphan-dir-1'), { recursive: true }); await mkdir(path.join(base(crowded), 'orphan-dir-2'));
    assert.equal((await upload(crowded)).status, 413, 'orphan directories count toward the file limit');
  } finally { delete process.env.IMPORT_MAX_BYTES; delete process.env.IMPORT_MAX_COUNT; }
});

test('row counts come from the file; the x-import-counts header is advisory', async () => {
  const res = await upload('count-user', 'h1,h2\r\n1,2\r\n"a\nb",3\r\n\r\n', { 'x-import-counts': JSON.stringify({ accepted: 999, duplicate: 0, invalid: 0 }) });
  assert.equal(res.status, 201);
  const body = await res.json(); assert.equal(body.rows, 2);
  assert.equal(store.countCsvRows(Buffer.from('')), 0); assert.equal(store.countCsvRows(Buffer.from('only header')), 0);
  assert.equal(store.countCsvRows(Buffer.from('﻿h\n1\n2')), 2);
  assert.equal(store.countCsvRows(Buffer.from([0xb3, 0xaf, 0x0a, 0x81, 0x41, 0x0a])), 1, 'CP949 bytes do not confuse the counter');
});

test('route kind lookup ignores Object.prototype names', async () => {
  const { importId } = await (await upload('kind-user')).json();
  for (const kind of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'original']) {
    const res = await fetch(`${ctx.base}/api/imports/${importId}/${kind}`, { headers: { cookie: cookieFor('kind-user') } });
    assert.equal(res.status, 404, kind); assert.equal((await res.json()).code, 'not_found');
  }
});

test('typed upload errors: 415 not text, 400 empty, 413 oversize with a clear code', async () => {
  const bad = await upload('err-user', '\u0000\u0001binary'); assert.equal(bad.status, 415); assert.equal((await bad.json()).code, 'not_text');
  const empty = await fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { ...H, cookie: cookieFor('err-user'), 'content-type': 'text/csv' } });
  assert.equal(empty.status, 400); assert.equal((await empty.json()).code, 'empty_file');
  const big = await fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { ...H, cookie: cookieFor('err-user'), 'content-type': 'text/csv' }, body: Buffer.alloc(5 * 1024 * 1024 + 5, 0x61) });
  assert.equal(big.status, 413); assert.match((await big.json()).error, /5MB/);
});

test('orphan report lists unreferenced import dirs older than 24h and stale temp dirs, deletes nothing', async () => {
  const user = 'orphan-user';
  const keep = await store.createImport(user, { buffer: Buffer.from('a\n1\n'), filename: 'k.csv', encoding: 'utf-8' });
  const orphan = await store.createImport(user, { buffer: Buffer.from('b\n2\n'), filename: 'o.csv', encoding: 'utf-8' });
  const fresh = await store.createImport(user, { buffer: Buffer.from('c\n3\n'), filename: 'f.csv', encoding: 'utf-8' });
  const stale = path.join(base(user), '.tmp-stale'); await mkdir(stale);
  const old = new Date(Date.now() - 48 * 3600 * 1000);
  for (const dir of [path.join(base(user), keep.meta.importId), path.join(base(user), orphan.meta.importId), stale]) await utimes(dir, old, old);
  const put = await fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { ...H, cookie: cookieFor(user), 'content-type': 'application/json', 'if-match': '"0"' }, body: JSON.stringify(fullState([entry('t1', { importId: keep.meta.importId })])) });
  assert.equal(put.status, 200);
  const lines = []; setAuditSink((l) => lines.push(l));
  const report = (await store.reportOrphanImports()).find((r) => r.userId === user);
  await flushAudit();
  assert.deepEqual(report.orphans.sort(), [orphan.meta.importId, '.tmp-stale'].sort());
  assert.ok(!report.orphans.includes(fresh.meta.importId), 'recent uploads are not orphans yet');
  assert.ok(lines.some((l) => JSON.parse(l).event === 'orphan_imports' && JSON.parse(l).count === 2));
  assert.equal((await readdir(base(user))).length, 4, 'nothing was deleted');
});
