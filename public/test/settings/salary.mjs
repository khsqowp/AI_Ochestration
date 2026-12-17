import { h } from '../lib/dom.mjs';
import { formatWon } from '../data.mjs';
import { setSalary } from '../settings.mjs';

export default { id: 'salary', title: '월급', render(el, { store }) {
  const inputId = 'settings-salary', error = h('p', { class: 'field-error', 'aria-live': 'polite' });
  const input = h('input', { id: inputId, type: 'number', step: 100000, min: 0, max: 5000000 });
  const current = h('p');
  const refresh = state => { input.value = state.salary ?? 0; current.textContent = `현재 월급: ${formatWon(state.salary ?? 0)}`; };
  el.append(h('label', { for: inputId }, '월급'), input, current, error, h('button', { type: 'button', onclick: () => {
    const amount = Number(input.value), result = store.update(state => setSalary(state, amount));
    error.textContent = result.ok === false ? result.error : '';
  } }, '저장'));
  refresh(store.get()); return store.subscribe(refresh);
} };
