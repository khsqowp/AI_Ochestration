import test from 'node:test'; import assert from 'node:assert/strict';
import { sanitizeState } from '../public/persistence.mjs';
import { DEFAULT_SALARY } from '../public/calculator.mjs';
test('sanitizeState salary defaults and explicit zero/null semantics', () => {
  assert.equal(sanitizeState({}).salary, DEFAULT_SALARY);
  assert.equal(sanitizeState({ salary: undefined }).salary, DEFAULT_SALARY);
  assert.equal(sanitizeState({ salary: null }).salary, 0);
  assert.equal(sanitizeState({ salary: 0 }).salary, 0);
});
