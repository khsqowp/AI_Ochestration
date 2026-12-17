export const MIN_SALARY = 0;
export const MAX_SALARY = 5_000_000;
export const SALARY_STEP = 100_000;
export const DEFAULT_SALARY = 2_500_000;
export const MAX_EXPENSE_AMOUNT = 1_000_000_000_000;
export const PRESET_SALARIES = Object.freeze([0, 1_000_000, 1_500_000, 2_000_000, 2_500_000, 3_000_000, 3_500_000, 5_000_000]);

export const ROUTINE_BUCKETS = Object.freeze([
  Object.freeze({ key: 'save', icon: '🌱', label: '저축투자', percent: 40, description: '미래를 위한 저축과 투자' }),
  Object.freeze({ key: 'emergency', icon: '🛟', label: '비상금', percent: 5, description: '예상하지 못한 지출을 위한 여유' }),
  Object.freeze({ key: 'culture', icon: '🎨', label: '문화', percent: 5, description: '취미와 문화생활에 쓰는 비용' }),
  Object.freeze({ key: 'living', icon: '🏠', label: '생활', percent: 50, description: '주거·식비·교통 등 생활비' }),
]);

export function parseSalaryInput(input) {
  const digits = String(input).replace(/[^0-9]/g, '');
  if (digits === '') return MIN_SALARY;
  const value = Number(digits);
  return Math.min(MAX_SALARY, Math.max(MIN_SALARY, value));
}

export function normalizeSalaryToStep(salary) {
  const bounded = Math.min(MAX_SALARY, Math.max(MIN_SALARY, Number(salary) || 0));
  return Math.min(MAX_SALARY, Math.round(bounded / SALARY_STEP) * SALARY_STEP);
}

export function allocateSalary(salary) {
  if (!Number.isInteger(salary) || salary < MIN_SALARY || salary > MAX_SALARY) {
    throw new RangeError(`salary must be an integer from ${MIN_SALARY} through ${MAX_SALARY}.`);
  }

  const buckets = ROUTINE_BUCKETS.map((bucket) => ({
    ...bucket,
    amount: Math.floor((salary * bucket.percent) / 100),
  }));

  return {
    salary,
    buckets,
    total: buckets.reduce((sum, bucket) => sum + bucket.amount, 0),
  };
}

export function projectSavings(allocation) {
  const monthlySavings = allocation.buckets.find(({ key }) => key === 'save')?.amount;
  if (!Number.isInteger(monthlySavings) || monthlySavings < 0) {
    throw new TypeError('allocation must contain a non-negative integer save bucket.');
  }
  const oneYear = monthlySavings * 12;
  return { oneYear, twoYears: oneYear * 2, threeYears: oneYear * 3 };
}

export function summarizeExpenses(allocation, state) {
  const monthlyTotal = sumExpenseItems(state.monthlyExpenses);
  const annualTotal = sumExpenseItems(state.annualExpenses);
  const annualMonthlyReserve = Math.ceil(annualTotal / 12);
  const fixedMonthlyBurden = monthlyTotal + annualMonthlyReserve;
  const livingBudget = allocation.buckets.find(({ key }) => key === 'living')?.amount ?? 0;
  return {
    monthlyTotal,
    annualTotal,
    annualMonthlyReserve,
    fixedMonthlyBurden,
    livingBudget,
    livingRemainder: livingBudget - fixedMonthlyBurden,
  };
}

export function summarizeSavingsPlan(savingsPlans, allocation) {
  const monthlyTotal = Array.isArray(savingsPlans)
    ? savingsPlans.reduce((sum, item) => {
      const amount = Number(item?.amount);
      return Number.isSafeInteger(amount) && amount >= 0 ? sum + amount : sum;
    }, 0)
    : 0;
  const savingsAllocation = allocation.buckets.find(({ key }) => key === 'save')?.amount ?? 0;
  return {
    monthlyTotal,
    annualTotal: monthlyTotal * 12,
    savingsAllocation,
    remainder: savingsAllocation - monthlyTotal,
  };
}

export function transactionShare(tx) {
  return tx.splitCount ? Math.round(tx.amount / tx.splitCount) : tx.amount;
}

export function summarizeLedger(transactions, categories, month) {
  const monthTransactions = transactions.filter(({ date }) => date.slice(0, 7) === month);
  const income = monthTransactions.reduce((sum, item) => item.type === 'income' ? sum + transactionShare(item) : sum, 0);
  const expenses = monthTransactions.reduce((sum, item) => item.type === 'expense' ? sum + transactionShare(item) : sum, 0);
  const byCategory = categories.flatMap((category) => {
    const amount = monthTransactions.reduce((sum, item) => (
      item.categoryId === category.id ? sum + transactionShare(item) : sum
    ), 0);
    return amount > 0 ? [{ ...category, amount }] : [];
  });
  return {
    income,
    expenses,
    net: income - expenses,
    transactions: monthTransactions,
    byCategory,
  };
}

function sumExpenseItems(items) {
  if (!Array.isArray(items)) return 0;
  return items.reduce((sum, item) => {
    const amount = Number(item?.amount);
    return Number.isSafeInteger(amount) && amount >= 0 ? sum + amount : sum;
  }, 0);
}

export function formatWon(amount) {
  if (!Number.isFinite(amount)) throw new TypeError('amount must be finite.');
  return amount.toLocaleString('ko-KR');
}

export function serializeRoutine(allocation, projection = projectSavings(allocation), state = {}) {
  const expenses = summarizeExpenses(allocation, state);
  const savingsPlans = Array.isArray(state.savingsPlans) ? state.savingsPlans : [];
  const monthlyRows = Array.isArray(state.monthlyExpenses) ? state.monthlyExpenses : [];
  const annualRows = Array.isArray(state.annualExpenses) ? state.annualExpenses : [];
  const lines = [
    '[지니노트 월급 루틴]',
    `월급: ${formatWon(allocation.salary)}원`,
    ...allocation.buckets.map(({ icon, label, percent, amount }) => `${icon} ${label} ${percent}% - ${formatWon(amount)}원`),
    `월 고정지출: ${formatWon(expenses.monthlyTotal)}원`,
    ...monthlyRows.map(({ name, amount }) => `  · ${name}: ${formatWon(amount)}원/월`),
    `연간 결제 합계: ${formatWon(expenses.annualTotal)}원/년`,
    ...annualRows.map(({ name, amount }) => `  · ${name}: ${formatWon(amount)}원/년`),
    `연간 결제 적립액: ${formatWon(expenses.annualMonthlyReserve)}원/월`,
    `생활비 배정 후 잔액: ${formatWon(expenses.livingRemainder)}원`,
    `3년 뒤 모이는 돈: ${formatWon(projection.threeYears)}원`,
    ...(savingsPlans.length ? [
      '월 저축 계획:',
      ...savingsPlans.map(({ name, amount }) => `  · ${name}: ${formatWon(amount)}원/월`),
      `  월 저축 계획 합계: ${formatWon(summarizeSavingsPlan(savingsPlans, allocation).monthlyTotal)}원`,
    ] : []),
    '지니노트 | zini.note',
  ];
  return lines.join('\n');
}
