import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { startServer, cookieFor, fullState, entry } from './helpers.mjs';

const ctx = await startServer('finance-derived-');
test.after(ctx.close);
const { runExclusive } = await import('../src/db.mjs');
const store = await import('../src/imports-store.mjs');
const USER = 'derived-user', C = cookieFor(USER);
const dirOf = (id) => path.join(ctx.dataDir, 'imports', USER, id);
const upload = async (body = 'date,merchant,amount\n2026-12-15,a,5800\n') => (await (await fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', cookie: C, 'content-type': 'application/octet-stream', 'x-filename': 'a.csv', 'x-import-counts': JSON.stringify({ accepted: 1, duplicate: 0, invalid: 0 }) }, body })).json()).importId;
const rev = async () => (await (await fetch(`${ctx.base}/api/state`, { headers: { cookie: C } })).json()).revision;
const put = async (txs) => fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', cookie: C, 'content-type': 'application/json', 'if-match': `"${await rev()}"` }, body: JSON.stringify(fullState(txs)) });
const tx = (id, importId, o = {}) => entry(id, { importId, ...o });
const exists = (p) => stat(p).then(() => true, () => false);

test('derived CSV failure: state stays committed, response warns, failure is logged and retried on next GET/PUT/sweep', async () => {
  const importId = await upload();
  const dir = dirOf(importId);
  assert.equal((await put([tx('t1', importId)])).status, 200);
  await rm(path.join(dir, 'current.csv'));
  await mkdir(path.join(dir, 'current.csv')); // 주입된 실패: 파일이 와야 할 자리에 디렉터리
  const logged = []; const original = console.error; console.error = (...a) => logged.push(a.join(' '));
  let res;
  try { res = await put([tx('t1', importId, { amount: 7000 })]); } finally { console.error = original; }
  assert.equal(res.status, 200, 'state save is not blocked');
  const body = await res.json();
  assert.equal(body.transactions[0].amount, 7000);
  assert.deepEqual(body.warnings.map((w) => [w.code, w.importIds]), [['derived_files_failed', [importId]]]);
  assert.ok(logged.some((l) => l.includes(importId) && l.includes('derived_files_failed')), 'failure logged with details');
  assert.ok(!logged.join('').includes('7000'), 'no amounts in logs');
  assert.equal(await exists(path.join(dir, 'dirty.json')), true);
  assert.equal((await (await fetch(`${ctx.base}/api/state`, { headers: { cookie: C } })).json()).transactions[0].amount, 7000);

  await rm(path.join(dir, 'current.csv'), { recursive: true });
  await fetch(`${ctx.base}/api/imports`, { headers: { cookie: C } }); // GET이 재생성을 트리거
  assert.ok((await readFile(path.join(dir, 'current.csv'), 'utf8')).includes('7000'), 'converged');
  assert.equal(await exists(path.join(dir, 'dirty.json')), false);
});

test('startup sweep regenerates dirty imports', async () => {
  const importId = await upload();
  const dir = dirOf(importId);
  await put([tx('s1', importId)]);
  await rm(path.join(dir, 'current.csv'));
  await mkdir(path.join(dir, 'current.csv'));
  const original = console.error; console.error = () => {};
  try { await put([tx('s1', importId, { amount: 9100 })]); } finally { console.error = original; }
  await rm(path.join(dir, 'current.csv'), { recursive: true });
  const report = await store.sweepDirtyImports();
  assert.ok(report.regenerated >= 1);
  assert.ok((await readFile(path.join(dir, 'current.csv'), 'utf8')).includes('9100'));
});

test('stripUnknownImportIds waits for the per-user imports lock (same lock as uploads)', async () => {
  let release; const held = runExclusive(`imports:${USER}`, () => new Promise((r) => { release = r; }));
  let done = false;
  const pending = store.stripUnknownImportIds(USER, fullState([tx('x', '11111111-1111-4111-8111-111111111111')])).then((s) => { done = true; return s; });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(done, false, 'blocked while an upload holds the lock');
  release(); await held;
  assert.equal((await pending).transactions[0].importId, undefined);
});

test('generated CSVs start with a UTF-8 BOM (bytes); the original download is untouched', async () => {
  const eucKr = Buffer.concat([Buffer.from([0xb3, 0xaf, 0xc2, 0xa5, 0x2c, 0xbb, 0xf3, 0xc8, 0xa3, 0x2c, 0xb1, 0xdd, 0xbe, 0xd7, 0x0a]), Buffer.from('2026-12-15,cafe,5800\n')]);
  const importId = await upload(eucKr);
  await put([tx('b1', importId), tx('b2', importId, { amount: 100 })]);
  await put([tx('b2', importId, { amount: 100 })]);
  for (const name of ['current', 'deleted']) {
    const res = await fetch(`${ctx.base}/api/imports/${importId}/${name}.csv`, { headers: { cookie: C } });
    assert.equal(res.status, 200);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${name}.csv BOM`);
    assert.notDeepEqual([...bytes.subarray(3, 6)], [0xef, 0xbb, 0xbf], 'no double BOM');
  }
  const original = Buffer.from(await (await fetch(`${ctx.base}/api/imports/${importId}/original.csv`, { headers: { cookie: C } })).arrayBuffer());
  assert.deepEqual(original, eucKr, 'original bytes identical, no BOM injected');
});

test('deleted log records the LAST value before deletion, not the baseline', async () => {
  const importId = await upload();
  await put([tx('d1', importId, { amount: 5800 })]);
  await put([tx('d1', importId, { amount: 7777 })]);
  await put([]);
  const deleted = await readFile(path.join(dirOf(importId), 'deleted.csv'), 'utf8');
  assert.match(deleted, /7777/); assert.doesNotMatch(deleted, /5800/);
});
