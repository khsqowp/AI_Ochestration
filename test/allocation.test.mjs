import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateSalary, normalizeSalaryToStep, MIN_SALARY, MAX_SALARY } from '../public/calculator.mjs';
import { defaultAllocation, validateAllocation, computeAllocation } from '../public/test/allocation.mjs';
import { buildDashboard, sampleView } from '../public/test/model.mjs';
import { createDefaultState } from '../public/persistence.mjs';

test('default allocation matches calculator buckets including floor rounding', () => {
  for (const salary of [0, 1_000_000, 2_500_000, 3_333_300, 5_000_000]) {
    const normalized = normalizeSalaryToStep(Math.min(MAX_SALARY, Math.max(MIN_SALARY, Number(salary) || 0)));
    assert.deepEqual(defaultAllocation(salary), allocateSalary(normalized).buckets.map(({key,label,percent,amount})=>({id:key,name:label,percent,amount})));
  }
});

test('allocation validation and integer tenths calculation', () => {
  assert.equal(validateAllocation([{name:'A',percent:60},{name:'B',percent:40}]).ok,true);
  for (const percent of [-1,101,NaN,20.55]) assert.equal(validateAllocation([{name:'A',percent},{name:'B',percent:100-percent}]).ok,false);
  assert.equal(validateAllocation(Array.from({length:13},()=>({name:'x',percent:0}))).ok,false);
  assert.equal(validateAllocation([{name:'',percent:100}]).ok,false);
  assert.deepEqual(computeAllocation(101,[{id:'a',name:'A',percent:33.3},{id:'b',name:'B',percent:66.7}]),{rows:[{id:'a',name:'A',percent:33.3,amount:33},{id:'b',name:'B',percent:66.7,amount:67}],unallocated:1});
});

test('dashboard uses valid override and displays unallocated amount', () => {
  const state=createDefaultState(); state.salary=1_000_000; state.dashboardAllocation=[{id:'a',name:'A',percent:33.3},{id:'b',name:'B',percent:66.7}];
  const view=buildDashboard(state,'2026-12','2026-12-16');
  assert.equal(view.allocationCustom,true); assert.equal(view.unallocated,0); assert.deepEqual(view.allocation.map(r=>r.amount),[333000,667000]);
  assert.equal(sampleView().allocationCustom,false); assert.equal(sampleView().unallocated,0);
});
