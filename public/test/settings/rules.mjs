import { h } from '../lib/dom.mjs';
import { confirmDialog } from '../lib/dialog.mjs';
import { previewRules } from '../../merchant.mjs';
import { setCategoryRule, deleteRule, applyRulesToState } from '../settings.mjs';
export default { id: 'rules', title: '상호명 → 카테고리 규칙', render(el, { store }) {
 const rows = h('div'), message = h('p', { 'aria-live': 'polite' }), error = h('p', { class: 'field-error', 'aria-live': 'polite' });
 const run = fn => { const r = store.update(fn); error.textContent = r.ok === false ? r.error : ''; };
 const refresh = state => { rows.replaceChildren(); const cats = state.categories.filter(c => c.kind === 'expense'); for (const rule of state.merchantRules ?? []) { const id = `rule-${rule.key}`, select = h('select', { id, onchange: () => run(s => setCategoryRule(s, rule.key, select.value)) }, cats.map(c => h('option', { value: c.id, selected: c.id === rule.categoryId }, c.name))); rows.append(h('div', {}, h('label', { for: id }, rule.key), select, h('button', { type: 'button', onclick: async () => { if (await confirmDialog(`'${rule.key}' 규칙을 삭제할까요?`, { danger: true })) run(s => deleteRule(s, rule.key)); } }, '삭제'))); } };
 const merchantId = 'new-rule-merchant', categoryId = 'new-rule-category', merchant = h('input', { id: merchantId }), category = h('select', { id: categoryId });
 const refreshCats = state => { category.replaceChildren(...state.categories.filter(c => c.kind === 'expense').map(c => h('option', { value: c.id }, c.name))); };
 el.append(rows, h('form', { onsubmit: e => { e.preventDefault(); run(s => setCategoryRule(s, merchant.value, category.value)); } }, h('label', { for: merchantId }, '상호명'), merchant, h('label', { for: categoryId }, '카테고리'), category, h('button', { type: 'submit' }, '추가')), h('button', { type: 'button', onclick: async () => { const n = previewRules(store.get().transactions, store.get().merchantRules ?? []); if (!n) { message.textContent = '변경할 내역이 없습니다'; return; } if (await confirmDialog(`규칙을 적용하면 ${n}건의 분류가 바뀝니다. 진행할까요?`)) { run(applyRulesToState); message.textContent = `${n}건 변경됨`; } } }, '규칙 다시 적용'), message, error);
 const refreshAll = s => { refresh(s); refreshCats(s); }; refreshAll(store.get()); return store.subscribe(refreshAll);
} };
