import { h } from '../lib/dom.mjs';
import { confirmDialog } from '../lib/dialog.mjs';
import { formatWon } from '../data.mjs';
import { addExpenseItem, updateExpenseItem, removeExpenseItem } from '../settings.mjs';

function renderExpenses(el, store, list, title, annual = false) {
  const rows = h('div'), total = h('p'), error = h('p', { class: 'field-error', 'aria-live': 'polite' });
  const update = (mutation, ...args) => { const result = store.update(state => mutation(state, ...args)); error.textContent = result.ok === false ? result.error : ''; };
  const refresh = state => {
    rows.replaceChildren(); const items = state[list] ?? [];
    for (const item of items) {
      const nameId = `${list}-${item.id}-name`, amountId = `${list}-${item.id}-amount`;
      const name = h('input', { id: nameId, value: item.name }), amount = h('input', { id: amountId, type: 'number', min: 0, step: 1, value: item.amount });
      rows.append(h('div', {}, h('label', { for: nameId }, '이름'), name, h('label', { for: amountId }, '금액'), amount,
        annual ? h('span', {}, `월 ${formatWon(Math.ceil(item.amount / 12))}`) : null,
        h('button', { type: 'button', onclick: () => update(updateExpenseItem, list, item.id, { name: name.value, amount: Number(amount.value) }) }, '저장'),
        h('button', { type: 'button', onclick: async () => { if (await confirmDialog('이 항목을 삭제할까요?', { danger: true })) update(removeExpenseItem, list, item.id); } }, '삭제')));
    }
    const sum = items.reduce((n, item) => n + item.amount, 0);
    total.textContent = annual ? `연 합계 ${formatWon(sum)} · 월 적립액 ${formatWon(Math.ceil(sum / 12))}` : `합계 ${formatWon(sum)}`;
  };
  const nameId = `${list}-new-name`, amountId = `${list}-new-amount`, name = h('input', { id: nameId }), amount = h('input', { id: amountId, type: 'number', min: 0, step: 1, value: 0 });
  el.append(h('h3', {}, title), rows, total, h('form', { onsubmit: event => { event.preventDefault(); update(addExpenseItem, list, { name: name.value, amount: Number(amount.value) }); } }, h('label', { for: nameId }, '이름'), name, h('label', { for: amountId }, '금액'), amount, h('button', { type: 'submit' }, '항목 추가')), error);
  refresh(store.get()); return store.subscribe(refresh);
}

export default { id: 'monthly', title: '월 고정액 항목', render(el, { store }) { renderExpenses(el, store, 'monthlyExpenses', '월 고정액 항목'); } };
