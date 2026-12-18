import {
  DEFAULT_SALARY,
  MAX_EXPENSE_AMOUNT,
  MAX_SALARY,
  MIN_SALARY,
  PRESET_SALARIES,
  SALARY_STEP,
  allocateSalary,
  formatWon,
  normalizeSalaryToStep,
  parseSalaryInput,
  projectSavings,
  serializeRoutine,
  summarizeSavingsPlan,
  summarizeLedger,
  summarizeExpenses,
} from './calculator.mjs';
import { createDefaultState, currentMonthKey, loadStateWithRecovery, saveState } from './persistence.mjs';
import { flushSync, queueSync, setMergeHandler, syncOnLoad } from './sync.mjs';
import { installSyncBanner } from './sync-banner.mjs';

const salaryInput = document.querySelector('#salary-input');
const salarySlider = document.querySelector('#salary-slider');
const presetList = document.querySelector('#salary-presets');
const allocationList = document.querySelector('#allocation-list');
const projectionList = document.querySelector('#projection-list');
const summaryList = document.querySelector('#summary-list');
const monthlyExpenseList = document.querySelector('#monthly-expense-list');
const annualExpenseList = document.querySelector('#annual-expense-list');
const monthlyExpenseTotal = document.querySelector('#monthly-expense-total');
const annualExpenseTotal = document.querySelector('#annual-expense-total');
const annualReserveTotal = document.querySelector('#annual-reserve-total');
const savingsPlanList = document.querySelector('#savings-plan-list');
const savingsPlanForm = document.querySelector('#savings-plan-form');
const copyButton = document.querySelector('#copy-button');
const copyStatus = document.querySelector('#copy-status');
const storageStatus = document.querySelector('#storage-status');
const syncStatus = document.querySelector('#sync-status');
const storageRecovery = document.querySelector('#storage-recovery');
const recoveryExportButton = document.querySelector('#recovery-export');
const recoveryResetButton = document.querySelector('#recovery-reset');
const salaryPanel = document.querySelector('#salary-panel');
const ledgerPanel = document.querySelector('#ledger-panel');
const salaryTab = document.querySelector('#salary-tab');
const ledgerTab = document.querySelector('#ledger-tab');
const ledgerMonthInput = document.querySelector('#ledger-month');
const transactionForm = document.querySelector('#transaction-form');
const transactionType = document.querySelector('#transaction-type');
const transactionDate = document.querySelector('#transaction-date');
const transactionCategory = document.querySelector('#transaction-category');
const transactionList = document.querySelector('#transaction-list');
const transactionEmpty = document.querySelector('#transactions-empty');
const transactionCount = document.querySelector('#transaction-count');
const transactionSubmit = document.querySelector('#transaction-submit');
const transactionCancel = document.querySelector('#transaction-cancel');
const categoryForm = document.querySelector('#category-form');
const categoryList = document.querySelector('#category-list');
const categoryStatus = document.querySelector('#category-status');

const loadedState = loadStateWithRecovery();
const state = loadedState.state;
let recovery = loadedState.recovery;
let storageUnavailable = loadedState.storageUnavailable;
let salary = state.salary ?? DEFAULT_SALARY;
let ledgerMonth = state.ledgerMonth ?? currentMonthKey();
let editingTransactionId = null;
let copyResetTimer;

function persist() {
  state.salary = salary;
  state.ledgerMonth = ledgerMonth;
  if (recovery) {
    storageRecovery.hidden = false;
    storageStatus.textContent = '저장 데이터를 읽지 못해 원본을 보존했습니다. 내보내기 후 초기화하기 전까지 변경 사항은 저장되지 않습니다.';
    return;
  }
  if (storageUnavailable) {
    storageStatus.textContent = '브라우저 저장소에 접근할 수 없어 저장을 중지했습니다. 저장소 접근을 허용한 뒤 페이지를 새로고침하세요.';
    return;
  }
  storageStatus.textContent = saveState(state)
    ? '이 기기에 자동 저장됩니다. 입력 금액은 서버로 전송되지 않습니다.'
    : '브라우저 저장이 차단되어 새로고침하면 입력 내용이 사라질 수 있습니다.';
  queueSync(state, syncStatus);
}

recoveryExportButton.addEventListener('click', () => {
  if (!recovery) return;
  const blob = new Blob([recovery.raw], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${recovery.key.replace(/[^a-z0-9-]/gi, '-')}-recovery.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  recoveryResetButton.disabled = false;
  storageStatus.textContent = '원본 데이터 내보내기를 실행했습니다. 확인 후 초기화 버튼을 눌러 새 데이터로 시작할 수 있습니다.';
});

recoveryResetButton.addEventListener('click', () => {
  if (!recovery || recoveryResetButton.disabled) return;
  Object.assign(state, createDefaultState());
  salary = state.salary;
  ledgerMonth = state.ledgerMonth;
  recovery = null;
  editingTransactionId = null;
  storageRecovery.hidden = true;
  transactionDate.value = dateForMonth(ledgerMonth);
  render();
  persist();
});

function renderAllocations(allocation) {
  allocationList.replaceChildren(...allocation.buckets.map((bucket) => {
    const card = document.createElement('article');
    card.className = 'allocation-card';
    const top = document.createElement('div');
    top.className = 'allocation-top';
    const icon = document.createElement('span');
    icon.className = 'allocation-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = bucket.icon;
    const percent = document.createElement('span');
    percent.className = 'allocation-percent';
    percent.textContent = `${bucket.percent}%`;
    top.append(icon, percent);
    const title = document.createElement('h3');
    title.textContent = bucket.label;
    const description = document.createElement('p');
    description.className = 'allocation-description';
    description.textContent = bucket.description;
    const amount = document.createElement('p');
    amount.className = 'allocation-amount';
    amount.innerHTML = `<strong>${formatWon(bucket.amount)}</strong><span>원 / 월</span>`;
    const track = document.createElement('div');
    track.className = 'allocation-track';
    track.setAttribute('aria-label', `월급의 ${bucket.percent}%`);
    const fill = document.createElement('span');
    fill.style.width = `${bucket.percent}%`;
    track.append(fill);
    card.append(top, title, description, amount, track);
    return card;
  }));
}

function renderExpenseRows(kind, container) {
  const key = kind === 'monthly' ? 'monthlyExpenses' : 'annualExpenses';
  const suffix = kind === 'monthly' ? '원/월' : '원/년';
  container.replaceChildren(...state[key].map((item) => {
    const row = document.createElement('div');
    row.className = 'expense-row';
    row.dataset.expenseId = item.id;

    const name = document.createElement('input');
    name.type = 'text';
    name.value = item.name;
    name.maxLength = 80;
    name.setAttribute('aria-label', `${kind === 'monthly' ? '월간' : '연간'} 항목명`);
    name.addEventListener('change', () => {
      const nextName = name.value.trim().slice(0, 80);
      if (!nextName) {
        name.value = item.name;
        return;
      }
      item.name = nextName;
      persist();
    });

    const amount = document.createElement('input');
    amount.type = 'number';
    amount.inputMode = 'numeric';
    amount.min = '0';
    amount.step = '1';
    amount.max = String(MAX_EXPENSE_AMOUNT);
    amount.value = String(item.amount);
    amount.setAttribute('aria-label', `${item.name} 금액 ${suffix}`);
    amount.addEventListener('change', () => {
      item.amount = Math.min(MAX_EXPENSE_AMOUNT, Math.max(0, Math.floor(Number(amount.value) || 0)));
      amount.value = String(item.amount);
      persist();
      render();
    });

    const unit = document.createElement('span');
    unit.className = 'expense-unit';
    unit.textContent = suffix;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-expense';
    remove.textContent = '삭제';
    remove.setAttribute('aria-label', `${item.name} 항목 삭제`);
    remove.addEventListener('click', () => {
      state[key] = state[key].filter(({ id }) => id !== item.id);
      persist();
      render();
    });

    row.append(name, amount, unit, remove);
    return row;
  }));
}

function renderSavingsPlanRows() {
  savingsPlanList.replaceChildren(...state.savingsPlans.map((item) => {
    const row = document.createElement('div');
    row.className = 'savings-plan-row';
    const name = document.createElement('input');
    name.type = 'text';
    name.value = item.name;
    name.maxLength = 80;
    name.setAttribute('aria-label', '저축 항목명');
    name.addEventListener('change', () => {
      const nextName = name.value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
      if (!nextName) {
        name.value = item.name;
        return;
      }
      item.name = nextName;
      persist();
      render();
    });

    const amount = document.createElement('input');
    amount.type = 'number';
    amount.inputMode = 'numeric';
    amount.min = '0';
    amount.step = '1';
    amount.max = String(MAX_EXPENSE_AMOUNT);
    amount.value = String(item.amount);
    amount.setAttribute('aria-label', `${item.name} 월 저축 금액`);
    amount.addEventListener('change', () => {
      item.amount = Math.min(MAX_EXPENSE_AMOUNT, Math.max(0, Math.floor(Number(amount.value) || 0)));
      persist();
      render();
    });

    const unit = document.createElement('span');
    unit.className = 'expense-unit';
    unit.textContent = '원/월';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-expense';
    remove.textContent = '삭제';
    remove.setAttribute('aria-label', `${item.name} 저축 계획 삭제`);
    remove.addEventListener('click', () => {
      state.savingsPlans = state.savingsPlans.filter(({ id }) => id !== item.id);
      persist();
      render();
    });
    row.append(name, amount, unit, remove);
    return row;
  }));
}

function renderTransactionCategoryOptions(selectedId) {
  const kind = transactionType.value;
  const available = state.categories.filter((category) => category.kind === kind);
  const fallbackId = kind === 'income' ? 'other-income' : 'other-expense';
  transactionCategory.replaceChildren(...available.map((category) => {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    return option;
  }));
  transactionCategory.value = available.some(({ id }) => id === selectedId) ? selectedId : fallbackId;
}

function renderBreakdown(container, categories, kind) {
  const rows = categories.filter((category) => category.kind === kind);
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'breakdown-empty';
    empty.textContent = '이 달 기록이 없습니다.';
    container.replaceChildren(empty);
    return;
  }
  const maximum = Math.max(...rows.map(({ amount }) => amount));
  container.replaceChildren(...rows.map((category) => {
    const row = document.createElement('div');
    row.className = `breakdown-row ${kind}`;
    const name = document.createElement('span');
    name.textContent = category.name;
    const track = document.createElement('div');
    track.className = 'breakdown-track';
    const fill = document.createElement('span');
    fill.style.width = `${(category.amount / maximum) * 100}%`;
    track.append(fill);
    const amount = document.createElement('strong');
    amount.textContent = `${formatWon(category.amount)}원`;
    row.append(name, track, amount);
    return row;
  }));
}

function renderTransactionRows(monthSummary) {
  const categoryNames = new Map(state.categories.map(({ id, name }) => [id, name]));
  const originalOrder = new Map(state.transactions.map(({ id }, index) => [id, index]));
  const rows = [...monthSummary.transactions].sort((left, right) => (
    right.date.localeCompare(left.date) || originalOrder.get(right.id) - originalOrder.get(left.id)
  ));
  transactionCount.textContent = `${rows.length}건`;
  transactionEmpty.hidden = rows.length > 0;
  transactionList.replaceChildren(...rows.map((transaction) => {
    const row = document.createElement('article');
    row.className = 'transaction-row';
    const date = document.createElement('time');
    date.className = 'transaction-date';
    date.dateTime = transaction.date;
    date.textContent = transaction.date.slice(5).replace('-', '/');
    const title = document.createElement('div');
    title.className = 'transaction-title';
    const note = document.createElement('strong');
    note.textContent = transaction.note || categoryNames.get(transaction.categoryId) || '기록';
    const kind = document.createElement('span');
    kind.textContent = transaction.type === 'income' ? '수입' : '지출';
    title.append(note, kind);
    const category = document.createElement('span');
    category.className = 'transaction-category';
    category.textContent = categoryNames.get(transaction.categoryId) ?? '기타';
    const amount = document.createElement('strong');
    amount.className = `transaction-amount ${transaction.type}`;
    amount.textContent = `${transaction.type === 'income' ? '+' : '−'}${formatWon(transaction.amount)}원`;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'transaction-action';
    edit.textContent = '수정';
    edit.setAttribute('aria-label', `${note.textContent} 거래 수정`);
    edit.addEventListener('click', () => beginTransactionEdit(transaction));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'transaction-action delete';
    remove.textContent = '삭제';
    remove.setAttribute('aria-label', `${note.textContent} 거래 삭제`);
    remove.addEventListener('click', () => {
      state.transactions = state.transactions.filter(({ id }) => id !== transaction.id);
      if (editingTransactionId === transaction.id) cancelTransactionEdit();
      persist();
      render();
    });
    row.append(date, title, category, amount, edit, remove);
    return row;
  }));
}

function renderCategoryRows() {
  const ordered = [
    ...state.categories.filter(({ kind }) => kind === 'expense'),
    ...state.categories.filter(({ kind }) => kind === 'income'),
  ];
  categoryList.replaceChildren(...ordered.map((category) => {
    const row = document.createElement('div');
    row.className = 'category-item';
    const name = document.createElement('input');
    name.type = 'text';
    name.value = category.name;
    name.maxLength = 40;
    name.disabled = Boolean(category.system);
    name.setAttribute('aria-label', `${category.kind === 'income' ? '수입' : '지출'} 카테고리 이름`);
    name.addEventListener('change', () => {
      const nextName = name.value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);
      const duplicate = state.categories.some((candidate) => (
        candidate.id !== category.id && candidate.kind === category.kind && candidate.name.toLocaleLowerCase() === nextName.toLocaleLowerCase()
      ));
      if (!nextName || duplicate) {
        name.value = category.name;
        categoryStatus.textContent = duplicate ? '같은 종류에 이미 있는 이름입니다.' : '카테고리 이름을 비울 수 없습니다.';
        return;
      }
      category.name = nextName;
      categoryStatus.textContent = '이름을 바꿨습니다. 기존 거래 기록에도 반영됩니다.';
      persist();
      render();
    });
    const kind = document.createElement('span');
    kind.className = 'category-kind';
    kind.textContent = `${category.kind === 'income' ? '수입' : '지출'}${category.system ? ' · 기본' : ''}`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'category-delete';
    remove.textContent = category.system ? '필수' : '삭제';
    remove.disabled = Boolean(category.system);
    remove.setAttribute('aria-label', `${category.name} 카테고리 삭제`);
    remove.addEventListener('click', () => {
      const fallbackId = category.kind === 'income' ? 'other-income' : 'other-expense';
      let reassigned = 0;
      state.transactions = state.transactions.map((transaction) => {
        if (transaction.categoryId !== category.id) return transaction;
        reassigned++;
        return { ...transaction, categoryId: fallbackId };
      });
      state.categories = state.categories.filter(({ id }) => id !== category.id);
      categoryStatus.textContent = reassigned
        ? `${reassigned}건을 ${category.kind === 'income' ? '기타 수입' : '기타 지출'}로 옮기고 카테고리를 삭제했습니다.`
        : '카테고리를 삭제했습니다.';
      persist();
      render();
    });
    row.append(name, kind, remove);
    return row;
  }));
}

function renderLedger() {
  ledgerMonthInput.value = ledgerMonth;
  renderTransactionCategoryOptions(transactionCategory.value);
  const monthSummary = summarizeLedger(state.transactions, state.categories, ledgerMonth);
  document.querySelector('#ledger-income').textContent = `${formatWon(monthSummary.income)}원`;
  document.querySelector('#ledger-expenses').textContent = `${formatWon(monthSummary.expenses)}원`;
  const net = document.querySelector('#ledger-net');
  net.textContent = `${monthSummary.net < 0 ? '−' : ''}${formatWon(Math.abs(monthSummary.net))}원`;
  net.className = monthSummary.net < 0 ? 'negative-total' : 'positive-total';
  renderTransactionRows(monthSummary);
  renderBreakdown(document.querySelector('#expense-breakdown'), monthSummary.byCategory, 'expense');
  renderBreakdown(document.querySelector('#income-breakdown'), monthSummary.byCategory, 'income');
  renderCategoryRows();
}

function render() {
  const allocation = allocateSalary(salary);
  const projection = projectSavings(allocation);
  const expenses = summarizeExpenses(allocation, state);
  const savingsPlan = summarizeSavingsPlan(state.savingsPlans, allocation);

  if (document.activeElement !== salaryInput) salaryInput.value = formatWon(salary);
  salarySlider.value = String(salary);
  salarySlider.style.setProperty('--fill', `${MAX_SALARY === MIN_SALARY ? 0 : (salary / MAX_SALARY) * 100}%`);

  presetList.querySelectorAll('button').forEach((button) => {
    const selected = Number(button.dataset.salary) === salary;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });

  renderAllocations(allocation);
  projectionList.replaceChildren(...[
    ['1년 뒤', projection.oneYear],
    ['2년 뒤', projection.twoYears],
    ['3년 뒤', projection.threeYears],
  ].map(([label, amount]) => {
    const item = document.createElement('div');
    item.className = 'projection-item';
    item.innerHTML = `<span>${label}</span><strong>${formatWon(amount)}원</strong>`;
    return item;
  }));

  renderExpenseRows('monthly', monthlyExpenseList);
  renderExpenseRows('annual', annualExpenseList);
  monthlyExpenseTotal.textContent = `${formatWon(expenses.monthlyTotal)}원/월`;
  annualExpenseTotal.textContent = `${formatWon(expenses.annualTotal)}원/년`;
  annualReserveTotal.textContent = `${formatWon(expenses.annualMonthlyReserve)}원/월 적립`;
  renderSavingsPlanRows();
  document.querySelector('#savings-plan-total').textContent = `${formatWon(savingsPlan.monthlyTotal)}원/월`;
  document.querySelector('#savings-plan-available').textContent = `${formatWon(savingsPlan.savingsAllocation)}원/월`;
  const savingsDifference = document.querySelector('#savings-plan-difference');
  savingsDifference.textContent = `${savingsPlan.remainder < 0 ? '−' : ''}${formatWon(Math.abs(savingsPlan.remainder))}원/월`;
  savingsDifference.className = savingsPlan.remainder < 0 ? 'savings-over-plan' : 'savings-within-plan';
  document.querySelector('#savings-plan-warning').hidden = savingsPlan.remainder >= 0;

  summaryList.replaceChildren(...allocation.buckets.map((bucket) => {
    const row = document.createElement('div');
    row.className = 'summary-row';
    row.innerHTML = `<span>${bucket.icon} ${bucket.label} ${bucket.percent}%</span><strong>${formatWon(bucket.amount)}원</strong>`;
    return row;
  }));
  const expenseRow = document.createElement('div');
  expenseRow.className = 'summary-row';
  expenseRow.innerHTML = `<span>고정지출 월 부담</span><strong>−${formatWon(expenses.fixedMonthlyBurden)}원</strong>`;
  const remainder = document.createElement('div');
  remainder.className = `summary-row summary-total${expenses.livingRemainder < 0 ? ' over-budget' : ''}`;
  remainder.innerHTML = `<span>생활비 배정 후 잔액</span><strong>${expenses.livingRemainder < 0 ? '−' : ''}${formatWon(Math.abs(expenses.livingRemainder))}원</strong>`;
  const allocatedTotal = document.createElement('div');
  allocatedTotal.className = 'summary-row summary-muted';
  allocatedTotal.innerHTML = `<span>배분 합계</span><strong>${formatWon(allocation.total)}원</strong>`;
  const savingsPlanRow = document.createElement('div');
  savingsPlanRow.className = 'summary-row';
  savingsPlanRow.innerHTML = `<span>등록한 월 저축 계획</span><strong>${formatWon(savingsPlan.monthlyTotal)}원</strong>`;
  summaryList.append(savingsPlanRow, expenseRow, remainder, allocatedTotal);

  document.querySelector('#overspend-warning').hidden = expenses.livingRemainder >= 0;
  renderLedger();
  return { allocation, projection, expenses, savingsPlan };
}

function setSalary(value, { snap = true, save = true } = {}) {
  const bounded = Math.min(MAX_SALARY, Math.max(MIN_SALARY, Number(value) || 0));
  salary = snap ? normalizeSalaryToStep(bounded) : Math.floor(bounded);
  render();
  if (save) persist();
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `expense-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function currentDateKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function dateForMonth(month) {
  const today = currentDateKey();
  return today.slice(0, 7) === month ? today : `${month}-01`;
}

function shiftLedgerMonth(offset) {
  const [year, month] = ledgerMonth.split('-').map(Number);
  const shifted = new Date(year, month - 1 + offset, 1);
  ledgerMonth = `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
  if (editingTransactionId === null) transactionDate.value = dateForMonth(ledgerMonth);
  persist();
  render();
}

function beginTransactionEdit(transaction) {
  editingTransactionId = transaction.id;
  transactionType.value = transaction.type;
  renderTransactionCategoryOptions(transaction.categoryId);
  transactionDate.value = transaction.date;
  transactionForm.elements.namedItem('amount').value = String(transaction.amount);
  transactionForm.elements.namedItem('note').value = transaction.note;
  transactionSubmit.textContent = '변경 저장';
  transactionCancel.hidden = false;
  transactionForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function cancelTransactionEdit() {
  editingTransactionId = null;
  transactionForm.reset();
  transactionType.value = 'expense';
  transactionDate.value = dateForMonth(ledgerMonth);
  transactionForm.elements.namedItem('amount').value = '';
  transactionForm.elements.namedItem('note').value = '';
  transactionSubmit.textContent = '기록 추가';
  transactionCancel.hidden = true;
  renderTransactionCategoryOptions('other-expense');
}

function setActiveTab(tabName, { scroll = false } = {}) {
  const showLedger = tabName === 'ledger';
  salaryPanel.hidden = showLedger;
  ledgerPanel.hidden = !showLedger;
  salaryTab.classList.toggle('active', !showLedger);
  ledgerTab.classList.toggle('active', showLedger);
  salaryTab.setAttribute('aria-selected', String(!showLedger));
  ledgerTab.setAttribute('aria-selected', String(showLedger));
  salaryTab.tabIndex = showLedger ? -1 : 0;
  ledgerTab.tabIndex = showLedger ? 0 : -1;
  if (scroll) (showLedger ? ledgerPanel : salaryPanel).scrollIntoView({ behavior: 'smooth', block: 'start' });
}

for (const value of PRESET_SALARIES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.salary = String(value);
  button.textContent = value === 0 ? '0원' : `${Math.round(value / 10_000)}만`;
  button.addEventListener('click', () => setSalary(value));
  presetList.append(button);
}

for (const [formId, kind] of [['monthly-expense-form', 'monthly'], ['annual-expense-form', 'annual']]) {
  const form = document.querySelector(`#${formId}`);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const nameInput = form.elements.namedItem('name');
    const amountInput = form.elements.namedItem('amount');
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      return;
    }
    const amount = Math.min(MAX_EXPENSE_AMOUNT, Math.max(0, Math.floor(Number(amountInput.value) || 0)));
    const key = kind === 'monthly' ? 'monthlyExpenses' : 'annualExpenses';
    state[key].push({ id: makeId(), name: name.slice(0, 80), amount });
    persist();
    form.reset();
    amountInput.value = '0';
    render();
    nameInput.focus();
  });
}

savingsPlanForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const nameInput = savingsPlanForm.elements.namedItem('name');
  const amountInput = savingsPlanForm.elements.namedItem('amount');
  const name = nameInput.value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
  if (!name) {
    nameInput.focus();
    return;
  }
  const amount = Math.min(MAX_EXPENSE_AMOUNT, Math.max(0, Math.floor(Number(amountInput.value) || 0)));
  state.savingsPlans.push({ id: makeId(), name, amount });
  persist();
  savingsPlanForm.reset();
  amountInput.value = '0';
  render();
  nameInput.focus();
});

salaryTab.addEventListener('click', () => setActiveTab('salary'));
ledgerTab.addEventListener('click', () => setActiveTab('ledger'));
for (const [button, tab] of [[salaryTab, 'salary'], [ledgerTab, 'ledger']]) {
  button.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' || event.key === 'ArrowLeft' ? 'salary' : 'ledger';
    setActiveTab(next);
    (next === 'salary' ? salaryTab : ledgerTab).focus();
  });
}

document.querySelector('#jump-to-routine').addEventListener('click', () => {
  setActiveTab('salary');
  salaryPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  salaryPanel.classList.add('attention');
  window.setTimeout(() => salaryPanel.classList.remove('attention'), 1_200);
});

document.querySelector('#month-previous').addEventListener('click', () => shiftLedgerMonth(-1));
document.querySelector('#month-next').addEventListener('click', () => shiftLedgerMonth(1));
ledgerMonthInput.addEventListener('change', () => {
  if (!/^\d{4}-\d{2}$/.test(ledgerMonthInput.value)) {
    ledgerMonthInput.value = ledgerMonth;
    return;
  }
  ledgerMonth = ledgerMonthInput.value;
  if (editingTransactionId === null) transactionDate.value = dateForMonth(ledgerMonth);
  persist();
  render();
});

transactionType.addEventListener('change', () => renderTransactionCategoryOptions());
transactionForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const type = transactionType.value;
  const date = transactionDate.value;
  const amount = Number(form.elements.namedItem('amount').value);
  const note = form.elements.namedItem('note').value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
  const category = state.categories.find(({ id }) => id === transactionCategory.value);
  if (!category || category.kind !== type || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_EXPENSE_AMOUNT) {
    form.reportValidity();
    return;
  }
  const transaction = { id: editingTransactionId ?? makeId(), date, type, amount, categoryId: category.id, note };
  if (editingTransactionId) {
    const index = state.transactions.findIndex(({ id }) => id === editingTransactionId);
    if (index >= 0) state.transactions[index] = { ...state.transactions[index], ...transaction };
  } else {
    state.transactions.push(transaction);
  }
  ledgerMonth = date.slice(0, 7);
  cancelTransactionEdit();
  persist();
  render();
});
transactionCancel.addEventListener('click', () => {
  cancelTransactionEdit();
  render();
});

categoryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const nameInput = categoryForm.elements.namedItem('name');
  const name = nameInput.value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);
  const kind = categoryForm.elements.namedItem('kind').value;
  const duplicate = state.categories.some((category) => (
    category.kind === kind && category.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  ));
  if (!name || duplicate) {
    categoryStatus.textContent = duplicate ? '같은 종류에 이미 있는 이름입니다.' : '카테고리 이름을 입력하세요.';
    nameInput.focus();
    return;
  }
  state.categories.push({ id: makeId(), name, kind });
  categoryStatus.textContent = `${kind === 'income' ? '수입' : '지출'} 카테고리를 추가했습니다.`;
  categoryForm.reset();
  persist();
  render();
});

salaryInput.addEventListener('input', (event) => {
  setSalary(parseSalaryInput(event.currentTarget.value));
});
salaryInput.addEventListener('blur', () => {
  setSalary(normalizeSalaryToStep(parseSalaryInput(salaryInput.value)));
});
salarySlider.addEventListener('input', (event) => setSalary(Number(event.currentTarget.value)));

copyButton.addEventListener('click', async () => {
  const { allocation, projection } = render();
  const text = serializeRoutine(allocation, projection, state);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const temporary = document.createElement('textarea');
      temporary.value = text;
      temporary.setAttribute('readonly', '');
      temporary.style.position = 'fixed';
      temporary.style.opacity = '0';
      document.body.append(temporary);
      temporary.select();
      const copied = document.execCommand('copy');
      temporary.remove();
      if (!copied) throw new Error('Clipboard copy command failed.');
    }
    copyButton.textContent = '복사 완료';
    copyStatus.textContent = '급여, 저축 계획, 고정지출을 포함한 결과를 복사했습니다.';
  } catch {
    copyStatus.textContent = '클립보드 접근이 차단되었습니다. 브라우저 권한을 확인하세요.';
  }
  window.clearTimeout(copyResetTimer);
  copyResetTimer = window.setTimeout(() => {
    copyButton.textContent = '결과 복사';
    copyStatus.textContent = '';
  }, 2_000);
});

transactionDate.value = dateForMonth(ledgerMonth);
render();
persist();
salarySlider.step = String(SALARY_STEP);

installSyncBanner();
setMergeHandler((merged) => {
  if (recovery) return;
  Object.assign(state, merged);
  salary = state.salary;
  ledgerMonth = state.ledgerMonth;
  render();
  saveState(state);
});

syncOnLoad(state, syncStatus).then((serverState) => {
  if (!serverState || recovery) return;
  Object.assign(state, serverState);
  salary = state.salary;
  ledgerMonth = state.ledgerMonth;
  transactionDate.value = dateForMonth(ledgerMonth);
  render();
  persist();
});

window.addEventListener('pagehide', () => { void flushSync(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void flushSync();
});
