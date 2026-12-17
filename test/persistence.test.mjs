import test from 'node:test'; import assert from 'node:assert/strict';
import { sanitizeState, loadStateWithRecovery } from '../public/persistence.mjs';
import { DEFAULT_SALARY } from '../public/calculator.mjs';
test('sanitizeState salary defaults and explicit zero/null semantics', () => {
  assert.equal(sanitizeState({}).salary, DEFAULT_SALARY);
  assert.equal(sanitizeState({ salary: undefined }).salary, DEFAULT_SALARY);
  assert.equal(sanitizeState({ salary: null }).salary, 0);
  assert.equal(sanitizeState({ salary: 0 }).salary, 0);
});

test('transactions retain valid optional fields and omit invalid ones without recovery', () => {
  const row = { id: 'old', date: '2026-11-01', type: 'expense', amount: 1200, categoryId: 'other-expense', note: 'shop' };
  const legacy = sanitizeState({ transactions: [row] }).transactions[0];
  assert.deepEqual(legacy, row);
  const valid = sanitizeState({ transactions: [{ ...row, time: '23:59', splitCount: 3 }] });
  assert.equal(valid.transactions[0].time, '23:59');
  assert.equal(valid.transactions[0].splitCount, 3);
  const invalid = [1, 2.5, 'x', 99].map((splitCount) => ({ ...row, splitCount }));
  invalid.push({ ...row, time: '25:00' });
  for (const item of invalid) {
    const restored = sanitizeState({ transactions: [item] }).transactions[0];
    assert.equal(Object.hasOwn(restored, 'splitCount'), false);
    assert.equal(Object.hasOwn(restored, 'time'), false);
  }
  assert.deepEqual(sanitizeState(valid), valid);
  const storage = { getItem: () => JSON.stringify({ transactions: valid.transactions }) };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.state.transactions, valid.transactions);
  assert.equal(result.recovery, null);
});

test('dashboard allocation round-trips and does not trigger recovery', () => {
  const raw = { dashboardAllocation: [{ id: 'a', name: '저축', percent: 60 }, { id: 'b', name: '생활', percent: 40 }] };
  const once = sanitizeState(raw), twice = sanitizeState(once);
  assert.deepEqual(once.dashboardAllocation, raw.dashboardAllocation);
  assert.deepEqual(twice, once);
  const result = loadStateWithRecovery({ getItem: () => JSON.stringify(raw) });
  assert.deepEqual(result.state.dashboardAllocation, raw.dashboardAllocation);
  assert.equal(result.recovery, null);
});

test('absent dashboard allocation preserves the legacy state shape', () => {
  const state = sanitizeState({});
  assert.equal(Object.hasOwn(state, 'dashboardAllocation'), false);
  const withInvalid = sanitizeState({ dashboardAllocation: [{ name: 'x', percent: 20 }] });
  assert.deepEqual(withInvalid, state);
});

test('dashboard allocation sanitization enforces total and row limits', () => {
  for (const rows of [[{ name: 'x', percent: 99.9 }], [{ name: 'x', percent: 100.1 }], Array.from({length:13},(_,i)=>({name:`x${i}`,percent:i===12?100:0})), [{name:'',percent:100}], [{name:'x',percent:-1}], [{name:'x',percent:101}], [{name:'x',percent:NaN}]]) {
    assert.equal(Object.hasOwn(sanitizeState({ dashboardAllocation: rows }), 'dashboardAllocation'), false);
  }
});

test('merchant rules normalize, deduplicate, validate, cap, round-trip, and recover', () => {
  const raw = { categories: [{ id: 'food', name: '식비', kind: 'expense' }, { id: 'salary', name: '급여', kind: 'income' }, { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true }, { id: 'other-income', name: '기타 수입', kind: 'income', system: true }], merchantRules: [
    { key: '  Cafe   X ', categoryId: 'food' }, { key: 'cafe x', categoryId: 'other-expense' },
    { key: 'unknown', categoryId: 'missing' }, { key: 'income', categoryId: 'salary' }, { key: '  ', categoryId: 'food' },
  ] };
  const once = sanitizeState(raw);
  assert.deepEqual(once.merchantRules, [{ key: 'cafe x', categoryId: 'food' }]);
  assert.deepEqual(sanitizeState(once), once);
  assert.equal(Object.hasOwn(sanitizeState({}), 'merchantRules'), false);
  assert.deepEqual(sanitizeState({}), sanitizeState({ merchantRules: 'bad' }));
  const capped = sanitizeState({ merchantRules: Array.from({ length: 501 }, (_, i) => ({ key: `m${i}`, categoryId: 'other-expense' })) });
  assert.equal(capped.merchantRules.length, 500);
  const recovered = loadStateWithRecovery({ getItem: () => JSON.stringify(raw) });
  assert.deepEqual(recovered.state.merchantRules, once.merchantRules);
  assert.equal(recovered.recovery, null);
  assert.deepEqual(raw.merchantRules[0], { key: '  Cafe   X ', categoryId: 'food' });
});
