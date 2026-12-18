import { h } from '../lib/dom.mjs';
import { openDialog, confirmDialog } from '../lib/dialog.mjs';
import { validateAllocation, computeAllocation, defaultAllocation, ALLOCATION_MAX_ROWS } from '../allocation.mjs';
import { normalizeSalaryToStep } from '../../calculator.mjs';

export function buildAllocationForm(el, store, { onDone = () => {} } = {}) {
  const state = store.get();
  let rows = (state.dashboardAllocation || defaultAllocation(state.salary)).map(({ id, name, percent }) => ({ id, name, percent }));
  const list = h('div', { class: 'allocation-rows' });
  const summary = h('p', { role: 'status', 'aria-live': 'polite' });
  const errors = h('p', { role: 'alert' });
  const form = h('form', {}, list, h('button', { type: 'button', onclick: () => { rows.push({ id: crypto.randomUUID(), name: '', percent: 0 }); draw(); } }, '행 추가'), summary, errors,
    h('button', { type: 'submit', class: 'btn btn-primary' }, '저장'),
    state.dashboardAllocation ? h('button', { type: 'button', onclick: async () => {
      if (await confirmDialog('저장한 분배 비율을 지우고 기본값으로 되돌릴까요?', { danger: true })) {
        store.update((current) => { const next = { ...current }; delete next.dashboardAllocation; return next; }); onDone();
      }
    } }, '기본값으로 되돌리기') : null);
  const save = form.querySelector('[type="submit"]'), add = form.querySelector('[type="button"]');
  // 목록(입력칸)은 행 추가/삭제 때만 다시 그린다. 타이핑 중에는 요약만 갱신해야 입력 포커스를 잃지 않는다.
  function drawList() {
    list.replaceChildren();
    rows.forEach((row, i) => {
      const label = (suffix) => `${row.name} ${suffix}`;
      const percent = h('input', { type: 'number', min: 0, max: 100, step: 0.1, value: row.percent, 'aria-label': label('비율'), oninput: (e) => { row.percent = Number(e.target.value); drawSummary(); } });
      const remove = h('button', { type: 'button', 'aria-label': label('삭제'), onclick: () => { rows.splice(i, 1); drawList(); drawSummary(); } }, '삭제');
      const name = h('input', { value: row.name, maxlength: 30, 'aria-label': '항목 이름', oninput: (e) => { row.name = e.target.value; percent.setAttribute('aria-label', label('비율')); remove.setAttribute('aria-label', label('삭제')); drawSummary(); } });
      list.append(h('div', { class: 'allocation-row' }, name, percent, remove));
    });
  }
  function drawSummary() {
    const check = validateAllocation(rows), computed = computeAllocation(normalizeSalaryToStep(state.salary), rows);
    summary.textContent = `합계 ${check.total}% · 남은 비율 ${check.remaining}% · 미배정 ${computed.unallocated.toLocaleString('ko-KR')}원`;
    errors.textContent = check.errors.join(' '); save.disabled = !check.ok; add.disabled = rows.length >= ALLOCATION_MAX_ROWS;
  }
  function draw() { drawList(); drawSummary(); }
  form.addEventListener('submit', (e) => {
    e.preventDefault(); if (!validateAllocation(rows).ok) return;
    store.update((current) => ({ ...current, dashboardAllocation: rows.map((row) => ({ id: row.id || crypto.randomUUID(), name: row.name.trim(), percent: Math.round(row.percent * 10) / 10 })) })); onDone();
  });
  el.append(form); draw();
  return form;
}

export async function openAllocationDialog(store) {
  return openDialog({ title: '월급 분배 설정', build(body, { close }) { buildAllocationForm(body, store, { onDone: close }); } });
}
