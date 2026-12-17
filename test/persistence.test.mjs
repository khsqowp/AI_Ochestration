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
