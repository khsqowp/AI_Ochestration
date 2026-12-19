import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, cookieFor, fullState } from './helpers.mjs';
import { sanitizeState } from '../public/persistence.mjs';
import { STATE_BODY_LIMIT } from '../src/routes/state.mjs';

const ctx = await startServer('finance-limits-');
test.after(ctx.close);
const put = (user, raw, revision = 0) => fetch(`${ctx.base}/api/state`, { method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', cookie: cookieFor(user), 'content-type': 'application/json', 'if-match': `"${revision}"` }, body: raw });
const bytesOf = (text) => Buffer.byteLength(text);
const limitBytes = Number(STATE_BODY_LIMIT.replace(/mb$/, '')) * 1024 * 1024;

// sanitizeState가 허용하는 최악의 항목(id/categoryId 100자, 메모 80자 한글, 금액 최대, 시간·분할·importId 포함).
const worst = (i) => ({
  id: `${i}`.padStart(100, 'x'), date: '2026-12-31', type: 'expense', amount: 1_000_000_000_000,
  categoryId: 'c'.repeat(100), note: '가'.repeat(80), time: '23:59', splitCount: 20, sourceId: 's'.repeat(64), importId: '11111111-1111-4111-8111-111111111111',
});

test('the state body limit covers the schema maximum (10,000 worst-case rows) with margin', () => {
  const worstState = fullState(Array.from({ length: 10_000 }, (_, i) => worst(i)), { categories: [{ id: 'c'.repeat(100), name: 'n', kind: 'expense' }] });
  const kept = sanitizeState(worstState).transactions.length;
  assert.equal(kept, 10_000, 'schema accepts 10,000 rows');
  assert.ok(bytesOf(JSON.stringify(worstState)) * 1.25 < limitBytes, `limit ${limitBytes} must exceed worst case with 25% margin`);
});

test('a maximum-size ledger saves; an over-limit body gets a correct 413 (not the upload message)', async () => {
  const state = fullState(Array.from({ length: 10_000 }, (_, i) => worst(i)), { categories: [{ id: 'c'.repeat(100), name: 'n', kind: 'expense' }] });
  const ok = await put('big', JSON.stringify(state));
  assert.equal(ok.status, 200);
  const huge = await put('big2', JSON.stringify({ ...fullState(), pad: 'x'.repeat(limitBytes + 10) }));
  assert.equal(huge.status, 413);
  const body = await huge.json();
  assert.equal(body.code, 'payload_too_large');
  assert.doesNotMatch(body.error, /5MB|파일/);
});
