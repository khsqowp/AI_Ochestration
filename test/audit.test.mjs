import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, stat } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';

const dir = await mkdtemp(path.join(os.tmpdir(), 'finance-audit-'));
process.env.DATA_DIR = dir; process.env.JWT_SECRET = 'audit-test-secret-audit-test-secret-0123456789';
const { audit, setAuditSink, flushAudit } = await import('../src/audit.mjs');
const lines = async (file = 'audit.log') => (await readFile(path.join(dir, file), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));

test('writes JSON lines to the sink and data/audit.log (0600); unknown fields are dropped, never amounts or merchants', async () => {
  const out = []; setAuditSink((line) => out.push(line));
  audit('state_write', { userId: 'u1', revision: 3, entries: 10, delta: -2, amount: 5800, note: '스타벅스', token: 'eyJ.secret.sig', nested: { a: 1 } });
  await flushAudit();
  const [record] = await lines();
  assert.equal(record.event, 'state_write'); assert.equal(record.userId, 'u1'); assert.equal(record.revision, 3); assert.equal(record.delta, -2);
  assert.match(record.ts, /^\d{4}-\d{2}-\d{2}T/);
  for (const forbidden of ['amount', 'note', 'token', 'nested']) assert.equal(forbidden in record, false, forbidden);
  assert.equal(out.length, 1); assert.deepEqual(JSON.parse(out[0]), record);
  assert.equal((await stat(path.join(dir, 'audit.log'))).mode & 0o777, 0o600);
});

test('size rotation keeps at most N rotated files, newest first, every file 0600 and valid JSON lines', async () => {
  process.env.AUDIT_MAX_BYTES = '600'; process.env.AUDIT_KEEP = '3';
  try {
    setAuditSink(() => {});
    for (let i = 0; i < 60; i++) audit('download', { userId: 'u', importId: `import-${i}`, kind: 'original' });
    await flushAudit();
    const files = (await readdir(dir)).filter((f) => f.startsWith('audit.log')).sort();
    assert.deepEqual(files, ['audit.log', 'audit.log.1', 'audit.log.2', 'audit.log.3']);
    for (const f of files) { assert.equal((await stat(path.join(dir, f))).mode & 0o777, 0o600, f); assert.ok((await stat(path.join(dir, f))).size <= 700, f); await lines(f); }
    const newest = (await lines('audit.log')).at(-1); assert.equal(newest.importId, 'import-59');
    const rotated = (await lines('audit.log.1')); assert.ok(Number(rotated.at(-1).importId.split('-')[1]) < Number(newest.importId.split('-')[1]));
  } finally { delete process.env.AUDIT_MAX_BYTES; delete process.env.AUDIT_KEEP; }
});

test('a failing log file never throws into the caller', async () => {
  const saved = process.env.DATA_DIR; process.env.DATA_DIR = '/proc/definitely/not/writable';
  const errors = []; const original = console.error; console.error = (...a) => errors.push(a.join(' '));
  try { assert.doesNotThrow(() => audit('download', { userId: 'u' })); await flushAudit(); } finally { console.error = original; process.env.DATA_DIR = saved; }
  assert.ok(errors.length >= 1);
});
