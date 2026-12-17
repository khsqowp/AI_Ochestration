export function h(tag, attrs = {}, ...children) {
  return create(document.createElement(tag), attrs, children);
}

export function svg(tag, attrs = {}, ...children) {
  return create(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, children);
}

function create(el, attrs, children) {
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (key === 'class') el.setAttribute('class', value);
    else if (key === 'style' && value && typeof value === 'object') Object.assign(el.style, value);
    else if (/^on/i.test(key) && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value != null) el.setAttribute(key, String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) { el.replaceChildren(); }
export function $(sel, root = document) { return root.querySelector(sel); }
