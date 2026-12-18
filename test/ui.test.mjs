import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, type } from './dom-env.mjs';

const dom = installDom();
const { createStore } = await import('../public/test/lib/store.mjs');
const { createDefaultState } = await import('../public/persistence.mjs');
const monthly = (await import('../public/test/settings/monthly.mjs')).default;
const annual = (await import('../public/test/settings/annual.mjs')).default;
const categories = (await import('../public/test/settings/categories.mjs')).default;
const { buildAllocationForm } = await import('../public/test/dialogs/allocation-dialog.mjs');
const { annualBreakdown } = await import('../public/test/settings.mjs');
const { yearOptions } = await import('../public/test/model.mjs');
const { importNotice } = await import('../public/test/dialogs/upload.mjs');

const mount = (section, state = createDefaultState()) => {
  const calls = []; const store = createStore({ initial: state, sync: (s) => calls.push(s) });
  const el = document.createElement('div'); document.body.append(el);
  section.render(el, { store });
  return { store, el, calls };
};
const submit = (form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

for (const [name, section, list] of [['monthly', monthly, 'monthlyExpenses'], ['annual', annual, 'annualExpenses']]) test(`settings UI: clicking add in ${name} creates a persisted item`, () => {
  const { store, el, calls } = mount(section);
  el.querySelector(`#${list}-new-name`).value = '월세';
  el.querySelector(`#${list}-new-amount`).value = '500000';
  submit(el.querySelector('form'));
  assert.equal(el.querySelector('.field-error').textContent, '');
  assert.equal(store.get()[list].length, 1);
  assert.equal(store.get()[list][0].name, '월세');
  assert.ok(store.get()[list][0].id);
  assert.equal(calls.length, 1, 'change was synced to the server queue');
  assert.ok(el.querySelector(`#${list}-${store.get()[list][0].id}-name`), 'row rendered');
});

test('settings UI: adding a category from the form works', () => {
  const { store, el, calls } = mount(categories);
  el.querySelector('#new-category').value = '취미';
  submit(el.querySelector('form'));
  assert.ok(store.get().categories.some((c) => c.name === '취미' && c.id));
  assert.equal(calls.length, 1);
  assert.match(el.textContent, /취미/);
});

test('allocation dialog: typing keeps the same focused input (only the summary re-renders)', () => {
  const store = createStore({ initial: createDefaultState(), sync: () => {} });
  const host = document.createElement('div'); document.body.append(host);
  buildAllocationForm(host, store);
  const [name] = host.querySelectorAll('.allocation-row input');
  name.focus();
  assert.equal(document.activeElement, name);
  for (const value of ['a', 'ab', 'abc']) { type(name, value); assert.equal(document.activeElement, name, `still focused after "${value}"`); assert.ok(name.isConnected); }
  const [, percent] = host.querySelectorAll('.allocation-row input');
  percent.focus(); type(percent, '12.5');
  assert.equal(document.activeElement, percent);
  assert.match(host.querySelector('[role="status"]').textContent, /합계/);
});

test('annual breakdown shows the remainder rule: per-item ceil sum vs ceil of the total', () => {
  const items = [{ id: 'a', name: 'A', amount: 100 }, { id: 'b', name: 'B', amount: 100 }, { id: 'c', name: 'C', amount: 100 }];
  const b = annualBreakdown(items);
  assert.deepEqual(b.rows.map((r) => r.monthly), [9, 9, 9]);
  assert.equal(b.itemsSum, 27); assert.equal(b.total, 25); assert.equal(b.roundingGap, 2);
  assert.equal(b.itemsSum - b.roundingGap, b.total, 'reconciles exactly');
  const { el } = mount(annual, { ...createDefaultState(), annualExpenses: items });
  assert.match(el.querySelector('footer').textContent, /월 적립액 ₩25.*₩27.*₩2 적습니다/);
  assert.equal(annualBreakdown([{ id: 'a', amount: 120 }]).roundingGap, 0);
});

test('year dropdown covers data years and current year ±3', () => {
  const state = { transactions: [{ date: '2019-05-01' }, { date: '2031-01-01' }, { date: '2026-12-15' }] };
  assert.deepEqual(yearOptions(state, '2026-12-18', '2026-12'), [2019, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2031]);
  assert.ok(yearOptions({ transactions: [] }, '2026-12-18', '2010-01').includes(2010), 'selected year never disappears');
});

test('duplicate-upload warning is part of the notice that outlives the dialog', () => {
  assert.match(importNotice({ added: 3, duplicateOf: ['x'] }), /3건.*이전에 업로드/);
  assert.doesNotMatch(importNotice({ added: 3, duplicateOf: [] }), /이전에 업로드/);
});
