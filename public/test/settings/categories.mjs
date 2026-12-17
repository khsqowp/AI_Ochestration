import { h } from '../lib/dom.mjs';
import { confirmDialog } from '../lib/dialog.mjs';
import { addCategory, renameCategory, deleteCategory } from '../settings.mjs';
export default { id: 'categories', title: '결제 카테고리', render(el, { store }) {
  const rows = h('div'), error = h('p', { 'aria-live': 'polite' });
  const run = fn => { const r = store.update(fn); error.textContent = r.ok === false ? r.error : ''; };
  const refresh = state => { rows.replaceChildren(); for (const c of state.categories.filter(x => x.kind === 'expense')) { const id = `cat-${c.id}`, input = h('input', { id, value: c.name, disabled: !!c.system }); rows.append(h('div', {}, h('label', { for: id }, c.name), input, c.system ? h('span', {}, '기본') : h('button', { type: 'button', onclick: () => run(s => renameCategory(s, c.id, input.value)) }, '저장'), !c.system ? h('button', { type: 'button', onclick: async () => { const tx = state.transactions.filter(t => t.categoryId === c.id).length, rules = (state.merchantRules ?? []).filter(r => r.categoryId === c.id).length; if (await confirmDialog(`내역 ${tx}건은 기타 지출로 이동하고 상호 규칙 ${rules}개가 삭제됩니다. 삭제할까요?`, { danger: true })) run(s => deleteCategory(s, c.id)); } }, '삭제') : null)); } };
  const id = 'new-category', input = h('input', { id }); el.append(rows, h('form', { onsubmit: e => { e.preventDefault(); run(s => addCategory(s, input.value)); } }, h('label', { for: id }, '카테고리 이름'), input, h('button', { type: 'submit' }, '추가')), error); refresh(store.get()); return store.subscribe(refresh);
} };
