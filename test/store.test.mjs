import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../public/test/lib/store.mjs';

const identity = (state) => ({ ...state, transactions: [...state.transactions] });
const initial = { transactions: [] };

test('updates sanitize state and sync once; failures preserve state', () => {
  const calls = [];
  const store = createStore({ initial, sanitize: identity, statusEl: 'status', sync: (...args) => calls.push(args) });
  const failure = { ok: false, reason: 'no' };
  assert.equal(store.update(() => failure), failure);
  assert.deepEqual(store.get(), initial);
  assert.equal(calls.length, 0);
  const result = store.update(() => ({ ok: true, state: { transactions: [1] } }));
  assert.deepEqual(result.state, { transactions: [1] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], result.state);
  assert.equal(calls[0][1], 'status');
});

test('subscribers run synchronously in order and can unsubscribe', () => {
  const seen = [];
  const store = createStore({ initial, sanitize: identity, sync() {} });
  store.subscribe((next, prev) => seen.push(['a', next, prev]));
  const unsubscribe = store.subscribe((next) => seen.push(['b', next]));
  unsubscribe();
  store.update((state) => ({ ...state, transactions: [2] }));
  assert.deepEqual(seen.map(([name]) => name), ['a']);
  assert.deepEqual(seen[0][2], initial);
});

test('plain state return is treated as successful update', () => {
  const store = createStore({ initial, sanitize: identity, sync() {} });
  const result = store.update(() => ({ transactions: [3] }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.transactions, [3]);
});

test('replace() applies a merged state to subscribers without syncing', () => {
  const calls = []; const seen = [];
  const store = createStore({ initial, sanitize: identity, sync: (...a) => calls.push(a) });
  store.subscribe((next) => seen.push(next));
  store.replace({ transactions: [1, 2] });
  assert.deepEqual(store.get(), { transactions: [1, 2] });
  assert.equal(seen.length, 1); assert.equal(calls.length, 0);
});
