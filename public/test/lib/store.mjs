import { sanitizeState } from '../../persistence.mjs';
import { queueSync } from '../../sync.mjs';

export function createStore({ initial, statusEl, sanitize = sanitizeState, sync = queueSync }) {
  let current = sanitize(initial);
  const subscribers = new Set();
  return {
    get() { return current; },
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
