import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsvText, buildImportPreview, commitImport } from '../public/test/csv-import.mjs';
import { sanitizeState, createDefaultState } from '../public/persistence.mjs';

const load = (name) => parseCsvText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const ids = () => { let n = 0; return () => `t${++n}`; };
const cats = createDefaultState().categories;
const run = (rows, existing = []) => buildImportPreview({ rows, existing, categories: cats, makeId: ids() });

test('sample file: 3 imported, original+cancel excluded, sourceId + categories kept', () => {
  const p = run(load('2026-12-19-sample.csv'));
  assert.deepEqual(p.rows.map((r) => r.status), ['ok', 'invalid', 'ok', 'invalid', 'ok']);
  assert.equal(p.rows[1].reason, '승인취소로 상쇄');
  assert.equal(p.counts.ok, 3);
  const txs = p.rows.filter((r) => r.status === 'ok').map((r) => r.tx);
  assert.deepEqual(txs.map((t) => [t.note, t.amount, t.categoryId, t.sourceId]), [
    ['GS25낙성베스트점', 2500, 'expense-food', '1a28c608893463e8'],
    ['어머니가 구워주신 생선구이', 40000, 'expense-food', 'sample_msg_003'],
    ['다이소 사당점', 3000, 'expense-living', 'sample_msg_005'],
  ]);
});

test('re-import and second fixture are duplicates by 고유ID', () => {
  const first = run(load('2026-12-19-sample.csv'));
  const existing = commitImport({ transactions: [] }, first);
  const again = run(load('2026-12-19-sample.csv'), existing);
  assert.deepEqual(again.rows.map((r) => r.status), ['duplicate', 'invalid', 'duplicate', 'invalid', 'duplicate']);
  const other = run(load('2026-12-19.csv'), existing);
  assert.equal(other.rows[0].status, 'duplicate');
  assert.equal(other.rows[0].reason, '중복(기존 내역)');
});

test('same id dedups regardless of fields; different ids with identical fields both import', () => {
  const head = ['날짜', '상호명', '결제금액', '고유ID'];
  const same = run([head, ['2026-12-19', 'A', '100', 'x1'], ['2026-12-20', 'B', '200', 'x1']]);
  assert.deepEqual(same.rows.map((r) => r.status), ['ok', 'duplicate']);
  assert.equal(same.rows[1].reason, '중복(파일 내)');
  const diff = run([head, ['2026-12-19', 'A', '100', 'x1'], ['2026-12-19', 'A', '100', 'x2'], ['2026-12-19', 'A', '100', '']]);
  assert.deepEqual(diff.rows.map((r) => r.status), ['ok', 'ok', 'ok']);
  const noId = run([head, ['2026-12-19', 'A', '100', ''], ['2026-12-19', 'A', '100', '']]);
  assert.deepEqual(noId.rows.map((r) => r.status), ['ok', 'duplicate']);
  const bad = run([head, ['2026-12-19', 'A', '100', 'a b!']]);
  assert.equal(bad.rows[0].tx.sourceId, undefined);
});

test('cancel-only file deletes the existing original; commit removes it', () => {
  const existing = commitImport({ transactions: [] }, run(load('2026-12-19-sample.csv')));
  const keep = { id: 'other', type: 'expense', date: '2026-12-01', note: '바나프레소충무로역점', amount: 4000 };
  const rows = [['날짜', '시간', '구분', '상호명', '결제금액', '고유ID'], ['2026-12-20', '10:00', '취소', '바나프레소충무로역점', '4000', 'c1']];
  const state = [...existing, { id: 'bana', type: 'expense', date: '2026-12-19', note: '바나프레소충무로역점', amount: 4000, sourceId: 'sample_msg_002' }, keep];
  const p = run(rows, state);
  assert.equal(p.rows[0].status, 'cancel-existing');
  assert.equal(p.rows[0].cancelTargetId, 'bana');
  assert.equal(p.counts.cancelExisting, 1);
  assert.equal(p.counts.ok, 0);
  const next = commitImport({ transactions: state }, p);
  assert.equal(next.length, state.length - 1);
  assert.ok(!next.some((t) => t.id === 'bana') && next.some((t) => t.id === 'other'));
  assert.equal(state.length, next.length + 1); // input untouched
});

test('cancel without any original is invalid; two cancels cannot claim the same original', () => {
  const head = ['날짜', '구분', '상호명', '결제금액'];
  const none = run([head, ['2026-12-20', '취소', 'Z', '100']]);
  assert.equal(none.rows[0].status, 'invalid');
  assert.equal(none.rows[0].reason, '원거래 없는 취소');
  const existing = [{ id: 'e', type: 'expense', date: '2026-12-19', note: 'Z', amount: 100 }];
  const two = run([head, ['2026-12-20', '취소', 'Z', '100'], ['2026-12-20', '취소', 'Z', '100']], existing);
  assert.deepEqual(two.rows.map((r) => r.status), ['cancel-existing', 'invalid']);
  const future = run([head, ['2026-12-18', '취소', 'Z', '100']], existing);
  assert.equal(future.rows[0].status, 'invalid'); // original is dated after the cancel
});

test('existing 취소여부 / negative behavior is unchanged', () => {
  const p = run([['날짜', '상호', '금액', '취소여부'], ['2026-12-15', 'A', '100', 'Y'], ['2026-12-15', 'B', '100', 'N']]);
  assert.deepEqual(p.rows.map((r) => r.status), ['invalid', 'ok']);
});

test('default categories migrate once for stored states and are not resurrected', () => {
  const stored = { categories: [{ id: 'expense-food', name: '식비', kind: 'expense' }, { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true }, { id: 'other-income', name: '기타 수입', kind: 'income', system: true }] };
  const once = sanitizeState(stored);
  assert.ok(['expense-cafe', 'expense-living'].every((id) => once.categories.some((c) => c.id === id)));
  const afterDelete = sanitizeState({ ...once, categories: once.categories.filter((c) => c.id !== 'expense-cafe') });
  assert.ok(!afterDelete.categories.some((c) => c.id === 'expense-cafe'));
  assert.deepEqual(sanitizeState(afterDelete), afterDelete);
  const named = sanitizeState({ categories: [{ id: 'mine', name: '카페', kind: 'expense' }, ...stored.categories] });
  assert.equal(named.categories.filter((c) => c.name === '카페').length, 1);
  assert.ok(createDefaultState().categories.some((c) => c.id === 'expense-living'));
});

test('sourceId survives sanitizeState with charset/length limits', () => {
  const row = { id: 'a', date: '2026-12-19', type: 'expense', amount: 1, categoryId: 'other-expense', note: 'n' };
  const s = (sourceId) => sanitizeState({ transactions: [{ ...row, sourceId }] }).transactions[0];
  assert.equal(s('ab-1_2:3.4').sourceId, 'ab-1_2:3.4');
  for (const bad of ['a'.repeat(65), 'a b', '=cmd', 5, '']) assert.equal(Object.hasOwn(s(bad), 'sourceId'), false);
});

test('loading an unseeded stored state migrates without triggering recovery', async () => {
  const { loadStateWithRecovery, STORAGE_KEY } = await import('../public/persistence.mjs');
  const raw = JSON.stringify({ salary: 0, monthlyExpenses: [], annualExpenses: [], savingsPlans: [], transactions: [], ledgerMonth: '2026-11',
    categories: [{ id: 'expense-food', name: '식비', kind: 'expense' }, { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true }, { id: 'other-income', name: '기타 수입', kind: 'income', system: true }] });
  const r = loadStateWithRecovery({ getItem: (k) => (k === STORAGE_KEY ? raw : null) });
  assert.equal(r.recovery, null);
  assert.ok(r.state.categories.some((c) => c.id === 'expense-cafe'));
});
