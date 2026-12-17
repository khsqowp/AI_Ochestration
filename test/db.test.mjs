import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';

test('db reads absent state and atomically handles concurrent replacement writes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'finance-db-'));
  process.env.DATA_DIR = dir;
  const db = await import(`../src/db.mjs?dir=${encodeURIComponent(dir)}`);
  try {
    assert.equal(await db.readState('user-1'), null);
    const first = { revision: 1, payload: 'x'.repeat(10000) };
    await db.writeState('user-1', first); assert.deepEqual(await db.readState('user-1'), first);
    const writes = Array.from({ length: 20 }, (_, revision) => db.writeState('user-1', { revision, payload: 'y'.repeat(10000) }));
    await Promise.all(writes);
    const final = await db.readState('user-1');
    assert.ok(final.revision >= 0 && final.revision < 20); assert.equal(final.payload.length, 10000);
    assert.deepEqual(JSON.parse(await readFile(path.join(dir, 'user-1.json'), 'utf8')), final);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
