import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMerchant, dupKey, findRule, upsertRule, removeRule, countSameMerchant, applyRules, previewRules } from '../public/merchant.mjs';

test('merchant normalization and duplicate identity', () => {
  assert.equal(normalizeMerchant('  ＡＣＭＥ\u0000   SHOP  '), 'acme shop');
  assert.equal(dupKey({date:'2026-01-01',note:' Ａ  B ',amount:100}), dupKey({date:'2026-01-01',note:'a b',amount:100}));
});

test('rules update, remove, count, apply, and preview expenses', () => {
  const rules=upsertRule([{key:'old',categoryId:'x'}],' Ａ  B ','food');
  assert.equal(findRule(rules,'a b'),'food');
  assert.equal(findRule(rules,''),null);
  assert.equal(upsertRule(rules,'  ','x').length,rules.length);
  assert.deepEqual(removeRule(rules,'A B'),[{key:'old',categoryId:'x'}]);
  const tx=[{id:1,type:'expense',note:'Ａ B',categoryId:'old'},{id:2,type:'income',note:'a b',categoryId:'old'}];
  assert.equal(countSameMerchant(tx,'a b',1),0);
  assert.equal(countSameMerchant(tx,'a b'),1);
  assert.equal(previewRules(tx,rules),1);
  const result=applyRules(tx,rules);
  assert.equal(result.changed,1); assert.equal(result.transactions[0].categoryId,'food');
  assert.equal(tx[0].categoryId,'old');
});
