import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryChangePlan, isDuplicateNewEntry, ruleCategoryFor } from '../public/test/dialogs/helpers.mjs';

const state = { transactions: [
  { id: 'a', type: 'expense', note: ' Cafe ', categoryId: 'food', date: '2026-01-01', amount: 100 },
  { id: 'b', type: 'expense', note: 'cafe', categoryId: 'other', date: '2026-01-02', amount: 200 },
  { id: 'c', type: 'income', note: 'Cafe', categoryId: 'x', date: '2026-01-01', amount: 100 },
], merchantRules: [{ key: 'cafe', categoryId: 'food' }] };
test('category change plan counts other expenses independent of category', () => {
  assert.deepEqual(categoryChangePlan(state, 'a', 'travel'), { changed: true, sameMerchantCount: 1, needsPrompt: true });
  assert.deepEqual(categoryChangePlan(state, 'a', 'food'), { changed: false, sameMerchantCount: 1, needsPrompt: false });
});
test('duplicate detection uses expense entries and normalized merchant key', () => {
  assert.equal(isDuplicateNewEntry(state, { type: 'expense', note: 'CAFE', date: '2026-01-01', amount: 100 }), true);
  assert.equal(isDuplicateNewEntry(state, { type: 'expense', note: 'CAFE', date: '2026-01-02', amount: 100 }), false);
});
test('rule lookup returns matching category or null', () => {
  assert.equal(ruleCategoryFor(state, 'CAFE'), 'food');
  assert.equal(ruleCategoryFor({ transactions: [] }, 'CAFE'), null);
});
