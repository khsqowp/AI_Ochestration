import { MAX_EXPENSE_AMOUNT, MIN_SALARY, MAX_SALARY, SALARY_STEP } from '../calculator.mjs';
import { normalizeMerchant, upsertRule, applyRules } from '../merchant.mjs';

// 앱의 다른 곳(대화상자 등)과 같은 ID 생성기. 호출부가 makeId를 안 넘겨도 동작한다.
const newId = () => crypto.randomUUID();
const fail = (error) => ({ ok: false, error });
const nameValue = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const validName = (value, max) => { const name = nameValue(value, max); return name ? name : null; };
const validAmount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_EXPENSE_AMOUNT;
const validCategory = (state, id) => state.categories?.find(c => c.id === id && c.kind === 'expense');
const listName = (list) => list === 'monthlyExpenses' || list === 'annualExpenses';

export function setSalary(state, n) {
  return Number.isInteger(n) && n >= MIN_SALARY && n <= MAX_SALARY && n % SALARY_STEP === 0
    ? { ok: true, state: { ...state, salary: n } } : fail('월급은 10만 원 단위로 0~500만 원 사이에서 입력해 주세요.');
}
export function monthlyEquivalent(amount) { return Math.ceil(amount / 12); }
// 연 항목의 월 환산: 각 항목은 원 단위 올림, 월 적립액은 "연 합계를 12로 나눠 한 번 올림"한다.
// 항목별 올림의 합(itemsSum)은 월 적립액(total)보다 최대 항목 수 - 1원까지 클 수 있어 그 차이(roundingGap)를 따로 보여준다.
export function annualBreakdown(items) {
  const rows = items.map((item) => ({ id: item.id, monthly: monthlyEquivalent(item.amount) }));
  const itemsSum = rows.reduce((n, row) => n + row.monthly, 0);
  const total = monthlyEquivalent(items.reduce((n, item) => n + item.amount, 0));
  return { rows, itemsSum, total, roundingGap: itemsSum - total };
}
export function addExpenseItem(state, list, item, makeId = newId) {
  const name = validName(item?.name, 80);
  if (!listName(list)) return fail('지출 항목을 확인해 주세요.');
  if (!name) return fail('이름을 입력해 주세요.');
  if (!validAmount(item?.amount)) return fail('금액은 0 이상 안전한 정수로 입력해 주세요.');
  return { ok: true, state: { ...state, [list]: [...(state[list] ?? []), { id: makeId(), name, amount: item.amount }] } };
}
export function updateExpenseItem(state, list, id, item) {
  const name = validName(item?.name, 80);
  if (!listName(list)) return fail('지출 항목을 확인해 주세요.');
  if (!name) return fail('이름을 입력해 주세요.');
  if (!validAmount(item?.amount)) return fail('금액은 0 이상 안전한 정수로 입력해 주세요.');
  if (!(state[list] ?? []).some(x => x.id === id)) return fail('지출 항목을 찾을 수 없습니다.');
  return { ok: true, state: { ...state, [list]: state[list].map(x => x.id === id ? { ...x, name, amount: item.amount } : x) } };
}
export function removeExpenseItem(state, list, id) {
  if (!listName(list) || !(state[list] ?? []).some(x => x.id === id)) return fail('지출 항목을 찾을 수 없습니다.');
  return { ok: true, state: { ...state, [list]: state[list].filter(x => x.id !== id) } };
}
export function addCategory(state, value, makeId = newId) {
  const name = validName(value, 40);
  if (!name) return fail('카테고리 이름을 입력해 주세요.');
  if (state.categories.some(c => c.kind === 'expense' && c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return fail('이미 있는 카테고리입니다.');
  return { ok: true, state: { ...state, categories: [...state.categories, { id: makeId(), name, kind: 'expense' }] } };
}
export function renameCategory(state, id, value) {
  const old = state.categories.find(c => c.id === id), name = validName(value, 40);
  if (!old || old.system) return fail('기본 카테고리는 변경할 수 없습니다.');
  if (!name) return fail('카테고리 이름을 입력해 주세요.');
  if (state.categories.some(c => c.id !== id && c.kind === old.kind && c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return fail('이미 있는 카테고리입니다.');
  return { ok: true, state: { ...state, categories: state.categories.map(c => c.id === id ? { ...c, name } : c) } };
}
export function deleteCategory(state, id) {
  const cat = state.categories.find(c => c.id === id);
  if (!cat || cat.system) return fail('기본 카테고리는 삭제할 수 없습니다.');
  return { ok: true, state: { ...state, categories: state.categories.filter(c => c.id !== id), transactions: state.transactions.map(t => t.categoryId === id ? { ...t, categoryId: 'other-expense' } : t), ...(state.merchantRules ? { merchantRules: state.merchantRules.filter(r => r.categoryId !== id) } : {}) } };
}
export function setCategoryRule(state, merchant, categoryId) {
  if (!validCategory(state, categoryId)) return fail('지출 카테고리를 선택해 주세요.');
  const key = normalizeMerchant(merchant);
  if (!key) return fail('가맹점 이름을 입력해 주세요.');
  return { ok: true, state: { ...state, merchantRules: upsertRule(state.merchantRules ?? [], key, categoryId) } };
}
export function deleteRule(state, key) { const normalized = normalizeMerchant(key); return { ok: true, state: { ...state, ...(state.merchantRules ? { merchantRules: state.merchantRules.filter(r => r.key !== normalized) } : {}) } }; }
export function applyRulesToState(state) { const result = applyRules(state.transactions ?? [], state.merchantRules ?? []); return { state: result.changed ? { ...state, transactions: result.transactions } : state, changed: result.changed }; }
export function changeCategory(state, txId, categoryId, { scope = 'one' } = {}) {
  const tx = state.transactions.find(t => t.id === txId), category = validCategory(state, categoryId);
  if (!tx || tx.type !== 'expense') return fail('지출 내역을 찾을 수 없습니다.');
  if (!category) return fail('지출 카테고리를 선택해 주세요.');
  if (scope !== 'one' && scope !== 'all') return fail('적용 범위를 확인해 주세요.');
  const key = normalizeMerchant(tx.note), transactions = state.transactions.map(t => t.id === txId || (scope === 'all' && t.type === 'expense' && key && normalizeMerchant(t.note) === key) ? { ...t, categoryId } : t);
  const changed = transactions.reduce((n, t, i) => n + (t.categoryId !== state.transactions[i].categoryId ? 1 : 0), 0);
  const rules = scope === 'all' && key ? upsertRule(state.merchantRules ?? [], key, categoryId) : state.merchantRules;
  return { ok: true, state: { ...state, transactions, ...(rules ? { merchantRules: rules } : {}) }, changed };
}
