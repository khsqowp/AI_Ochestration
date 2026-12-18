import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { requireAdmin } from '../src/auth.mjs';
import { allocations, categories, fixedItems, reserveItems, formatWon } from '../public/test/data.mjs';

test('sample dashboard amounts and formatter', () => {
  assert.equal(categories.reduce((s,x)=>s+x.amount,0),1845000);
  assert.equal(allocations.reduce((s,x)=>s+x.percent,0),100);
  assert.equal(fixedItems.reduce((s,x)=>s+x.amount,0),1120000);
  assert.equal(reserveItems.reduce((s,x)=>s+x.amount,0),210000);
  assert.equal(formatWon(1845000),'₩1,845,000');
});

test('sample dashboard is served behind admin auth and redirects slashless path', async t => {
  const secret='dashboard-test-secret-dashboard-test-secret-01'; process.env.JWT_SECRET=secret;
  const app=express(); app.use(requireAdmin); app.use(express.static(path.resolve(import.meta.dirname,'../public')));
  const server=app.listen(0); await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())));
  const base=`http://127.0.0.1:${server.address().port}`;
  const cookie=role=>`orchestration_session=${jwt.sign({sub:'test',role},secret,{expiresIn:'1h'})}`;
  assert.equal((await fetch(`${base}/test/`)).status,401);
  assert.equal((await fetch(`${base}/test/`,{headers:{cookie:cookie('ADMIN')}})).status,200);
  assert.equal((await fetch(`${base}/test/`,{headers:{cookie:cookie('USER')}})).status,403);
  const redirect=await fetch(`${base}/test`,{headers:{cookie:cookie('ADMIN')},redirect:'manual'});
  assert.ok([301,302].includes(redirect.status));
});
