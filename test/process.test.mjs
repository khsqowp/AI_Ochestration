import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';

const entry = path.resolve(import.meta.dirname, '../src/index.js');
async function launch(env = {}, preload) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'finance-proc-'));
  const args = [];
  if (preload) { const file = path.join(dir, 'preload.mjs'); await writeFile(file, preload); args.push('--import', file); }
  const child = spawn(process.execPath, [...args, entry], { env: { PATH: process.env.PATH, DATA_DIR: dir, PORT: '0', JWT_SECRET: 'p'.repeat(40), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
  const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
  const listening = async () => { for (let i = 0; i < 100 && !/"code":"listening"/.test(out); i++) await new Promise((r) => setTimeout(r, 50)); assert.match(out, /"code":"listening"/); };
  return { child, dir, exited, listening, out: () => out, err: () => err };
}

test('fails fast at startup without listening when JWT_SECRET is missing or short; reason only in the log, audited', async () => {
  for (const env of [{ JWT_SECRET: '' }, { JWT_SECRET: 'short' }]) {
    const p = await launch(env);
    const { code } = await p.exited;
    assert.equal(code, 1);
    assert.match(p.err(), /startup_config_problem/); assert.doesNotMatch(p.out(), /listening/);
    assert.match(await readFile(path.join(p.dir, 'audit.log'), 'utf8'), /startup_config_problem/);
  }
});

test('an unhandled rejection is logged and the process exits non-zero (container restarts it)', async () => {
  const p = await launch({}, 'setTimeout(() => Promise.reject(new Error("boom-rejection")), 300);');
  const { code } = await p.exited;
  assert.equal(code, 1); assert.match(p.err(), /unhandled_rejection/); assert.match(p.err(), /boom-rejection/);
});

test('an uncaught exception is logged and the process exits non-zero', async () => {
  const p = await launch({}, 'setTimeout(() => { throw new Error("boom-exception"); }, 300);');
  const { code } = await p.exited;
  assert.equal(code, 1); assert.match(p.err(), /uncaught_exception/);
});

test('SIGTERM shuts down gracefully with exit code 0', async () => {
  const p = await launch();
  await p.listening();
  p.child.kill('SIGTERM');
  const { code } = await p.exited;
  assert.equal(code, 0); assert.match(p.out(), /"code":"shutdown"/);
});
