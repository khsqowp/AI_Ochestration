import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, readdir, stat, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startServer, cookieFor, fullState, entry } from './helpers.mjs';

const ctx = await startServer('finance-perm-');
test.after(ctx.close);
const { hardenDataPermissions } = await import('../src/permissions.mjs');
const C = cookieFor('perm-user');
const mode = async (p) => (await stat(p)).mode & 0o777;
const walk = async (dir) => { const out = []; for (const e of await readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); out.push([p, e.isDirectory()]); if (e.isDirectory()) out.push(...await walk(p)); } return out; };

test('everything the server writes is 0600 files / 0700 directories', async () => {
  const up = await fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', cookie: C, 'content-type': 'application/octet-stream', 'x-import-counts': '{"accepted":1,"duplicate":0,"invalid":0}' }, body: Buffer.from('date,merchant,amount\n2026-12-15,a,100\n') });
  const { importId } = await up.json();
  const put = async (txs, rev) => fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', cookie: C, 'content-type': 'application/json', 'if-match': `"${rev}"` }, body: JSON.stringify(fullState(txs)) });
  await put([entry('a', { importId })], 0); await put([entry('a', { importId, amount: 9 })], 1);
  const all = await walk(ctx.dataDir);
  assert.ok(all.length > 8, 'state, bak, import dirs and derived files exist');
  for (const [p, isDir] of all) assert.equal(await mode(p), isDir ? 0o700 : 0o600, p);
  assert.equal(await mode(ctx.dataDir), 0o700);
});

test('startup sweep tightens loose modes, is idempotent and never follows symlinks', async () => {
  const dir = path.join(ctx.dataDir, 'imports', 'old-user', '11111111-1111-4111-8111-111111111111');
  await mkdir(dir, { recursive: true, mode: 0o755 });
  const loose = [path.join(ctx.dataDir, 'legacy.json'), path.join(ctx.dataDir, 'legacy.json.bak'), path.join(ctx.dataDir, 'x.json.123.tmp'), path.join(dir, 'original.csv')];
  for (const f of loose) { await writeFile(f, 'x'); await chmod(f, 0o644); }
  await chmod(dir, 0o755); await chmod(path.join(ctx.dataDir, 'imports'), 0o755);
  const outside = path.join(ctx.dataDir, '..', 'outside-target.txt'); await writeFile(outside, 'x'); await chmod(outside, 0o644);
  await symlink(outside, path.join(ctx.dataDir, 'link.json'));
  const first = await hardenDataPermissions(ctx.dataDir);
  assert.ok(first.changed >= 5);
  for (const f of loose) assert.equal(await mode(f), 0o600, f);
  assert.equal(await mode(dir), 0o700); assert.equal(await mode(path.join(ctx.dataDir, 'imports')), 0o700);
  assert.equal(await mode(outside), 0o644, 'symlink target untouched');
  assert.equal((await hardenDataPermissions(ctx.dataDir)).changed, 0, 'idempotent');
  assert.deepEqual(await hardenDataPermissions(path.join(ctx.dataDir, 'does-not-exist')), { changed: 0 });
});
