const BASE = import.meta.env.BASE_URL || './';

/**
 * Resolve precision vector UI SVG assets (`public/assets/ui/svg/...`).
 * Zero synthetic/AI filler images — only crisp hardware/card SVG vectors.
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
  emvChip: 'svg/emv-chip.svg',
  contactless: 'svg/contactless-nfc.svg',
  guilloche: 'svg/guilloche-pattern.svg',
  noiseFilm: 'svg/noise-film.svg',
  specularArc: 'svg/specular-arc.svg',
  titaniumBadge: 'svg/titanium-badge.svg',
};
