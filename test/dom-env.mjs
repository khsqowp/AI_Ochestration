import { JSDOM } from 'jsdom';

// 브라우저 전역(document/Node/Event)을 jsdom으로 세운다. UI 모듈은 호출 시점에 전역 document를 쓰므로 import 순서와 무관하다.
export function installDom(html = '<!doctype html><body></body>') {
  const dom = new JSDOM(html, { url: 'http://localhost/' });
  const { window } = dom;
  for (const key of ['document', 'Node', 'Event', 'HTMLElement', 'HTMLInputElement']) Object.defineProperty(globalThis, key, { value: window[key] ?? window.document, configurable: true, writable: true });
  return dom;
}
export const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
