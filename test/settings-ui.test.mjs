import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../public/test/lib/store.mjs';
import { addExpenseItem, addCategory } from '../public/test/settings.mjs';
import { createDefaultState } from '../public/persistence.mjs';

// 설정 화면(monthly/annual/categories.mjs)이 호출하는 방식 그대로: makeId 인자 없이 store.update로 호출한다.
const synced = () => { const calls = []; return { calls, store: createStore({ initial: createDefaultState(), sync: (state) => calls.push(state) }) }; };

for (const list of ['monthlyExpenses', 'annualExpenses']) test(`UI add to ${list} works without makeId and persists through sanitize + sync`, () => {
  const { store, calls } = synced();
  const result = store.update((state) => addExpenseItem(state, list, { name: '월세', amount: 500000 }));
  assert.notEqual(result.ok, false, result.error);
  const [item] = store.get()[list];
  assert.match(item.id, /^[\w-]{8,}$/);
  assert.equal(item.name, '월세'); assert.equal(item.amount, 500000);
  assert.equal(calls.length, 1); assert.equal(calls[0][list][0].id, item.id);
  const second = store.update((state) => addExpenseItem(state, list, { name: '관리비', amount: 1 }));
  assert.notEqual(store.get()[list][1].id, item.id, 'ids are unique'); assert.notEqual(second.ok, false);
});

test('UI add category works without makeId', () => {
  const { store, calls } = synced();
  const result = store.update((state) => addCategory(state, '취미'));
  assert.notEqual(result.ok, false, result.error);
  assert.ok(store.get().categories.some((c) => c.name === '취미' && c.kind === 'expense' && c.id));
  assert.equal(calls.length, 1);
});
