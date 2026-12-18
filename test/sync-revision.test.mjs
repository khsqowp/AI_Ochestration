import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SALARY } from '../public/calculator.mjs';

const tx = (id, amount = 100) => ({ id, amount, type: 'expense', date: '2026-12-01', categoryId: 'c', note: id });
const mk = (transactions, extra = {}) => ({ salary: DEFAULT_SALARY, monthlyExpenses: [], annualExpenses: [], categories: [], transactions, ...extra });
const status = () => ({ textContent: '' });
const res = (body, code = 200) => ({ status: code, ok: code >= 200 && code < 300, json: async () => body });
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

// 서버 흉내: revision과 상태를 들고 PUT/GET에 응답한다.
function fakeServer(initial, rev = 3) {
  const s = { state: initial, revision: rev, puts: [], putHeaders: [], failWith: null };
  globalThis.fetch = async (_url, opts = {}) => {
    if (opts.method === 'PUT') {
      s.puts.push(JSON.parse(opts.body)); s.putHeaders.push(opts.headers);
      if (s.failWith) { if (s.failWith === 'network') throw new Error('net'); return res(s.failWith.body ?? {}, s.failWith.status); }
      const sent = Number(String(opts.headers['If-Match']).replace(/"/g, ''));
      if (sent !== s.revision) return res({ code: 'revision_conflict', revision: s.revision }, 409);
      s.state = JSON.parse(opts.body); s.revision += 1;
      return res({ ...s.state, revision: s.revision });
    }
    return res({ ...s.state, revision: s.revision });
  };
  return s;
}

test('PUT sends If-Match with the server revision and tracks the new one', async () => {
  const srv = fakeServer(mk([tx('a')]));
  const sync = await import('../public/sync.mjs?rev-basic');
  await sync.syncOnLoad(mk([]), status());
  sync.queueSync(mk([tx('a'), tx('b')]), status()); await tick();
  assert.equal(srv.putHeaders[0]['If-Match'], '"3"');
  sync.queueSync(mk([tx('a'), tx('b'), tx('c')]), status()); await tick();
  assert.equal(srv.putHeaders[1]['If-Match'], '"4"');
});

test('409 conflict: refetch, merge by rule, push merged, hand merged state to the UI', async () => {
  const srv = fakeServer(mk([tx('a')]));
  const sync = await import('../public/sync.mjs?rev-merge');
  let merged = null; sync.setMergeHandler((s) => { merged = s; });
  await sync.syncOnLoad(mk([]), status());
  srv.state = mk([tx('a'), tx('s1')]); srv.revision = 9; // another device saved
  sync.queueSync(mk([tx('a'), tx('mine')]), status()); await tick();
  assert.deepEqual(merged.transactions.map((t) => t.id).sort(), ['a', 'mine', 's1']);
  assert.deepEqual(srv.state.transactions.map((t) => t.id).sort(), ['a', 'mine', 's1']);
  assert.equal(srv.revision, 10);
});

test('unmergeable conflict never overwrites, shows a conflict, and stops syncing', async () => {
  const srv = fakeServer(mk([tx('a', 1)]));
  const sync = await import('../public/sync.mjs?rev-conflict');
  const problems = []; sync.onProblem((p) => problems.push(p));
  await sync.syncOnLoad(mk([]), status());
  srv.state = mk([tx('a', 2)]); srv.revision = 9;
  const before = JSON.stringify(srv.state);
  sync.queueSync(mk([tx('a', 3)]), status()); await tick();
  assert.equal(JSON.stringify(srv.state), before);
  assert.equal(srv.revision, 9);
  assert.equal(problems.at(-1).kind, 'conflict');
  const putsBefore = srv.puts.length;
  sync.queueSync(mk([tx('a', 4)]), status()); await tick();
  assert.equal(srv.puts.length, putsBefore, 'blocked until reload');
});

test('save failures surface as a problem with retry and clear on success', async () => {
  for (const failure of ['network', { status: 500 }, { status: 413, body: { error: 'x' } }, { status: 401 }]) {
    const srv = fakeServer(mk([]));
    const sync = await import(`../public/sync.mjs?rev-fail-${JSON.stringify(failure)}`);
    const problems = []; sync.onProblem((p) => problems.push(p));
    await sync.syncOnLoad(mk([]), status());
    srv.failWith = failure;
    sync.queueSync(mk([tx('a')]), status()); await tick();
    assert.equal(problems.at(-1)?.kind, 'save-failed', JSON.stringify(failure));
    assert.match(problems.at(-1).message, /저장 실패/);
    srv.failWith = null;
    sync.retrySync(); await tick();
    assert.equal(problems.at(-1), null, 'cleared after a successful retry');
    assert.equal(srv.state.transactions.length, 1);
  }
});

test('shrink confirmation required is reported, not retried in a loop', async () => {
  const srv = fakeServer(mk([]));
  const sync = await import('../public/sync.mjs?rev-shrink');
  const problems = []; sync.onProblem((p) => problems.push(p));
  await sync.syncOnLoad(mk([]), status());
  srv.failWith = { status: 409, body: { code: 'shrink_confirmation_required', revision: 3 } };
  sync.queueSync(mk([]), status()); await tick();
  assert.equal(srv.puts.length, 1);
  assert.equal(problems.at(-1).kind, 'save-failed');
});
