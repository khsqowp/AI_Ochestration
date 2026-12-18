import { sanitizeState } from '../../persistence.mjs';
import { queueSync } from '../../sync.mjs';

export function createStore({ initial, statusEl, sanitize = sanitizeState, sync = queueSync }) {
  let current = sanitize(initial);
  const subscribers = new Set();
  return {
    get() { return current; },
    // 서버 병합 결과를 화면에 반영한다(다시 서버로 보내지 않는다).
    replace(next) { const previous = current; current = sanitize(next); for (const subscriber of subscribers) subscriber(current, previous); },
    subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); },
    update(fn) {
      const result = fn(current);
      const r = result && !Object.hasOwn(result, 'ok') && Object.hasOwn(result, 'transactions')
        ? { ok: true, state: result }
        : result;
      if (r?.ok === false) return r;
      const previous = current;
      const next = sanitize(r.state);
      current = next;
      for (const subscriber of subscribers) subscriber(next, previous);
      sync(next, statusEl);
      return { ...r, state: next };
    },
  };
}
