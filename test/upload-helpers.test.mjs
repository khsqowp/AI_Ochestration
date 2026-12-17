import test from 'node:test';
import assert from 'node:assert/strict';
import { attachImportId, buildImportHeaders, uploadImportFile } from '../public/test/dialogs/upload.mjs';

const file = { name: '카드.csv' };
const counts = { accepted: 2, duplicate: 1, invalid: 3 };

test('buildImportHeaders encodes file name and includes counts and encoding', () => {
  assert.deepEqual(buildImportHeaders(file, counts, 'euc-kr'), {
    'Content-Type': 'application/octet-stream',
    'X-Filename': encodeURIComponent('카드.csv'),
    'X-Import-Counts': JSON.stringify(counts),
    'X-Import-Encoding': 'euc-kr',
  });
});

test('uploadImportFile posts credentials and buffer then parses 201 response', async () => {
  const buffer = new ArrayBuffer(3);
  let request;
  const result = await uploadImportFile(file, buffer, counts, 'utf-8', async (...args) => {
    request = args;
    return { status: 201, json: async () => ({ importId: 'imp-1', duplicateOf: [] }) };
  });
  assert.equal(request[0], '/api/imports');
  assert.equal(request[1].method, 'POST');
  assert.equal(request[1].credentials, 'include');
  assert.equal(request[1].body, buffer);
  assert.deepEqual(result, { ok: true, importId: 'imp-1', duplicateOf: [] });
});

test('uploadImportFile returns server errors, fallback errors, and network errors', async () => {
  assert.deepEqual(await uploadImportFile(file, new ArrayBuffer(0), counts, 'utf-8', async () => ({ status: 400, json: async () => ({ error: '거부됨' }) })), { ok: false, error: '거부됨' });
  assert.deepEqual(await uploadImportFile(file, new ArrayBuffer(0), counts, 'utf-8', async () => ({ status: 500, json: async () => ({}) })), { ok: false, error: '업로드에 실패했습니다' });
  assert.deepEqual(await uploadImportFile(file, new ArrayBuffer(0), counts, 'utf-8', async () => { throw Error('offline'); }), { ok: false, error: '업로드에 실패했습니다' });
});

test('attachImportId copies accepted transactions with importId', () => {
  const tx = { id: 'tx-1', amount: 4 };
  const result = attachImportId([tx], 'imp-1');
  assert.deepEqual(result, [{ ...tx, importId: 'imp-1' }]);
  assert.equal(tx.importId, undefined);
});
