const BASE = import.meta.env.BASE_URL || './';

/**
 * Resolve bespoke 2026 UI/UX SVG & PNG assets (`public/assets/ui/...`).
 * Works both over HTTP/HTTPS static hosting and inside standalone single-file HTML (`window.__CE_UI_ASSETS__`).
 */
export function uiAssetUrl(relPath) {
  if (!relPath) return null;
  if (typeof window !== 'undefined' && window.__CE_UI_ASSETS__?.[relPath]) {
    return window.__CE_UI_ASSETS__[relPath];
  }
  if (typeof window !== 'undefined' && window.__CE_STANDALONE__) return null;
  return `${BASE}assets/ui/${relPath}`;
}

export const UI_ASSETS = {
  heroCaustics: 'png/hero-caustics.png',
  emptyLedger: 'png/empty-ledger.png',
  vaultShield: 'png/vault-shield.png',
  budgetRing: 'png/budget-ring.png',
  emvChip: 'svg/emv-chip.svg',
  contactless: 'svg/contactless-nfc.svg',
  guilloche: 'svg/guilloche-pattern.svg',
  noiseFilm: 'svg/noise-film.svg',
  specularArc: 'svg/specular-arc.svg',
  titaniumBadge: 'svg/titanium-badge.svg',
};
