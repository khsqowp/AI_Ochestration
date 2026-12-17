import { h } from '../lib/dom.mjs';
import { openDialog, confirmDialog } from '../lib/dialog.mjs';
import { changeCategory } from '../settings.mjs';
import { MAX_EXPENSE_AMOUNT } from '../../calculator.mjs';
import { categoryChangePlan, isDuplicateNewEntry, ruleCategoryFor } from './helpers.mjs';

const dateKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export async function openEditDialog(store, txId = null, opts = {}) {
  const state = store.get(), old = txId == null ? null : state.transactions.find((tx) => tx.id === txId);
  if (txId != null && !old) return;
  return openDialog({ title: old ? '결제 내역 수정' : '결제 내역 추가', build(body, { close }) {
    const form = h('form', {}, h('label', {}, '날짜', h('input', { name: 'date', type: 'date', required: true, value: old?.date || dateKey() })), h('label', {}, '시간', h('input', { name: 'time', type: 'time', value: old?.time || '' })), h('label', {}, '상호', h('input', { name: 'note', maxlength: 80, required: true, value: old?.note || '' })), h('label', {}, '금액', h('input', { name: 'amount', type: 'number', min: 1, max: MAX_EXPENSE_AMOUNT, step: 1, required: true, value: old?.amount || '' })), h('label', {}, '카테고리', h('select', { name: 'categoryId' }, state.categories.filter((c) => c.kind === 'expense').map((c) => h('option', { value: c.id, selected: c.id === (old?.categoryId || state.categories.find((x) => x.kind === 'expense')?.id || 'other-expense') }, c.name)))), h('label', {}, '더치페이 인원', h('input', { name: 'splitCount', type: 'number', min: 2, max: 20, step: 1, value: old?.splitCount || '' })), h('p', { role: 'status', 'aria-live': 'polite' }), h('button', { type: 'submit', class: 'btn btn-primary' }, '저장'), old ? h('button', { type: 'button', class: 'btn btn-danger', onclick: async () => { if (await confirmDialog('이 결제 내역을 삭제할까요?')) { store.update((s) => ({ ...s, transactions: s.transactions.filter((tx) => tx.id !== old.id) })); close(); } } }, '삭제') : null);
    const error = form.querySelector('[aria-live]'), save = form.querySelector('[type="submit"]'), category = form.elements.categoryId, noteInput = form.elements.note;
    let categoryTouched = false;
    category.addEventListener('change', () => { categoryTouched = true; });
    const suggest = () => { if (!old && !categoryTouched) { const id = ruleCategoryFor(store.get(), noteInput.value); if (id && [...category.options].some((option) => option.value === id)) { category.value = id; error.textContent = '저장된 규칙 적용됨'; } } };
    noteInput.addEventListener('change', suggest); noteInput.addEventListener('blur', suggest);
    const validate = () => { const d=form.elements.date.value, rawAmount=form.elements.amount.value, amount=Number(rawAmount), note=form.elements.note.value.trim(), split=form.elements.splitCount.value; const message=!/^\d{4}-\d{2}-\d{2}$/.test(d)?'날짜를 입력하세요':!rawAmount||!Number.isSafeInteger(amount)||amount<1||amount>MAX_EXPENSE_AMOUNT?'금액은 1 이상 정수로 입력하세요':note.length>80?'상호는 80자 이하여야 합니다':!note?'상호를 입력하세요':split&&(!/^\d+$/.test(split)||Number(split)<2||Number(split)>20)?'더치페이 인원은 2~20명입니다':''; error.textContent=message; save.disabled=!!message; };
    form.addEventListener('input', validate);
    form.addEventListener('submit', async (e) => { e.preventDefault(); validate(); if(save.disabled)return; const s=store.get(), previous=s.transactions.find((tx)=>tx.id===old?.id); const tx={...(previous||{}),id:previous?.id||crypto.randomUUID(),date:form.elements.date.value,type:'expense',amount:Number(form.elements.amount.value),categoryId:category.value,note:noteInput.value.trim(),...(form.elements.time.value?{time:form.elements.time.value}:{})}; const split=form.elements.splitCount.value; if(split)tx.splitCount=Number(split);else delete tx.splitCount; if(!form.elements.time.value)delete tx.time;
      if (!previous && isDuplicateNewEntry(s, tx) && !await confirmDialog('같은 날짜·상호·금액의 내역이 이미 있습니다. 그래도 추가할까요?')) return;
      let scope='one'; const plan=previous&&categoryChangePlan(s, previous.id, tx.categoryId); if(plan?.needsPrompt) { scope=await openDialog({ title: `같은 상호 ${plan.sameMerchantCount}건도 모두 변경할까요?`, build(dialogBody, { close }) { dialogBody.append(h('p', {}, `같은 상호 ${plan.sameMerchantCount}건도 모두 변경할까요?`), h('button', { type: 'button', onclick: () => close('one') }, '이 건만'), h('button', { type: 'button', onclick: () => close('all') }, '같은 상호 모두 변경 + 규칙 저장'), h('button', { type: 'button', onclick: () => close(null) }, '취소')); } }); if (!scope) return; }
      const result=store.update((current)=>{ let next={...current,transactions:previous?current.transactions.map((x)=>x.id===previous.id?{...x,...tx}:x):[...current.transactions,tx]}; if(previous&&tx.categoryId!==previous.categoryId) { const changed=changeCategory(next, previous.id, tx.categoryId, {scope}); if(!changed.ok)return changed; next=changed.state; } return next; }); if(result?.ok===false) { error.textContent=result.error; return; } close();
    }); body.append(form); validate(); form.elements.date.focus();
  } });
}
