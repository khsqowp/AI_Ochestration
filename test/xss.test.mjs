import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const publicDir = path.resolve(import.meta.dirname, '../public');
const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])))).flat();
const files = await walk(publicDir);

test('static guard: no HTML-string sinks, eval, inline handlers/styles/scripts anywhere in public/', async () => {
  for (const file of files.filter((f) => /\.(mjs|js)$/.test(f))) {
    const text = await readFile(file, 'utf8');
    for (const [name, re] of Object.entries({ innerHTML: /\.innerHTML\s*[+]?=/, outerHTML: /\.outerHTML\s*=/, insertAdjacentHTML: /insertAdjacentHTML/, documentWrite: /document\.write/, eval: /\beval\(/, newFunction: /new Function\(/, setAttributeStyle: /setAttribute\(\s*['"]style['"]/, cssText: /\.cssText\s*=/ })) {
      assert.doesNotMatch(text, re, `${name} in ${path.relative(publicDir, file)}`);
    }
  }
  for (const file of files.filter((f) => f.endsWith('.html'))) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /<style\b|\sstyle\s*=|\son[a-z]+\s*=|javascript:/i, path.relative(publicDir, file));
    assert.doesNotMatch(text.replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/g, ''), /<script\b/i, `inline script in ${path.relative(publicDir, file)}`);
  }
});

test('root page renders hostile user strings (memo, merchant, category, expense names) as text only', async () => {
  const html = (await readFile(path.join(publicDir, 'index.html'), 'utf8')).replace(/<script\b[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { url: 'http://localhost/' });
  const { window } = dom;
  const evil = ['<img src=x onerror=window.__pwned=1>', '"><svg onload=window.__pwned=1>', '<script>window.__pwned=1</script>', "'-alert(1)-'"];
  window.localStorage.setItem('salary-routine-calculator:v4', JSON.stringify({
    salary: 2500000, ledgerMonth: '2026-12',
    monthlyExpenses: [{ id: 'm1', name: evil[0], amount: 1000 }], annualExpenses: [{ id: 'a1', name: evil[1], amount: 12000 }],
    savingsPlans: [{ id: 's1', name: evil[2], amount: 5000 }],
    categories: [{ id: 'c-evil', name: evil[3], kind: 'expense' }, { id: 'c-evil2', name: evil[0], kind: 'income' }, { id: 'other-expense', name: '기타 지출', kind: 'expense', system: true }, { id: 'other-income', name: '기타 수입', kind: 'income', system: true }],
    transactions: [{ id: 't1', date: '2026-12-05', type: 'expense', amount: 5800, categoryId: 'c-evil', note: evil[1] }, { id: 't2', date: '2026-12-06', type: 'income', amount: 100, categoryId: 'c-evil2', note: evil[0] }],
  }));
  const globals = { document: window.document, window, localStorage: window.localStorage, Node: window.Node, Event: window.Event, HTMLElement: window.HTMLElement, navigator: window.navigator, fetch: async () => ({ status: 401, ok: false, json: async () => ({}) }) };
  const saved = Object.fromEntries(Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  try {
    await import('../public/app.mjs?xss');
    await new Promise((r) => setTimeout(r, 100));
    window.document.querySelector('#ledger-tab')?.click();
    await new Promise((r) => setTimeout(r, 50));
    const doc = window.document;
    assert.equal(doc.querySelectorAll('img, svg, iframe, object, embed, script').length, 0, 'no element was created from user text');
    assert.equal(window.__pwned, undefined);
    const text = doc.body.textContent;
    assert.doesNotMatch(doc.querySelector('#storage-status').textContent, /읽지 못해/, 'state was loaded, not rejected');
    assert.ok(text.includes(evil[0]) || text.includes(evil[1]) || text.includes(evil[3]), 'hostile strings are visible as literal text somewhere');
    for (const el of doc.querySelectorAll('*')) for (const attr of el.attributes) assert.ok(!/^on/i.test(attr.name), `no ${attr.name} handler attribute on <${el.tagName}>`);
  } finally {
    for (const [key, descriptor] of Object.entries(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  }
});
