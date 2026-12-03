import { findProvider, logoUrl } from './logos';
import { MERCHANTS, PROVIDER_COUNTERPARTIES, detectMerchantCode } from './merchantRules';

export { MERCHANTS, PROVIDER_COUNTERPARTIES, detectMerchantCode };

/** Look up an official merchant OR financial provider by code. */
export function findMerchant(code) {
  if (!code) return null;
  const m = MERCHANTS.find((x) => x.code === code);
  if (m) return { code: m.code, name: m.name, file: m.file, url: logoUrl(m.file) };
  const p = findProvider(code);
  if (p?.file) return { code: p.code, name: p.th || p.en, file: p.file, url: logoUrl(p.file) };
  return null;
}

/** Resolve the official brand for a transaction (explicit `tx.merchantCode` or strict text match). */
export function resolveTxMerchant(tx) {
  if (!tx || tx.type === 'transfer') return null;
  if (tx.merchantCode === '__NONE__') return null;
  if (tx.merchantCode) {
    const explicit = findMerchant(tx.merchantCode);
    if (explicit) return explicit;
  }
  const combined = [tx.note, ...(tx.tags || []), tx.reference].filter(Boolean).join(' ');
  const detected = detectMerchantCode(combined);
  return detected ? findMerchant(detected) : null;
}

/** Quick-pick merchant list prioritized for a given categoryId. */
export function merchantsForCategory(categoryId) {
  const merchantItems = MERCHANTS.map((m) => ({
    code: m.code,
    name: m.name,
    file: m.file,
    cats: m.cats,
  }));
  const providerItems = PROVIDER_COUNTERPARTIES.map((pc) => {
    const p = findProvider(pc.code);
    return p?.file ? { code: p.code, name: p.th || p.en, file: p.file, cats: pc.cats } : null;
  }).filter(Boolean);
  const all = [...merchantItems, ...providerItems];
  if (!categoryId) return all;
  const primary = all.filter((x) => x.cats.includes(categoryId));
  const rest = all.filter((x) => !x.cats.includes(categoryId));
  return [...primary, ...rest];
}
