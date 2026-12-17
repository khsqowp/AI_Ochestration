import { h } from './dom.mjs';

let nextId = 0;
export function openDialog({ title, className = '', build }) {
  const previousFocus = document.activeElement;
  const id = `dlg-title-${++nextId}`;
  const el = h('dialog', { class: `dlg ${className}`.trim(), 'aria-labelledby': id });
  const heading = h('h2', { id }, title);
  const closeButton = h('button', { type: 'button', 'aria-label': '닫기', onclick: () => api.close() }, '×');
  const body = h('div', { class: 'dlg-body', tabindex: '-1' });
  const api = { close(result) { el.close(); el._result = result; }, el, body };
  el.append(h('header', {}, heading, closeButton), body);
  document.body.append(el);
  build(body, api);
  const focusable = () => [...el.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  const promise = new Promise((resolve) => {
    el.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); body.focus(); return; }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
    });
    el.addEventListener('close', () => { el.remove(); previousFocus?.focus?.(); resolve(el._result); });
  });
  el.showModal();
  (focusable()[0] ?? body).focus();
  return promise;
}

export function confirmDialog(message, { ok = '확인', cancel = '취소', danger = false } = {}) {
  return openDialog({ title: message, build(body, { close }) {
    body.append(h('p', {}, message));
    const cancelButton = h('button', { type: 'button', class: 'btn btn-secondary', autofocus: danger, onclick: () => close(false) }, cancel);
    const okButton = h('button', { type: 'button', class: danger ? 'btn btn-danger' : 'btn btn-primary', onclick: () => close(true) }, ok);
    body.append(cancelButton, okButton);
  } }).then(Boolean);
}
