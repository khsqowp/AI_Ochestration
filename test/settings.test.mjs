import test from 'node:test';
import assert from 'node:assert/strict';
import * as settings from '../public/test/settings.mjs';

const base = () => ({ salary: 2000000, monthlyExpenses: [], annualExpenses: [], categories: [
  { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true },
  { id: 'other-income', name: '기타 수입', kind: 'income', system: true },
  { id: 'food', name: '식비', kind: 'expense' }, { id: 'transport', name: '교통', kind: 'expense' },
], transactions: [
  { id: '1', type: 'expense', note: 'Cafe X', categoryId: 'other-expense' },
  { id: '2', type: 'expense', note: ' cafe   x ', categoryId: 'food' },
  { id: '3', type: 'income', note: 'Cafe X', categoryId: 'other-income' },
], merchantRules: [{ key: 'cafe x', categoryId: 'food' }] });
const id = () => 'new-id';
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };

test('salary step and amount validation', () => {
 const s=base(); assert.equal(settings.setSalary(s, 100001).ok,false); assert.equal(settings.setSalary(s, 5000000).state.salary,5000000); assert.equal(settings.setSalary(s,-1).ok,false);
 for (const amount of [-1, 1.2, Number.MAX_SAFE_INTEGER, 1e12+1]) assert.equal(settings.addExpenseItem(s,'monthlyExpenses',{name:'x',amount},id).ok,false);
 assert.equal(settings.monthlyEquivalent(13),2); assert.equal(settings.monthlyEquivalent(0),0);
});

test('expense item mutations validate, cap names, and preserve frozen input', () => {
 const s=freeze(base()); const added=settings.addExpenseItem(s,'monthlyExpenses',{name:'\u0001 Rent ',amount:100},id); assert.equal(added.state.monthlyExpenses[0].name,'Rent');
 assert.equal(settings.addExpenseItem(s,'monthlyExpenses',{name:' ',amount:0},id).ok,false);
 assert.equal(settings.updateExpenseItem(s,'monthlyExpenses','x',{name:'x',amount:1}).ok,false);
 const populated={...base(),monthlyExpenses:[{id:'a',name:'old',amount:1}]}; freeze(populated);
 assert.equal(settings.updateExpenseItem(populated,'monthlyExpenses','a',{name:'new',amount:0}).state.monthlyExpenses[0].name,'new');
 assert.deepEqual(settings.removeExpenseItem(populated,'monthlyExpenses','a').state.monthlyExpenses,[]);
 assert.equal(settings.addExpenseItem(s,'bad',{name:'x',amount:0},id).ok,false);
});

test('category mutations protect system rows and delete with reassignment and rule cleanup', () => {
 const s=freeze(base()); assert.equal(settings.addCategory(s,'식비',id).ok,false);
 const added=settings.addCategory(s,'  취미  ',id); assert.equal(added.state.categories.at(-1).name,'취미');
 assert.equal(settings.renameCategory(s,'other-expense','x').ok,false); assert.equal(settings.deleteCategory(s,'other-expense').ok,false);
 const renamed=settings.renameCategory(s,'food','먹거리'); assert.equal(renamed.state.categories.find(c=>c.id==='food').name,'먹거리');
 const deleted=settings.deleteCategory(s,'food').state; assert.equal(deleted.transactions[1].categoryId,'other-expense'); assert.deepEqual(deleted.merchantRules,[]);
});

test('rules and apply counts', () => {
 const s=freeze(base()); assert.equal(settings.setCategoryRule(s,'  SHOP  ','food').state.merchantRules.at(-1).key,'shop');
 assert.equal(settings.setCategoryRule(s,'','food').ok,false); assert.equal(settings.setCategoryRule(s,'x','other-income').ok,false);
 assert.equal(settings.deleteRule(s,'CAFE X').state.merchantRules.length,0);
 const applied=settings.applyRulesToState(s); assert.equal(applied.changed,1); assert.equal(applied.state.transactions[0].categoryId,'food'); assert.equal(settings.applyRulesToState(applied.state).changed,0);
});

test('change category one/all and reject invalid targets', () => {
 const s=freeze(base()); const one=settings.changeCategory(s,'1','transport'); assert.equal(one.changed,1); assert.equal(one.state.transactions[1].categoryId,'food');
 const all=settings.changeCategory(s,'1','transport',{scope:'all'}); assert.equal(all.changed,2); assert.equal(all.state.transactions[1].categoryId,'transport'); assert.deepEqual(all.state.merchantRules.at(-1),{key:'cafe x',categoryId:'transport'});
 assert.equal(all.state.transactions[2].categoryId,'other-income'); assert.equal(settings.changeCategory(s,'3','food').ok,false); assert.equal(settings.changeCategory(s,'1','missing').ok,false);
});
