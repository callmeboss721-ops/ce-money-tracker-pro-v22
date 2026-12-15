const BASE = import.meta.env.BASE_URL || './';

/**
 * Resolve precision UI SVG & 3D PNG assets (`public/assets/ui/...`).
 * Supports offline standalone HTML (`window.__CE_UI_ASSETS__`) seamlessly.
 */
export function uiAssetUrl(relPath) {
  if (!relPath) return null;
  if (typeof window !== 'undefined' && window.__CE_UI_ASSETS__?.[relPath]) {
    return window.__CE_UI_ASSETS__[relPath];
  }
  if (typeof window !== 'undefined' && window.__CE_STANDALONE__) return null;
  return `${BASE}assets/ui/${relPath}`;
}

const GLYPH_ALIASES = {
  home: 'house',
  'trash-2': 'trash',
  'refresh-cw': 'refresh',
  'check-circle-2': 'check-circle',
  'alert-triangle': 'alert',
  'octagon-alert': 'alert-danger',
  'link-2': 'link',
  'clipboard-paste': 'paste',
  'maximize-2': 'maximize',
  bitcoin: 'coins',
  'loader-2': 'loader',
  delete: 'delete-key',
};

export function pngBadgeUrl(name) {
  if (!name) return null;
  return uiAssetUrl(`png/badge/${name}.png`);
}

export function pngMenu26Url(name) {
  if (!name) return null;
  return uiAssetUrl(`png/menu26/${name}.png`);
}

export function pngGlyphUrl(name) {
  if (!name) return null;
  const clean = GLYPH_ALIASES[name] || name;
  return uiAssetUrl(`png/glyph/${clean}.png`);
}

export function pngSpaceUrl(name) {
  if (!name) return null;
  return uiAssetUrl(`png/space/${name}.png`);
}

export const UI_ASSETS = {
  emvChip: 'svg/emv-chip.svg',
  contactless: 'svg/contactless-nfc.svg',
  guilloche: 'svg/guilloche-pattern.svg',
  noiseFilm: 'svg/noise-film.svg',
  specularArc: 'svg/specular-arc.svg',
  titaniumBadge: 'svg/titanium-badge.svg',
};
