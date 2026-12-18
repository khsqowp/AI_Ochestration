import { h } from '../lib/dom.mjs';
import { confirmDialog } from '../lib/dialog.mjs';
import { formatWon } from '../data.mjs';
import { addExpenseItem, updateExpenseItem, removeExpenseItem, monthlyEquivalent, annualBreakdown } from '../settings.mjs';

export default { id: 'annual', title: '연회비/연간 결제 항목', render(el, { store }) {
  const list = 'annualExpenses', rows = h('div'), total = h('footer'), error = h('p', { class: 'field-error', 'aria-live': 'polite' });
  const update = (mutation, ...args) => { const result = store.update(state => mutation(state, ...args)); error.textContent = result.ok === false ? result.error : ''; };
  const refresh = state => { const items = state[list] ?? []; rows.replaceChildren();
    for (const item of items) { const nameId = `${list}-${item.id}-name`, amountId = `${list}-${item.id}-amount`, name = h('input', { id: nameId, value: item.name }), amount = h('input', { id: amountId, type: 'number', min: 0, step: 1, value: item.amount });
      rows.append(h('div', {}, h('label', { for: nameId }, '이름'), name, h('label', { for: amountId }, '연 금액'), amount, h('span', {}, `월 ${formatWon(monthlyEquivalent(item.amount))}`), h('button', { type: 'button', onclick: () => update(updateExpenseItem, list, item.id, { name: name.value, amount: Number(amount.value) }) }, '저장'), h('button', { type: 'button', onclick: async () => { if (await confirmDialog('이 항목을 삭제할까요?', { danger: true })) update(removeExpenseItem, list, item.id); } }, '삭제')));
    }
    const sum = items.reduce((n, item) => n + item.amount, 0), b = annualBreakdown(items); total.textContent = `연 합계 ${formatWon(sum)} · 월 적립액 ${formatWon(b.total)}` + (b.roundingGap > 0 ? ` (항목별 월 환산은 각각 원 단위로 올림해 합이 ${formatWon(b.itemsSum)}이지만, 월 적립액은 연 합계÷12를 한 번만 올림하므로 ${formatWon(b.roundingGap)} 적습니다)` : '');
  };
  const nameId = `${list}-new-name`, amountId = `${list}-new-amount`, name = h('input', { id: nameId }), amount = h('input', { id: amountId, type: 'number', min: 0, step: 1, value: 0 });
  el.append(h('h3', {}, '연회비/연간 결제 항목'), rows, total, h('form', { onsubmit: event => { event.preventDefault(); update(addExpenseItem, list, { name: name.value, amount: Number(amount.value) }); } }, h('label', { for: nameId }, '이름'), name, h('label', { for: amountId }, '연 금액'), amount, h('button', { type: 'submit' }, '항목 추가')), error);
  refresh(store.get()); return store.subscribe(refresh);
} };
