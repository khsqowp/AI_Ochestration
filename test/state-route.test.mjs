import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startServer, cookieFor, fullState, entry } from './helpers.mjs';

const ctx = await startServer('finance-state-');
test.after(ctx.close);
const put = (user, body, { headers = {}, raw, type = 'application/json', revision } = {}) => fetch(`${ctx.base}/api/state`, {
  method: 'PUT',
  headers: { 'sec-fetch-site': 'same-origin', cookie: cookieFor(user), ...(type ? { 'content-type': type } : {}), ...(revision !== undefined ? { 'if-match': `"${revision}"` } : {}), ...headers },
  body: raw ?? JSON.stringify(body),
});
const get = (user) => fetch(`${ctx.base}/api/state`, { headers: { cookie: cookieFor(user) } });
const many = (n, prefix = 't') => Array.from({ length: n }, (_, i) => entry(`${prefix}${i}`));

test('GET returns revision 0 and ETag for a new user', async () => {
  const res = await get('rev-new');
  assert.equal(res.headers.get('etag'), '"0"');
  assert.equal((await res.json()).revision, 0);
});

test('bad bodies and content types are rejected and never touch stored data', async () => {
  const user = 'bad-body';
  assert.equal((await put(user, fullState([entry('a')]), { revision: 0 })).status, 200);
  const file = path.join(ctx.dataDir, `${user}.json`);
  const before = await readFile(file, 'utf8');
  const cases = [
    [415, { type: 'text/plain', raw: '{}', revision: 1 }],
    [415, { type: null, raw: '{}', revision: 1 }],
    [400, { raw: '{not json', revision: 1 }],
    [400, { raw: '[]', revision: 1 }],
    [400, { raw: 'null', revision: 1 }],
    [400, { raw: '"str"', revision: 1 }],
    [400, { raw: '{}', revision: 1 }],
    [400, { raw: JSON.stringify({ salary: 1 }), revision: 1 }],
    [400, { raw: JSON.stringify({ ...fullState(), transactions: 'x' }), revision: 1 }],
    [400, { raw: '', revision: 1 }],
  ];
  for (const [status, opts] of cases) assert.equal((await put(user, null, opts)).status, status, JSON.stringify(opts));
  assert.equal(await readFile(file, 'utf8'), before);
});

test('optimistic concurrency: If-Match required, stale gets 409 with current revision', async () => {
  const user = 'occ';
  assert.equal((await put(user, fullState())).status, 428);
  const ok = await put(user, fullState([entry('a')]), { revision: 0 });
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('etag'), '"1"');
  assert.equal((await ok.json()).revision, 1);
  const stale = await put(user, fullState([entry('b')]), { revision: 0 });
  assert.equal(stale.status, 409);
  const body = await stale.json();
  assert.equal(body.revision, 1); assert.equal(body.code, 'revision_conflict');
  assert.equal((await put(user, fullState([entry('b')]), { revision: 'abc' })).status, 400);
  assert.equal((await put(user, { ...fullState([entry('c')]), revision: 1 })).status, 200, 'revision in body also accepted');
  const forced = await fetch(`${ctx.base}/api/state?force=1`, { method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', cookie: cookieFor(user), 'content-type': 'application/json', 'if-match': '"0"', 'x-force': 'yes' }, body: JSON.stringify(fullState()) });
  assert.equal(forced.status, 409, 'no force escape hatch');
  const state = await (await get(user)).json();
  assert.equal(state.revision, 2); assert.equal(state.transactions[0].id, 'c');
});

test('legacy file without revision is revision 0 and upgrades on the next write', async () => {
  const user = 'legacy';
  await writeFile(path.join(ctx.dataDir, `${user}.json`), JSON.stringify(fullState([entry('old')])));
  const got = await (await get(user)).json();
  assert.equal(got.revision, 0); assert.equal(got.transactions[0].id, 'old');
  assert.equal((await put(user, fullState([entry('old'), entry('new')]), { revision: 0 })).status, 200);
  assert.equal((await (await get(user)).json()).revision, 1);
});

test('a rolling .bak of the previous state is written with mode 0600', async () => {
  const user = 'bak';
  await put(user, fullState([entry('a')]), { revision: 0 });
  await put(user, fullState([entry('b')]), { revision: 1 });
  const bak = path.join(ctx.dataDir, `${user}.json.bak`);
  assert.equal((await stat(bak)).mode & 0o777, 0o600);
  assert.equal(JSON.parse(await readFile(bak, 'utf8')).transactions[0].id, 'a');
});

test('shrink guard: >50% fewer entries needs X-Confirm-Shrink', async () => {
  const user = 'shrink';
  await put(user, fullState(many(20)), { revision: 0 });
  const blocked = await put(user, fullState(many(5)), { revision: 1 });
  assert.equal(blocked.status, 409); assert.equal((await blocked.json()).code, 'shrink_confirmation_required');
  assert.equal((await (await get(user)).json()).transactions.length, 20);
  assert.equal((await put(user, fullState(many(5)), { revision: 1, headers: { 'x-confirm-shrink': 'yes' } })).status, 200);
  assert.equal((await put(user, fullState(many(3)), { revision: 2 })).status, 200, '40% shrink is fine');
  const small = 'shrink-small';
  await put(small, fullState(many(4)), { revision: 0 });
  assert.equal((await put(small, fullState([]), { revision: 1 })).status, 200, 'tiny ledgers are exempt');
});
