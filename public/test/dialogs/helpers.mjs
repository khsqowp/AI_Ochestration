import { dupKey, findRule, normalizeMerchant, countSameMerchant } from '../../merchant.mjs';

export function categoryChangePlan(state, txId, newCategoryId) {
  const tx = state.transactions.find((item) => item.id === txId);
  const changed = !!tx && tx.categoryId !== newCategoryId;
  const merchant = normalizeMerchant(tx?.note);
  const sameMerchantCount = countSameMerchant(state.transactions, merchant, txId);
  return { changed, sameMerchantCount, needsPrompt: changed && !!merchant && sameMerchantCount > 0 };
}

export function isDuplicateNewEntry(state, tx) {
  return state.transactions.some((item) => item.type === 'expense' && dupKey(item) === dupKey(tx));
}

export function ruleCategoryFor(state, merchant) {
  return findRule(state.merchantRules || [], merchant) || null;
}
