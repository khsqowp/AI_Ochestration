import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboard, kstDateKey, weekRange, monthShift, sampleView } from '../public/test/model.mjs';

const tx = (id, date, amount, categoryId = 'c0', extra = {}) => ({ id, date, type: 'expense', amount, categoryId, note: id, ...extra });
const base = { salary: 3000000, monthlyExpenses: [], annualExpenses: [], categories: Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, name: `C${i}`, kind: 'expense' })), transactions: [] };

test('KST date key uses the exact midnight boundary', () => {
  assert.equal(kstDateKey(new Date('2026-12-13T14:59:59Z')), '2026-12-13');
  assert.equal(kstDateKey(new Date('2026-12-13T15:00:00Z')), '2026-12-14');
});

test('week ranges cover Sunday, Monday, month end, and year end', () => {
  assert.deepEqual(weekRange('2026-12-13'), { start: '2026-12-07', end: '2026-12-13' });
  assert.deepEqual(weekRange('2026-12-14'), { start: '2026-12-14', end: '2026-12-20' });
  assert.deepEqual(weekRange('2026-01-31'), { start: '2026-01-26', end: '2026-02-01' });
  assert.deepEqual(weekRange('2026-12-31'), { start: '2026-12-28', end: '2027-01-03' });
});

test('KPI periods use today and its week independently from selected month', () => {
  const state = { ...base, transactions: [tx('today', '2026-12-31', 100), tx('week-end', '2027-01-03', 200), tx('future-month', '2027-01-01', 300)] };
  const view = buildDashboard(state, '2026-12', '2026-12-31');
  assert.equal(view.kpis[3].value, 100);
  assert.equal(view.kpis[4].value, 100);
  assert.equal(view.kpis[5].value, 600);
  assert.equal(view.monthly[11].amount, 100);
  const otherMonth = buildDashboard(state, '2027-01', '2026-12-31');
  assert.equal(otherMonth.kpis[4].value, 100);
  assert.equal(otherMonth.kpis[5].value, 600);
});

test('donut largest remainder assigns thirds as 33.4, 33.3, 33.3', () => {
  const view = buildDashboard({ ...base, categories: base.categories.slice(0, 3), transactions: ['c0', 'c1', 'c2'].map((c, i) => tx(String(i), '2026-12-01', 1, c)) }, '2026-12', '2026-12-01');
  assert.deepEqual(view.categories.map(row => row.percent), [33.4, 33.3, 33.3]);
  assert.equal(view.categories.reduce((sum, row) => sum + Math.round(row.percent * 10), 0), 1000);
});

test('zero total has no categories; more than seven groups collapse into 기타', () => {
  const empty = buildDashboard({ ...base, transactions: [tx('zero', '2026-12-01', 0)] }, '2026-12', '2026-12-01');
  assert.deepEqual(empty.categories, []);
  const grouped = buildDashboard({ ...base, transactions: Array.from({ length: 8 }, (_, i) => tx(String(i), '2026-12-01', i + 1, `c${i}`)) }, '2026-12', '2026-12-01');
  assert.equal(grouped.categories.length, 7);
  assert.equal(grouped.categories.at(-1).name, '기타');
  assert.equal(grouped.categories.at(-1).amount, 3);
  const unknown = buildDashboard({ ...base, transactions: [tx('unknown', '2026-12-01', 2, 'missing')] }, '2026-12', '2026-12-01');
  assert.equal(unknown.categories[0].name, '기타 지출');
});

test('Dutch rounding is consistent across KPI, donut, and monthly series', () => {
  const view = buildDashboard({ ...base, transactions: [tx('split', '2026-12-01', 10001, 'c0', { splitCount: 2 })] }, '2026-12', '2026-12-01');
  assert.equal(view.total, 5001);
  assert.equal(view.kpis[3].value, 5001);
  assert.equal(view.categories.reduce((sum, row) => sum + row.amount, 0), 5001);
  assert.equal(view.monthly[11].amount, 5001);
});

test('monthly future flags use the KST current month, including whole past or future years', () => {
  const view = buildDashboard({ ...base, transactions: [tx('next', '2027-01-01', 99), tx('past', '2025-12-01', 88)] }, '2026-12', '2026-12-31');
  assert.equal(view.monthly[11].future, false);
  assert.deepEqual(view.monthly.map(x => x.future), Array(12).fill(false));
  assert.deepEqual(buildDashboard(base, '2027-01', '2026-12-31').monthly.map(x => x.future), Array(12).fill(true));
  assert.equal(buildDashboard(base, '2025-01', '2026-12-31').monthly.some(x => x.future), false);
  assert.equal(buildDashboard(base, '2027-01', '2027-01-01').monthly[0].future, false);
});

test('recent rows sort by date, time with missing time last, then original index', () => {
  const state = { ...base, transactions: [tx('first', '2026-12-01', 1, 'c0', { time: '10:00' }), tx('missing', '2026-12-01', 1), tx('later', '2026-12-01', 1, 'c0', { time: '10:00' }), ...Array.from({ length: 10 }, (_, i) => tx(`other-${i}`, '2026-11-30', 1))] };
  assert.deepEqual(buildDashboard(state, '2026-12', '2026-12-01').recent.map(x => x.id), ['later', 'first', 'missing']);
});

test('monthShift crosses month, year, and multi-year boundaries', () => {
  assert.equal(monthShift('2026-12', 1), '2027-01');
  assert.equal(monthShift('2026-01', -1), '2025-12');
  assert.equal(monthShift('2026-03', -15), '2024-12');
});

test('sample view has twelve monthly points', () => assert.equal(sampleView().monthly.length, 12));
