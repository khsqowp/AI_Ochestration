import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SALARY,
  MAX_SALARY,
  MIN_SALARY,
  PRESET_SALARIES,
  allocateSalary,
  formatWon,
  normalizeSalaryToStep,
  parseSalaryInput,
  projectSavings,
  summarizeSavingsPlan,
  summarizeLedger,
  summarizeExpenses,
  serializeRoutine,
} from '../public/calculator.mjs';
import { createDefaultState, loadState, loadStateWithRecovery, sanitizeState, saveState, STORAGE_KEY, LEGACY_STORAGE_KEY, PREVIOUS_STORAGE_KEY } from '../public/persistence.mjs';

test('default salary reproduces the observed 40/5/5/50 allocation', () => {
  const result = allocateSalary(DEFAULT_SALARY);
  assert.equal(DEFAULT_SALARY, 2_500_000);
  assert.deepEqual(result.buckets.map(({ key, percent, amount }) => ({ key, percent, amount })), [
    { key: 'save', percent: 40, amount: 1_000_000 },
    { key: 'emergency', percent: 5, amount: 125_000 },
    { key: 'culture', percent: 5, amount: 125_000 },
    { key: 'living', percent: 50, amount: 1_250_000 },
  ]);
  assert.equal(result.total, DEFAULT_SALARY);
});

test('each allocation floors to whole won independently', () => {
  const result = allocateSalary(1_500_001);
  assert.deepEqual(result.buckets.map(({ amount }) => amount), [600_000, 75_000, 75_000, 750_000]);
  assert.equal(result.total, 1_500_000);
});

test('manual input strips non-digits and permits zero through the maximum', () => {
  assert.equal(parseSalaryInput('2,500,000원'), 2_500_000);
  assert.equal(parseSalaryInput('1'), 1);
  assert.equal(parseSalaryInput('0'), 0);
  assert.equal(parseSalaryInput('1,000,000'), 1_000_000);
  assert.equal(parseSalaryInput('9,000,000'), MAX_SALARY);
  assert.equal(parseSalaryInput(''), 0);
  assert.equal(parseSalaryInput('abc'), 0);
});

test('salary input normalizes to 100,000 won steps', () => {
  assert.equal(normalizeSalaryToStep(1_550_000), 1_600_000);
  assert.equal(normalizeSalaryToStep(1_549_999), 1_500_000);
  assert.equal(normalizeSalaryToStep(12_345), 0);
  assert.equal(normalizeSalaryToStep(5_100_000), MAX_SALARY);
});

test('quick-select salaries include zero and retain common presets', () => {
  assert.ok(PRESET_SALARIES.includes(0));
  assert.ok(PRESET_SALARIES.includes(1_500_000));
  assert.ok(PRESET_SALARIES.includes(2_500_000));
});

test('savings projection is simple accumulation without compounding', () => {
  const projection = projectSavings(allocateSalary(2_500_000));
  assert.deepEqual(projection, { oneYear: 12_000_000, twoYears: 24_000_000, threeYears: 36_000_000 });
});

test('routine clipboard text preserves the observed content and won formatting', () => {
  const routine = allocateSalary(2_500_000);
  const projection = projectSavings(routine);
  assert.equal(formatWon(2_500_000), '2,500,000');
  assert.equal(serializeRoutine(routine, projection), [
    '[지니노트 월급 루틴]',
    '월급: 2,500,000원',
    '🌱 저축투자 40% - 1,000,000원',
    '🛟 비상금 5% - 125,000원',
    '🎨 문화 5% - 125,000원',
    '🏠 생활 50% - 1,250,000원',
    '월 고정지출: 0원',
    '연간 결제 합계: 0원/년',
    '연간 결제 적립액: 0원/월',
    '생활비 배정 후 잔액: 1,250,000원',
    '3년 뒤 모이는 돈: 36,000,000원',
    '지니노트 | zini.note',
  ].join('\n'));
});

test('copied routine includes named monthly and annual entries', () => {
  const allocation = allocateSalary(2_500_000);
  const text = serializeRoutine(allocation, projectSavings(allocation), {
    monthlyExpenses: [{ name: '통신비', amount: 55_000 }],
    annualExpenses: [{ name: '연간 구독', amount: 120_000 }],
  });
  assert.match(text, /통신비: 55,000원\/월/);
  assert.match(text, /연간 구독: 120,000원\/년/);
  assert.match(text, /생활비 배정 후 잔액: 1,185,000원/);
});

test('fixed monthly and annual charges reduce the living budget by their monthly burden', () => {
  const allocation = allocateSalary(2_500_000);
  const expenses = summarizeExpenses(allocation, {
    monthlyExpenses: [{ name: '통신비', amount: 55_000 }, { name: '구독', amount: 12_900 }],
    annualExpenses: [{ name: '연간 서비스', amount: 120_000 }],
  });
  assert.equal(expenses.monthlyTotal, 67_900);
  assert.equal(expenses.annualTotal, 120_000);
  assert.equal(expenses.annualMonthlyReserve, 10_000);
  assert.equal(expenses.fixedMonthlyBurden, 77_900);
  assert.equal(expenses.livingBudget, 1_250_000);
  assert.equal(expenses.livingRemainder, 1_172_100);
});

test('annual monthly reserve rounds upward to whole won and overspending remains visible', () => {
  const expenses = summarizeExpenses(allocateSalary(0), {
    monthlyExpenses: [{ name: '고정비', amount: 100 }],
    annualExpenses: [{ name: '연간비', amount: 1 }],
  });
  assert.equal(expenses.annualMonthlyReserve, 1);
  assert.equal(expenses.livingRemainder, -101);
});

test('default savings plan matches the supplied editable examples and flags excess over the 40 percent allocation', () => {
  const state = createDefaultState();
  const allocation = allocateSalary(2_500_000);
  assert.deepEqual(state.savingsPlans.map(({ name, amount }) => ({ name, amount })), [
    { name: '청년도약계좌', amount: 700_000 },
    { name: '저축 연금', amount: 180_000 },
    { name: 'IRP 계좌', amount: 100_000 },
    { name: '주택청약', amount: 100_000 },
    { name: 'ISA 계좌', amount: 180_000 },
  ]);
  assert.deepEqual(summarizeSavingsPlan(state.savingsPlans, allocation), {
    monthlyTotal: 1_260_000,
    annualTotal: 15_120_000,
    savingsAllocation: 1_000_000,
    remainder: -260_000,
  });
});

test('rejects salary values outside the supported integer range', () => {
  assert.throws(() => allocateSalary(2_500_000.5), /salary must be an integer/);
  assert.throws(() => allocateSalary(MAX_SALARY + 1), /salary must be an integer/);
  assert.equal(allocateSalary(0).total, 0);
});

test('localStorage persists salary and independent monthly and annual expense rows', () => {
  const storage = {
    data: new Map(),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const state = {
    salary: 2_500_000,
    monthlyExpenses: [{ id: 'm1', name: '통신비', amount: 55_000 }],
    annualExpenses: [{ id: 'a1', name: '도메인', amount: 120_000 }],
  };
  assert.equal(saveState(state, storage), true);
  assert.ok(storage.getItem(STORAGE_KEY));
  const loaded = loadState(storage);
  assert.equal(loaded.salary, state.salary);
  assert.deepEqual(loaded.monthlyExpenses, state.monthlyExpenses);
  assert.deepEqual(loaded.annualExpenses, state.annualExpenses);
  assert.equal(loaded.transactions.length, 0);
  assert.ok(loaded.categories.length > 0);
});

test('corrupt or unavailable localStorage falls back to clean defaults', () => {
  const corrupt = { getItem: () => '{bad json', setItem() {} };
  const defaults = loadState(corrupt);
  assert.equal(defaults.salary, DEFAULT_SALARY);
  assert.deepEqual(defaults.monthlyExpenses, []);
  assert.deepEqual(defaults.annualExpenses, []);
  assert.deepEqual(loadState({ getItem() { throw new Error('denied'); } }).annualExpenses, []);
  const unavailable = loadStateWithRecovery({ getItem() { throw new Error('denied'); } });
  assert.equal(unavailable.storageUnavailable, true);
  assert.equal(unavailable.recovery, null);
});

test('corrupt v4 data is exposed for recovery and is never overwritten during load', () => {
  const raw = '{broken private ledger data';
  const writes = [];
  const storage = {
    data: new Map([[STORAGE_KEY, raw]]),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { writes.push([key, String(value)]); this.data.set(key, String(value)); },
  };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.state, createDefaultState());
  assert.deepEqual(result.recovery, { key: STORAGE_KEY, raw });
  assert.deepEqual(writes, []);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test('corrupt legacy data is exposed for recovery and does not create a v4 default copy', () => {
  const raw = '{broken legacy ledger data';
  const writes = [];
  const storage = {
    data: new Map([[PREVIOUS_STORAGE_KEY, raw]]),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { writes.push([key, String(value)]); this.data.set(key, String(value)); },
  };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.recovery, { key: PREVIOUS_STORAGE_KEY, raw });
  assert.deepEqual(writes, []);
  assert.equal(storage.getItem(PREVIOUS_STORAGE_KEY), raw);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('valid JSON with an invalid saved-state root is also protected from replacement', () => {
  const raw = 'null';
  const storage = {
    data: new Map([[STORAGE_KEY, raw]]),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.recovery, { key: STORAGE_KEY, raw });
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test('empty saved value is treated as corrupt rather than an absent key', () => {
  const raw = '';
  const storage = {
    data: new Map([[STORAGE_KEY, raw]]),
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.recovery, { key: STORAGE_KEY, raw });
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test('v4 invalid fixed-expense rows are exposed instead of silently dropped', () => {
  const raw = JSON.stringify({
    salary: 2_500_000,
    monthlyExpenses: [
      { id: 'good', name: '통신비', amount: 50_000 },
      { id: 'bad', name: '잘못된 금액', amount: -10 },
    ],
    annualExpenses: [],
    savingsPlans: [],
    categories: createDefaultState().categories,
    transactions: [],
    ledgerMonth: '2026-11',
  });
  const storage = { getItem: (key) => key === STORAGE_KEY ? raw : null, setItem() { throw new Error('must not write'); } };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.recovery, { key: STORAGE_KEY, raw });
});

test('v4 invalid ledger transactions are exposed instead of silently dropped', () => {
  const raw = JSON.stringify({
    ...createDefaultState(),
    transactions: [{ id: 'bad', date: '2026-02-30', type: 'expense', amount: 100, categoryId: 'other-expense', note: '상품' }],
  });
  const storage = { getItem: (key) => key === STORAGE_KEY ? raw : null, setItem() { throw new Error('must not write'); } };
  const result = loadStateWithRecovery(storage);
  assert.deepEqual(result.recovery, { key: STORAGE_KEY, raw });
});

test('restored entries drop unsafe names, invalid amounts and control characters', () => {
  const storage = {
    getItem: () => JSON.stringify({
      salary: 2_500_000,
      monthlyExpenses: [
        { id: 'ok', name: '  통신\n비  ', amount: 55_000 },
        { id: 'bad', name: '잘못된 금액', amount: -1 },
        { id: 'large', name: '한도 초과', amount: 1_000_000_000_001 },
      ],
      annualExpenses: [],
    }),
  };
  assert.deepEqual(sanitizeState(JSON.parse(storage.getItem(STORAGE_KEY))).monthlyExpenses, [{ id: 'ok', name: '통신 비', amount: 55_000 }]);
});

test('ledger monthly summary separates income, expenses, net and category totals', () => {
  const categories = [
    { id: 'food', name: '식비', kind: 'expense' },
    { id: 'salary', name: '급여', kind: 'income' },
  ];
  const transactions = [
    { id: 't1', date: '2026-11-01', type: 'income', amount: 2_500_000, categoryId: 'salary' },
    { id: 't2', date: '2026-11-02', type: 'expense', amount: 13_500, categoryId: 'food' },
    { id: 't3', date: '2026-11-03', type: 'expense', amount: 5_000, categoryId: 'food' },
    { id: 't4', date: '2026-10-31', type: 'expense', amount: 99_000, categoryId: 'food' },
  ];
  assert.deepEqual(summarizeLedger(transactions, categories, '2026-11'), {
    income: 2_500_000,
    expenses: 18_500,
    net: 2_481_500,
    transactions: transactions.slice(0, 3),
    byCategory: [
      { id: 'food', name: '식비', kind: 'expense', amount: 18_500 },
      { id: 'salary', name: '급여', kind: 'income', amount: 2_500_000 },
    ],
  });
});

test('localStorage persists custom categories and ledger entries', () => {
  const storage = {
    data: new Map(),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const state = {
    salary: 0,
    monthlyExpenses: [],
    annualExpenses: [],
    savingsPlans: [],
    categories: [
      { id: 'food', name: '외식', kind: 'expense' },
      { id: 'other-income', name: '기타 수입', kind: 'income', system: true },
      { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true },
    ],
    transactions: [{ id: 'sale', date: '2026-11-10', type: 'income', amount: 5_000, categoryId: 'other-income', note: '환급' }],
    ledgerMonth: '2026-11',
    categorySeed: 2,
  };
  assert.equal(saveState(state, storage), true);
  assert.deepEqual(loadState(storage), state);
});

test('savings plan rows persist and invalid restored rows are removed', () => {
  const storage = {
    data: new Map(),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const state = createDefaultState();
  state.savingsPlans = [{ id: 'isa', name: 'ISA 계좌', amount: 180_000 }];
  assert.equal(saveState(state, storage), true);
  assert.deepEqual(loadState(storage).savingsPlans, state.savingsPlans);
  storage.setItem(STORAGE_KEY, JSON.stringify({ savingsPlans: [
    { id: 'good', name: '연금', amount: 100_000 },
    { id: 'bad', name: '잘못된 금액', amount: -1 },
    { id: 'bad-name', name: '  ', amount: 30_000 },
  ] }));
  assert.deepEqual(sanitizeState(JSON.parse(storage.getItem(STORAGE_KEY))).savingsPlans, [{ id: 'good', name: '연금', amount: 100_000 }]);
});

test('legacy v2 salary-plan data migrates without losing amounts', () => {
  const storage = {
    data: new Map([[LEGACY_STORAGE_KEY, JSON.stringify({
      salary: 3_200_000,
      monthlyExpenses: [{ id: 'm', name: '통신비', amount: 60_000 }],
      annualExpenses: [{ id: 'a', name: '도메인', amount: 120_000 }],
    })]]),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const migrated = loadState(storage);
  assert.equal(migrated.salary, 3_200_000);
  assert.deepEqual(migrated.monthlyExpenses, [{ id: 'm', name: '통신비', amount: 60_000 }]);
  assert.deepEqual(migrated.annualExpenses, [{ id: 'a', name: '도메인', amount: 120_000 }]);
  assert.ok(storage.getItem(STORAGE_KEY));
  assert.equal(migrated.transactions.length, 0);
  assert.ok(migrated.categories.length > 0);
  assert.equal(migrated.savingsPlans.length, 5);
});

test('previous v3 state migrates salary, fixed costs, ledger and savings examples', () => {
  const storage = {
    data: new Map([[PREVIOUS_STORAGE_KEY, JSON.stringify({
      salary: 2_700_000,
      monthlyExpenses: [{ id: 'm', name: '통신비', amount: 50_000 }],
      annualExpenses: [],
      categories: [
        { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true },
        { id: 'other-income', name: '기타 수입', kind: 'income', system: true },
      ],
      transactions: [{ id: 't', date: '2026-11-01', type: 'expense', amount: 5_000, categoryId: 'other-expense' }],
      ledgerMonth: '2026-11',
    })]]),
    getItem(key) { return this.data.get(key) ?? null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const migrated = loadState(storage);
  assert.equal(migrated.salary, 2_700_000);
  assert.deepEqual(migrated.monthlyExpenses, [{ id: 'm', name: '통신비', amount: 50_000 }]);
  assert.equal(migrated.transactions.length, 1);
  assert.equal(migrated.savingsPlans.length, 5);
  assert.ok(storage.getItem(STORAGE_KEY));
});

test('deleted custom categories reassign existing records to the same-type fallback', () => {
  const storage = {
    getItem: () => JSON.stringify({
      categories: [{ id: 'other-expense', name: 'Other', kind: 'expense', system: true }],
      transactions: [{ id: 't', date: '2026-11-10', type: 'expense', amount: 100, categoryId: 'deleted-category' }],
    }),
  };
  const restored = sanitizeState(JSON.parse(storage.getItem(STORAGE_KEY)));
  assert.equal(restored.transactions[0].categoryId, 'other-expense');
  assert.equal(restored.transactions[0].type, 'expense');
});

test('transactionShare applies dutch-pay shares to ledger totals and categories', async () => {
  const { transactionShare } = await import('../public/calculator.mjs');
  const shared = { id: 's', date: '2026-11-01', type: 'expense', amount: 1000, categoryId: 'food', splitCount: 3 };
  assert.equal(transactionShare(shared), 333);
  assert.equal(transactionShare({ ...shared, splitCount: undefined }), 1000);
  assert.deepEqual(summarizeLedger([shared], [{ id: 'food', name: '식비', kind: 'expense' }], '2026-11'), {
    income: 0, expenses: 333, net: -333, transactions: [shared],
    byCategory: [{ id: 'food', name: '식비', kind: 'expense', amount: 333 }],
  });
});
