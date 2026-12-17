export const normalizeMerchant = (name) => String(name ?? '').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
export const dupKey = (tx) => `${tx.date}|${normalizeMerchant(tx.note)}|${tx.amount}`;
export function findRule(rules, merchant) { const key = normalizeMerchant(merchant); return key ? rules.find((rule) => rule.key === key)?.categoryId ?? null : null; }
export function upsertRule(rules, merchant, categoryId) { const key = normalizeMerchant(merchant); return key ? [...rules.filter((rule) => rule.key !== key), { key, categoryId }] : [...rules]; }
export function removeRule(rules, key) { return rules.filter((rule) => rule.key !== normalizeMerchant(key)); }
export function countSameMerchant(transactions, merchant, excludeId) { const key = normalizeMerchant(merchant); return key ? transactions.filter((tx) => tx.type === 'expense' && tx.id !== excludeId && normalizeMerchant(tx.note) === key).length : 0; }
export function applyRules(transactions, rules) { let changed = 0; const next = transactions.map((tx) => { const categoryId = tx.type === 'expense' ? findRule(rules, tx.note) : null; if (categoryId && categoryId !== tx.categoryId) { changed++; return { ...tx, categoryId }; } return tx; }); return { transactions: next, changed }; }
export const previewRules = (transactions, rules) => applyRules(transactions, rules).changed;
