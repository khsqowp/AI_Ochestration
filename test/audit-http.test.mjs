import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { startServer, cookieFor, fullState, entry } from './helpers.mjs';

const ctx = await startServer('finance-audithttp-');
test.after(ctx.close);
const { flushAudit } = await import('../src/audit.mjs');
const events = async () => { await flushAudit(); return (await readFile(path.join(ctx.dataDir, 'audit.log'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l)); };
const H = { 'sec-fetch-site': 'same-origin' };

test('auth failures, 403s, state writes, imports, downloads are audited with reason codes only', async () => {
  const C = cookieFor('audit-user');
  await fetch(`${ctx.base}/api/state`);                                             // no token
  await fetch(`${ctx.base}/api/state`, { headers: { cookie: 'orchestration_session=garbage.token.value' } });
  await fetch(`${ctx.base}/api/state`, { headers: { cookie: cookieFor('plain', 'USER') } });
  await fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { cookie: C, 'content-type': 'application/json', 'if-match': '"0"' }, body: '{}' }); // bad origin
  const put = await fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { ...H, cookie: C, 'content-type': 'application/json', 'if-match': '"0"' }, body: JSON.stringify(fullState([entry('a', { note: 'SECRET-MERCHANT', amount: 987654 })])) });
  assert.equal(put.status, 200);
  await fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { ...H, cookie: C, 'content-type': 'application/json', 'if-match': '"0"' }, body: JSON.stringify(fullState()) }); // stale
  const up = await fetch(`${ctx.base}/api/imports`, { method: 'POST', headers: { ...H, cookie: C, 'content-type': 'application/octet-stream', 'x-import-counts': '{"accepted":9,"duplicate":0,"invalid":0}' }, body: Buffer.from('date,merchant,amount\n2026-12-15,SECRET-MERCHANT,987654\n') });
  const { importId, sha256 } = await up.json();
  await fetch(`${ctx.base}/api/imports/${importId}/original.csv`, { headers: { cookie: C } });

  const all = await events();
  const by = (event) => all.filter((e) => e.event === event);
  assert.deepEqual(by('auth_failure').map((e) => e.reason), ['no-token', 'invalid-token']);
  assert.ok(by('forbidden').some((e) => e.reason === 'not-admin'));
  assert.ok(by('forbidden').some((e) => e.reason === 'no-origin-info'));
  const write = by('state_write')[0];
  assert.equal(write.userId, 'audit-user'); assert.equal(write.revision, 1); assert.equal(write.entries, 1); assert.equal(write.delta, 1);
  assert.ok(by('request_rejected').some((e) => e.status === 409 && e.reason === 'revision_conflict'));
  const imp = by('import_created')[0];
  assert.equal(imp.importId, importId); assert.equal(imp.sha256, sha256); assert.ok(imp.bytes > 0);
  assert.equal(imp.rows, 1, 'row count is computed from the file (header claimed 9)');
  assert.equal('accepted' in imp, false);
  assert.equal(by('download')[0].kind, 'original');
  const raw = await readFile(path.join(ctx.dataDir, 'audit.log'), 'utf8');
  for (const secret of ['SECRET-MERCHANT', '987654', 'garbage.token.value', 'orchestration_session']) assert.ok(!raw.includes(secret), `no ${secret} in audit log`);
});
