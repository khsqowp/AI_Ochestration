import { DEFAULT_SALARY, MAX_EXPENSE_AMOUNT, MAX_SALARY, MIN_SALARY, normalizeSalaryToStep } from './calculator.mjs';
import { normalizeMerchant, cleanSourceId } from './merchant.mjs';

export const STORAGE_KEY = 'salary-routine-calculator:v4';
export const PREVIOUS_STORAGE_KEY = 'salary-routine-calculator:v3';
export const LEGACY_STORAGE_KEY = 'salary-routine-calculator:v2';
const MAX_EXPENSE_ROWS = 100;
const MAX_CATEGORY_ROWS = 100;
const MAX_NAME_LENGTH = 80;

const DEFAULT_SAVINGS_PLANS = Object.freeze([
  Object.freeze({ id: 'saving-youth-step-up', name: '청년도약계좌', amount: 700_000 }),
  Object.freeze({ id: 'saving-pension', name: '저축 연금', amount: 180_000 }),
  Object.freeze({ id: 'saving-irp', name: 'IRP 계좌', amount: 100_000 }),
  Object.freeze({ id: 'saving-housing', name: '주택청약', amount: 100_000 }),
  Object.freeze({ id: 'saving-isa', name: 'ISA 계좌', amount: 180_000 }),
]);

const DEFAULT_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'expense-food', name: '식비', kind: 'expense' }),
  Object.freeze({ id: 'expense-housing', name: '주거', kind: 'expense' }),
  Object.freeze({ id: 'expense-transport', name: '교통', kind: 'expense' }),
  Object.freeze({ id: 'expense-shopping', name: '쇼핑', kind: 'expense' }),
  Object.freeze({ id: 'expense-subscription', name: '통신·구독', kind: 'expense' }),
  Object.freeze({ id: 'expense-cafe', name: '카페', kind: 'expense' }),
  Object.freeze({ id: 'expense-living', name: '생활', kind: 'expense' }),
  Object.freeze({ id: 'income-salary', name: '급여', kind: 'income' }),
  Object.freeze({ id: 'income-extra', name: '부수입', kind: 'income' }),
  Object.freeze({ id: 'other-expense', name: '기타 지출', kind: 'expense', system: true }),
  Object.freeze({ id: 'other-income', name: '기타 수입', kind: 'income', system: true }),
]);

// 기본 카테고리 시드 버전. 저장된 상태에 categorySeed < 2 이면 카페/생활을 "한 번만" 추가하고 2로 올린다.
// 플래그가 상태에 남으므로 사용자가 나중에 지운 카테고리는 되살아나지 않는다(목록 비교만 하면 삭제와 미시드를 구분 못 함).
const CATEGORY_SEED = 2;
const SEEDED_IN_V2 = Object.freeze(['expense-cafe', 'expense-living']);

export function currentMonthKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function createDefaultState() {
  return {
    salary: DEFAULT_SALARY,
    monthlyExpenses: [],
    annualExpenses: [],
    savingsPlans: DEFAULT_SAVINGS_PLANS.map((item) => ({ ...item })),
    categories: DEFAULT_CATEGORIES.map((category) => ({ ...category })),
    transactions: [],
    ledgerMonth: currentMonthKey(),
    categorySeed: CATEGORY_SEED,
  };
}

export function sanitizeState(value) {
  if (!value || typeof value !== 'object') return createDefaultState();
  const defaults = createDefaultState();
  const rawSalary = Number(value.salary);
  const salary = Number.isFinite(rawSalary)
    ? normalizeSalaryToStep(Math.min(MAX_SALARY, Math.max(MIN_SALARY, rawSalary)))
    : DEFAULT_SALARY;
  const categories = sanitizeCategories(value.categories, Array.isArray(value.categories), Number(value.categorySeed) >= CATEGORY_SEED);
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const ledgerMonth = isMonthKey(value.ledgerMonth) ? value.ledgerMonth : defaults.ledgerMonth;
  const state = {
    salary,
    monthlyExpenses: sanitizeExpenses(value.monthlyExpenses),
    annualExpenses: sanitizeExpenses(value.annualExpenses),
    savingsPlans: value.savingsPlans === undefined
      ? DEFAULT_SAVINGS_PLANS.map((item) => ({ ...item }))
      : sanitizeSavingsPlans(value.savingsPlans),
    categories,
    transactions: sanitizeTransactions(value.transactions, categoryMap),
    ledgerMonth,
    categorySeed: CATEGORY_SEED,
  };
  const merchantRules = sanitizeMerchantRules(value.merchantRules, categoryMap);
  if (merchantRules.length) state.merchantRules = merchantRules;
  if (Array.isArray(value.dashboardAllocation)) {
    const seen = new Set();
    const rows = value.dashboardAllocation.slice(0, 12).flatMap((row, index) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
      const name = cleanName(row.name, 30), percent = Number(row.percent);
      if (!name || !Number.isFinite(percent) || percent < 0 || percent > 100) return [];
      let id = cleanId(row.id, `alloc-${index}`);
      if (seen.has(id)) id = `alloc-${index}`;
      if (seen.has(id)) id = `alloc-${index}-${index}`;
      seen.add(id);
      return [{ id, name, percent: Math.round(percent * 10) / 10 }];
    });
    if (rows.length && rows.reduce((sum, row) => sum + Math.round(row.percent * 10), 0) === 1000) state.dashboardAllocation = rows;
  }
  return state;
}

function sanitizeMerchantRules(rows, categories) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  return rows.slice(0, 500).flatMap((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
    const key = normalizeMerchant(row.key), category = categories.get(String(row.categoryId));
    if (!key || seen.has(key) || category?.kind !== 'expense') return [];
    seen.add(key);
    return [{ key, categoryId: category.id }];
  });
}

function sanitizeSavingsPlans(rows) {
  if (!Array.isArray(rows)) return [];
  const seenIds = new Set();
  return rows.slice(0, MAX_EXPENSE_ROWS).flatMap((row, index) => {
    if (!row || typeof row !== 'object') return [];
    const amount = Number(row.amount);
    const name = cleanName(row.name, MAX_NAME_LENGTH);
    if (!name || !Number.isSafeInteger(amount) || amount < 0 || amount > MAX_EXPENSE_AMOUNT) return [];
    let id = cleanId(row.id, `restored-saving-${index}`);
    if (seenIds.has(id)) id = `restored-saving-${index}-${seenIds.size}`;
    seenIds.add(id);
    return [{ id, name, amount }];
  });
}

function sanitizeCategories(rows, hasStoredCategories, seeded) {
  const categories = [];
  const ids = new Set();
  const names = new Set();
  const source = Array.isArray(rows)
    ? rows.slice(0, MAX_CATEGORY_ROWS)
    : DEFAULT_CATEGORIES;

  for (const row of source) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof row.id === 'string' ? row.id.trim().slice(0, 100) : '';
    const name = cleanName(row.name, 40);
    const systemKind = id === 'other-income' ? 'income' : id === 'other-expense' ? 'expense' : null;
    const kind = systemKind ?? (row.kind === 'income' || row.kind === 'expense' ? row.kind : null);
    const isSystem = systemKind !== null;
    const canonicalName = isSystem ? (kind === 'income' ? '기타 수입' : '기타 지출') : name;
    if (!id || !canonicalName || !kind || ids.has(id) || names.has(`${kind}:${canonicalName.toLocaleLowerCase()}`)) continue;
    categories.push({ id, name: canonicalName, kind, ...(isSystem ? { system: true } : {}) });
    ids.add(id);
    names.add(`${kind}:${canonicalName.toLocaleLowerCase()}`);
  }

  if (!hasStoredCategories) return DEFAULT_CATEGORIES.map((category) => ({ ...category }));
  for (const fallback of DEFAULT_CATEGORIES.filter(({ system }) => system)) {
    if (!ids.has(fallback.id)) categories.push({ ...fallback });
  }
  if (!seeded) {
    for (const seed of DEFAULT_CATEGORIES.filter(({ id }) => SEEDED_IN_V2.includes(id))) {
      if (!ids.has(seed.id) && !names.has(`${seed.kind}:${seed.name}`) && categories.length < MAX_CATEGORY_ROWS) categories.push({ ...seed });
    }
  }
  return categories;
}

function sanitizeExpenses(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, MAX_EXPENSE_ROWS).flatMap((row, index) => {
    if (!row || typeof row !== 'object') return [];
    const amount = Number(row.amount);
    const name = cleanName(row.name, MAX_NAME_LENGTH);
    if (!name || !Number.isSafeInteger(amount) || amount < 0 || amount > MAX_EXPENSE_AMOUNT) return [];
    const id = cleanId(row.id, `restored-expense-${index}`);
    return [{ id, name, amount }];
  });
}

function sanitizeTransactions(rows, categories) {
  if (!Array.isArray(rows)) return [];
  const seenIds = new Set();
  return rows.slice(0, MAX_EXPENSE_ROWS * 100).flatMap((row, index) => {
    if (!row || typeof row !== 'object') return [];
    const type = row.type === 'income' || row.type === 'expense' ? row.type : null;
    const date = typeof row.date === 'string' && isDateKey(row.date) ? row.date : null;
    const amount = Number(row.amount);
    if (!type || !date || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_EXPENSE_AMOUNT) return [];
    let id = cleanId(row.id, `restored-transaction-${index}`);
    if (seenIds.has(id)) id = `restored-transaction-${index}-${seenIds.size}`;
    seenIds.add(id);
    const requested = categories.get(String(row.categoryId));
    const fallbackId = type === 'income' ? 'other-income' : 'other-expense';
    const category = requested?.kind === type ? requested : categories.get(fallbackId);
    const transaction = {
      id,
      date,
      type,
      amount,
      categoryId: category.id,
      note: cleanName(row.note, MAX_NAME_LENGTH),
    };
    if (typeof row.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time)) transaction.time = row.time;
    if (Number.isInteger(row.splitCount) && row.splitCount >= 2 && row.splitCount <= 20) transaction.splitCount = row.splitCount;
    const sourceId = cleanSourceId(row.sourceId);
    if (sourceId) transaction.sourceId = sourceId;
    if (typeof row.importId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.importId)) transaction.importId = row.importId.toLowerCase();
    return [transaction];
  });
}

function cleanId(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : fallback;
}

function cleanName(value, maxLength) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

function isMonthKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5));
  return month >= 1 && month <= 12;
}

function isDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function loadStateWithRecovery(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    if (!store) return { state: createDefaultState(), recovery: null, storageUnavailable: true };
    const current = store.getItem(STORAGE_KEY);
    if (current !== null) {
      try {
        return restoreStoredValue(current, STORAGE_KEY);
      } catch {
        return {
          state: createDefaultState(),
          recovery: { key: STORAGE_KEY, raw: current },
          storageUnavailable: false,
        };
      }
    }

    for (const key of [PREVIOUS_STORAGE_KEY, LEGACY_STORAGE_KEY]) {
      const legacy = store.getItem(key);
      if (legacy === null) continue;
      try {
        const restored = restoreStoredValue(legacy, key);
        if (restored.recovery) return restored;
        const migrated = restored.state;
        store.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return { state: migrated, recovery: null, storageUnavailable: false };
      } catch {
        return { state: createDefaultState(), recovery: { key, raw: legacy }, storageUnavailable: false };
      }
    }
    return { state: createDefaultState(), recovery: null, storageUnavailable: false };
  } catch {
    return { state: createDefaultState(), recovery: null, storageUnavailable: true };
  }
}

function parseStoredState(raw) {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError('Saved data must be a JSON object.');
  }
  return parsed;
}

function restoreStoredValue(raw, key) {
  const parsed = parseStoredState(raw);
  const state = sanitizeState(parsed);
  if (hasSanitizationLoss(parsed, state)) {
    return { state: createDefaultState(), recovery: { key, raw }, storageUnavailable: false };
  }
  return { state, recovery: null, storageUnavailable: false };
}

function hasSanitizationLoss(raw, state) {
  if (Object.hasOwn(raw, 'salary') && Number(raw.salary) !== state.salary) return true;

  const rowKeys = ['monthlyExpenses', 'annualExpenses', 'savingsPlans', 'categories', 'transactions'];
  for (const key of rowKeys) {
    if (!Object.hasOwn(raw, key)) continue;
    const source = raw[key];
    let restored = state[key];
    // 시드로 새로 붙은 기본 카테고리는 유실이 아니다.
    if (key === 'categories' && !(Number(raw.categorySeed) >= CATEGORY_SEED) && Array.isArray(source)) {
      restored = restored.filter((c) => !SEEDED_IN_V2.includes(c.id) || source.some((r) => String(r?.id ?? '').trim() === c.id));
    }
    if (!Array.isArray(source) || source.length !== restored.length) return true;

    for (let index = 0; index < source.length; index++) {
      const row = source[index];
      const saved = restored[index];
      if (!row || typeof row !== 'object' || Array.isArray(row)) return true;
      if (row.id !== undefined && String(row.id).trim().slice(0, 100) !== saved.id) return true;

      if (key === 'monthlyExpenses' || key === 'annualExpenses' || key === 'savingsPlans') {
        if (cleanName(row.name, MAX_NAME_LENGTH) !== String(row.name ?? '')
          || Number(row.amount) !== saved.amount
          || !Number.isSafeInteger(Number(row.amount))) return true;
      } else if (key === 'categories') {
        if ((!saved.system && cleanName(row.name, 40) !== String(row.name ?? ''))
          || row.kind !== saved.kind
          || String(row.id ?? '').trim().slice(0, 100) !== saved.id) return true;
      } else {
        if (row.date !== saved.date || row.type !== saved.type
          || Number(row.amount) !== saved.amount
          || String(row.categoryId) !== saved.categoryId
          || (Object.hasOwn(row, 'note') && cleanName(row.note, MAX_NAME_LENGTH) !== String(row.note ?? ''))) return true;
      }
    }
  }
  return false;
}

export function loadState(storage) {
  return loadStateWithRecovery(storage).state;
}

export function saveState(state, storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    if (!store) return false;
    store.setItem(STORAGE_KEY, JSON.stringify(sanitizeState(state)));
    return true;
  } catch {
    return false;
  }
}
