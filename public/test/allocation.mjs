import { allocateSalary, normalizeSalaryToStep, MIN_SALARY, MAX_SALARY } from '../calculator.mjs';

export const ALLOCATION_MAX_ROWS = 12;
export function defaultAllocation(salary) {
  const allocation = allocateSalary(normalizeSalaryToStep(Math.min(MAX_SALARY, Math.max(MIN_SALARY, Number(salary) || 0))));
  return allocation.buckets.map(({ key, label, percent, amount }) => ({ id: key, name: label, percent, amount }));
}
export function validateAllocation(rows) {
  const errors = [];
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > ALLOCATION_MAX_ROWS) errors.push('분배 항목은 1개 이상 12개 이하여야 합니다.');
  const list = Array.isArray(rows) ? rows : [];
  for (const row of list) {
    if (!row || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 30) errors.push('이름은 1~30자여야 합니다.');
    const p = Number(row?.percent);
    if (!Number.isFinite(p) || p < 0 || p > 100 || Math.round(p * 10) !== p * 10) errors.push('비율은 소수점 한 자리까지 0~100이어야 합니다.');
  }
  const totalTenths = list.reduce((sum, row) => sum + (Number.isFinite(Number(row?.percent)) ? Math.round(Number(row.percent) * 10) : 0), 0);
  if (totalTenths !== 1000) errors.push('비율 합계는 100%여야 합니다.');
  return { ok: errors.length === 0, totalTenths, total: totalTenths / 10, remaining: 100 - totalTenths / 10, errors };
}
export function computeAllocation(salary, rows) {
  const tenths = rows.map((row) => Math.round(row.percent * 10));
  const allocation = rows.map((row, i) => ({ id: row.id, name: row.name, percent: tenths[i] / 10, amount: Math.floor(salary * tenths[i] / 1000) }));
  return { rows: allocation, unallocated: salary - allocation.reduce((sum, row) => sum + row.amount, 0) };
}
