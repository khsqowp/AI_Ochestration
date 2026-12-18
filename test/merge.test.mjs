import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeStates } from '../public/merge.mjs';

const tx = (id, amount = 100) => ({ id, amount, type: 'expense', date: '2026-12-01', categoryId: 'c', note: id });
const st = (transactions, extra = {}) => ({ salary: 2500000, transactions, monthlyExpenses: [], categories: [], ...extra });

test('keeps server entries and applies only the entries local touched', () => {
  const base = st([tx('a'), tx('b')]);
  const local = st([tx('a', 999), tx('b'), tx('new')]); // edit a, add new
  const server = st([tx('a'), tx('b'), tx('s1')]);       // other device added s1
  const result = mergeStates(base, local, server);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.transactions.map((t) => t.id), ['a', 'b', 's1', 'new']);
  assert.equal(result.state.transactions[0].amount, 999);
});

test('local delete wins over untouched server entry; server delete of untouched entry is kept', () => {
  const base = st([tx('a'), tx('b')]);
  assert.deepEqual(mergeStates(base, st([tx('b')]), st([tx('a'), tx('b')])).state.transactions.map((t) => t.id), ['b']);
  assert.deepEqual(mergeStates(base, st([tx('a'), tx('b')]), st([tx('b')])).state.transactions.map((t) => t.id), ['b']);
});

test('same entry changed differently on both sides is unmergeable', () => {
  const base = st([tx('a')]);
  const result = mergeStates(base, st([tx('a', 1)]), st([tx('a', 2)]));
  assert.equal(result.ok, false); assert.match(result.conflict, /^transactions:a$/);
  assert.equal(mergeStates(base, st([tx('a', 1)]), st([tx('a', 1)])).ok, true, 'identical edits are fine');
  assert.equal(mergeStates(base, st([]), st([tx('a', 2)])).ok, false, 'delete vs edit conflicts');
});

test('scalars merge by rule and conflict when both changed', () => {
  const base = st([]);
  assert.equal(mergeStates(base, st([], { salary: 3000000 }), base).state.salary, 3000000);
  assert.equal(mergeStates(base, base, st([], { salary: 2000000 })).state.salary, 2000000);
  assert.equal(mergeStates(base, st([], { salary: 3000000 }), st([], { salary: 2000000 })).ok, false);
});

test('missing base is unmergeable (never guess)', () => assert.equal(mergeStates(null, st([]), st([])).ok, false));
