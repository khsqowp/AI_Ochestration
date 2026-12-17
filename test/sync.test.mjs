import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULT_SALARY } from '../public/calculator.mjs';

const empty = () => ({ salary: DEFAULT_SALARY, transactions: [], monthlyExpenses: [], annualExpenses: [] });
const status = () => ({ textContent: '' });
const response = (body, statusCode = 200) => ({ status: statusCode, ok: statusCode >= 200 && statusCode < 300, json: async () => body });

// A controllable fake PUT response: resolves only when `resolve()` is called.
function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

test('isMeaningfullyEmpty checks all persisted records and salary', async () => {
  const sync = await import('../public/sync.mjs?empty-check');
  assert.equal(sync.isMeaningfullyEmpty(empty()), true);
  for (const key of ['transactions', 'monthlyExpenses', 'annualExpenses']) assert.equal(sync.isMeaningfullyEmpty({ ...empty(), [key]: [{}] }), false);
  assert.equal(sync.isMeaningfullyEmpty({ ...empty(), salary: 0 }), false);
});

test('syncOnLoad decision matrix', async () => {
  for (const authenticated of [false, true]) for (const serverEmpty of [false, true]) for (const localEmpty of [false, true]) {
    const sync = await import(`../public/sync.mjs?matrix-${authenticated}-${serverEmpty}-${localEmpty}`);
    let puts = 0;
    globalThis.fetch = async (_url, opts = {}) => opts.method === 'PUT' ? (puts++, response({})) : authenticated ? response(serverEmpty ? empty() : { ...empty(), salary: 3_000_000 }) : response({}, 401);
    const local = localEmpty ? empty() : { ...empty(), salary: 1_000_000 };
    const result = await sync.syncOnLoad(local, status());
    if (!authenticated || serverEmpty) assert.equal(puts, authenticated && !localEmpty ? 1 : 0);
    else assert.equal(result.salary, 3_000_000);
  }
});

test('queueSync sends a PUT immediately, with no debounce window, once ready', async () => {
  const sync = await import('../public/sync.mjs?immediate');
  let puts = [];
  globalThis.fetch = async (_url, opts = {}) => { if (opts.method === 'PUT') puts.push(JSON.parse(opts.body)); return response(opts.method === 'PUT' ? {} : empty(), opts.method === 'PUT' ? 200 : 401); };
  await sync.syncOnLoad(empty(), status());
  assert.equal(puts.length, 0);
  const edited = { ...empty(), salary: 1_000_000 };
  sync.queueSync(edited, status());
  // No setTimeout/debounce wait at all — the PUT must already have been issued
  // synchronously (fetch invoked) by the time queueSync returns control, modulo
  // microtask scheduling. Give only a microtask tick, never a timer.
  await Promise.resolve(); await Promise.resolve();
  assert.equal(puts.length, 1);
  assert.deepEqual(puts[0], edited);
});

test('queueSync is gated by ready: nothing is sent before syncOnLoad resolves', async () => {
  const sync = await import('../public/sync.mjs?ready-gate');
  let puts = 0;
  globalThis.fetch = async (_url, opts = {}) => { if (opts.method === 'PUT') puts++; return response({}, 401); };
  sync.queueSync({ ...empty(), salary: 1_000_000 }, status());
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(puts, 0, 'queueSync before syncOnLoad resolves must not push');
  await sync.syncOnLoad(empty(), status());
  sync.queueSync({ ...empty(), salary: 2_000_000 }, status());
  await Promise.resolve(); await Promise.resolve();
  assert.equal(puts, 1, 'queueSync after ready must push immediately');
});

test('rapid-fire queueSync calls while a send is in flight coalesce to the latest state, never overlapping', async () => {
  const sync = await import('../public/sync.mjs?coalesce');
  const puts = [];
  const pending = [];
  globalThis.fetch = async (_url, opts = {}) => {
    if (opts.method !== 'PUT') return response(empty(), 401);
    puts.push(JSON.parse(opts.body));
    const d = deferred();
    pending.push(d);
    await d.promise;
    return response({});
  };
  await sync.syncOnLoad(empty(), status());

  // Three edits fired back-to-back, synchronously, before the first PUT resolves.
  sync.queueSync({ ...empty(), salary: 1 }, status());
  sync.queueSync({ ...empty(), salary: 2 }, status());
  sync.queueSync({ ...empty(), salary: 3 }, status());
  await Promise.resolve(); await Promise.resolve();

  // Only one request should have gone out so far (the loop is serialized — it never
  // starts a second fetch before the first settles), and it must never be more than
  // one in flight at a time.
  assert.equal(puts.length, 1);
  assert.equal(pending.length, 1);

  pending[0].resolve();
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

  // Once the first settles, the loop sends exactly one more request carrying the
  // *latest* queued state (salary 3) — the intermediate salary:2 edit is coalesced
  // away rather than sent as a separate request.
  assert.equal(puts.length, 2);
  assert.equal(puts[1].salary, 3);

  pending[1].resolve();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(puts.length, 2, 'no further requests once nothing is dirty');
});

test('a stale, late-arriving response never overwrites the status set by a newer send', async () => {
  const sync = await import('../public/sync.mjs?stale-response');
  const puts = [];
  const pending = [];
  globalThis.fetch = async (_url, opts = {}) => {
    if (opts.method !== 'PUT') return response(empty(), 401);
    const body = JSON.parse(opts.body);
    puts.push(body);
    const d = deferred();
    pending.push({ body, ...d });
    await d.promise;
    return pending.find((p) => p.body === body).result;
  };
  const statusEl = status();
  await sync.syncOnLoad(empty(), statusEl);

  // First edit: its PUT starts and is in flight (not yet resolved).
  sync.queueSync({ ...empty(), salary: 10 }, statusEl);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(puts.length, 1);

  // Second edit queued while the first is still in flight.
  sync.queueSync({ ...empty(), salary: 20 }, statusEl);

  // Simulate pagehide: flushSync forces the latest (salary: 20) state out immediately
  // as its own request, rather than waiting for the first one to settle.
  const flushed = sync.flushSync();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(puts.length, 2);
  assert.equal(puts[1].salary, 20);

  // The newer request (salary: 20) resolves successfully first...
  pending[1].result = response({});
  pending[1].resolve();
  await flushed;
  assert.equal(statusEl.textContent, '계정과 동기화됩니다.');

  // ...then the OLDER request (salary: 10) finally resolves too, even as a failure.
  // Its response must be treated as stale and must NOT clobber the success status
  // already shown for the newer, superseding send.
  pending[0].result = response({}, 500);
  pending[0].resolve();
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(statusEl.textContent, '계정과 동기화됩니다.', 'stale response must not regress the UI status');
});

test('flushSync is a safe no-op once the only pending edit already went out (keepalive covers it)', async () => {
  const sync = await import('../public/sync.mjs?flush-noop');
  const puts = [];
  globalThis.fetch = async (_url, opts = {}) => { if (opts.method === 'PUT') puts.push(opts); return response(opts.method === 'PUT' ? {} : empty(), opts.method === 'PUT' ? 200 : 401); };
  await sync.syncOnLoad(empty(), status());
  sync.queueSync({ ...empty(), salary: 42 }, status());
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(puts.length, 1);
  assert.equal(puts[0].keepalive, true, 'every push must be keepalive so it survives unload');
  // The edit already went out and settled — nothing left dirty, nothing in flight —
  // so flushSync has nothing to do and must not issue a second request.
  assert.equal(await sync.flushSync(), false);
  assert.equal(puts.length, 1, 'flushSync must not re-send an edit that already went out');
});

test('flushSync before ready does nothing', async () => {
  const sync = await import('../public/sync.mjs?flush-not-ready');
  globalThis.fetch = async () => { throw new Error('must not fetch before ready'); };
  assert.equal(await sync.flushSync(), false);
});

test('loadDashboardState sets ready only on valid success', async () => {
  const sync = await import('../public/sync.mjs?dashboard-load');
  const dashboard = { ...empty(), salary: 987654 };
  const calls = [];
  globalThis.fetch = async (_url, opts = {}) => {
    calls.push(opts);
    return response(dashboard);
  };
  assert.deepEqual(await sync.loadDashboardState(), { status: 'ok', state: dashboard });
  assert.deepEqual(calls[0], { credentials: 'include' });
  sync.queueSync(dashboard, status());
  await Promise.resolve(); await Promise.resolve();
  assert.equal(calls.filter((opts) => opts.method === 'PUT').length, 1);

  for (const [name, result] of [
    ['unauthenticated', response({}, 401)],
    ['forbidden', response({}, 403)],
    ['error', response({}, 500)],
    ['error', null],
  ]) {
    const isolated = await import(`../public/sync.mjs?dashboard-${name}-${result?.status ?? 'network'}`);
    globalThis.fetch = async (_url, opts = {}) => {
      if (opts.method === 'PUT') throw new Error('queueSync must remain gated');
      if (result === null) throw new Error('network failure');
      return result;
    };
    const loaded = await isolated.loadDashboardState();
    assert.deepEqual(loaded, { status: name, state: null });
    isolated.queueSync(dashboard, status());
    await Promise.resolve(); await Promise.resolve();
  }
});
