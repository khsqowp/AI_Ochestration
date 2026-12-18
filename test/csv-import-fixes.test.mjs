import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImportPreview, parseAmount, parseTime, parseCsvTextWithMeta, parseCsvText, decodeCsvBufferWithEncoding, checkImportBuffer, detectColumns } from '../public/test/csv-import.mjs';

const ids = () => { let n = 0; return () => `id${++n}`; };
const preview = (rows, extra = {}) => buildImportPreview({ rows, makeId: ids(), ...extra });
const reasons = (p) => p.rows.map((r) => r.reason);

test('detectColumns exposes statusHeader on columns (regression: preview read it from the wrong object)', () => {
  assert.equal(detectColumns([['날짜', '상호', '금액', '취소여부']]).columns.statusHeader, '취소여부');
});

test('취소여부 column: Y / 예 / 취소 / cancel rows are excluded, N / 정상 are kept', () => {
  for (const flag of ['Y', 'y', '예', '취소', 'cancel', 'Canceled', ' Y ']) {
    const p = preview([['날짜', '상호', '금액', '취소여부'], ['2026-12-15', 'A', '1000', flag]]);
    assert.equal(p.rows[0].status, 'invalid', flag); assert.equal(p.rows[0].reason, '승인취소 건 제외', flag);
  }
  for (const flag of ['N', 'n', '아니오', '정상', '', '미취소']) {
    assert.equal(preview([['날짜', '상호', '금액', '취소여부'], ['2026-12-15', 'A', '1000', flag]]).rows[0].status, 'ok', `keep ${flag}`);
  }
});

test('승인구분 text containing 취소 excludes the row; 승인 keeps it', () => {
  const p = preview([['이용일자', '가맹점명', '이용금액', '승인구분'], ['2026-12-15', 'A', '100', '승인'], ['2026-12-15', 'B', '200', '승인취소']]);
  assert.deepEqual(p.rows.map((r) => r.status), ['ok', 'invalid']);
});

test('reverse-chronological files: the cancel row comes BEFORE the original and still pairs', () => {
  const p = preview([['날짜', '상호', '금액'], ['2026-12-16', 'A Cafe', '-100'], ['2026-12-15', 'A Cafe', '100'], ['2026-12-14', 'Other', '300']]);
  assert.deepEqual(reasons(p), ['승인취소(원거래 상쇄)', '승인취소로 상쇄', '']);
  assert.equal(p.counts.ok, 1);
});

test('cancel pairs one-to-one with the nearest earlier original', () => {
  const p = preview([['날짜', '상호', '금액'], ['2026-12-10', 'S', '500'], ['2026-12-12', 'S', '500'], ['2026-12-13', 'S', '-500']]);
  assert.deepEqual(p.rows.map((r) => r.status), ['ok', 'invalid', 'invalid']);
});

test('parentheses negatives with currency symbol in either order', () => {
  assert.equal(parseAmount('₩(1,234)'), -1234); assert.equal(parseAmount('(₩1,234)'), -1234);
  assert.equal(parseAmount('(1,234원)'), -1234); assert.equal(parseAmount('₩1,234'), 1234);
});

test('time column is parsed into entry.time', () => {
  const p = preview([['날짜', '시간', '상호', '금액'], ['2026-12-15', '13:45:22', 'A', '100'], ['2026-12-15', '오후 3:05', 'B', '100'], ['2026-12-15', '9:07', 'C', '100'], ['2026-12-15', '??', 'D', '100']]);
  assert.deepEqual(p.rows.map((r) => r.tx.time), ['13:45', '15:05', '09:07', undefined]);
  assert.equal(parseTime('1345'), '13:45'); assert.equal(parseTime('12:00 AM'), '00:00'); assert.equal(parseTime('25:00'), null);
  const combined = preview([['일시', '상호', '금액'], ['2026-12-15 13:45', 'A', '100']]);
  assert.equal(combined.rows[0].tx.time, '13:45', 'time inside the date cell still works');
});

test('files over the row cap are flagged, never silently truncated', () => {
  const lines = ['날짜,상호,금액', ...Array.from({ length: 5200 }, (_, i) => `2026-12-15,M${i},100`)];
  const meta = parseCsvTextWithMeta(lines.join('\n'));
  assert.equal(meta.truncated, true); assert.equal(meta.rows.length, 5000);
  const p = buildImportPreview({ rows: meta.rows, truncated: true, makeId: ids() });
  assert.match(p.error, /5,000행/);
  const exact = parseCsvTextWithMeta(['날짜,상호,금액', ...Array.from({ length: 4999 }, (_, i) => `2026-12-15,M${i},1`)].join('\n'));
  assert.equal(exact.truncated, false); assert.equal(exact.rows.length, 5000);
  assert.equal(parseCsvText('a,b\n1,2').length, 2);
});

// 실제 CP949 샘플(KS X 1001 밖 글자 '똠' 포함): python `...encode('cp949')`로 만든 바이트.
const CP949 = Buffer.from('b3afc2a52cbbf3c8a32cb1ddbed70a323032362d31322d31352c8c63b9e6b0a2c7cf20b0adb3b2c1a12c353830300a', 'hex');
test('client decodes real CP949 (incl. extended hangul) and flags unreadable buffers like the server does', () => {
  const { text, encoding } = decodeCsvBufferWithEncoding(new Uint8Array(CP949));
  assert.equal(encoding, 'euc-kr'); assert.match(text, /^날짜,상호,금액\n2026-12-15,/);
  assert.equal(checkImportBuffer(CP949), null);
  assert.match(checkImportBuffer(Buffer.from([0x41, 0x00, 0x42, 0x00])), /텍스트/);
  assert.match(checkImportBuffer(Buffer.from([0xff, 0xfe, 0xfd, 0x80, 0x81, 0x20])), /인코딩/);
  assert.match(checkImportBuffer(Buffer.alloc(0)), /비어/);
});
