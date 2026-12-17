import { h } from '../lib/dom.mjs';
import { openDialog } from '../lib/dialog.mjs';
import sections from './registry.mjs';

export async function openSettings(store, ctx) {
  return openDialog({ title: '설정', build(body, { close }) {
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': '설정 항목' });
    const panel = h('section', { role: 'tabpanel', tabindex: 0 });
    let active = 0, unsubscribe = null;
    const select = (index, focus = false) => {
      unsubscribe?.(); unsubscribe = null;
      active = (index + sections.length) % sections.length;
      [...tabs.children].forEach((tab, i) => { tab.setAttribute('aria-selected', String(i === active)); tab.tabIndex = i === active ? 0 : -1; });
      panel.setAttribute('id', `settings-panel-${sections[active].id}`); panel.setAttribute('aria-labelledby', `settings-tab-${sections[active].id}`);
      panel.replaceChildren(); unsubscribe = sections[active].render(panel, { store, ctx, close }) ?? null;
      if (focus) tabs.children[active].focus();
    };
    sections.forEach((section, i) => tabs.append(h('button', { type: 'button', role: 'tab', id: `settings-tab-${section.id}`, 'aria-controls': `settings-panel-${section.id}`, 'aria-selected': 'false', tabindex: -1, onclick: () => select(i), onkeydown: e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); select(active + (e.key === 'ArrowRight' ? 1 : -1), true); } } }, section.title)));
    panel.setAttribute('id', `settings-panel-${sections[0].id}`); panel.setAttribute('aria-labelledby', `settings-tab-${sections[0].id}`);
    body.append(tabs, panel); select(0);
    body.closest('dialog').addEventListener('close', () => unsubscribe?.(), { once: true });
  } });
}
