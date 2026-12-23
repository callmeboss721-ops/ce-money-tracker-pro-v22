// src/lib/categoryArt.js — 3D category artwork + aura tone for the luxury icon system.
// Artwork: public/assets/ui/categories/*.png (256×256, transparent, glass + gold render).
// Each meaning gets its own plate where the set allows, and the default category
// order never shows the same plate twice in a row (see DEFAULT_CATEGORIES).
import { CE_CANONICAL_ASSETS } from './asset-map';

const ART = {
  // food & drink
  utensils: ['cat-food-meal', '#FF8C42'],
  coffee: ['cat-coffee-cup', '#FFB86B'],
  beer: ['cat-food-meal', '#FFB86B'],
  wine: ['cat-entertainment-violet', '#A855F7'],
  // daily life
  car: ['cat-transport-cyan', '#3FE0FF'],
  bus: ['cat-transport-cyan', '#3FE0FF'],
  plane: ['cat-transport-cyan', '#3FE0FF'],
  fuel: ['cat-fuel-pump', '#F5C542'],
  zap: ['cat-bills-utility', '#F0D77B'],
  wifi: ['cat-bills-utility', '#3FE0FF'],
  smartphone: ['cat-bills-utility', '#3FE0FF'],
  house: ['cat-housing-cobalt', '#4C8DFF'],
  landmark: ['cat-housing-cobalt', '#4C8DFF'],
  'shopping-bag': ['cat-shopping-magenta', '#FF69B4'],
  'shopping-basket': ['cat-shopping-magenta', '#FF69B4'],
  shirt: ['cat-shopping-magenta', '#FF69B4'],
  gift: ['cat-shopping-magenta', '#FF5C8A'],
  package: ['cat-misc-box', '#C98B4B'],
  boxes: ['cat-business-gold', '#19B5FF'],
  // health
  'heart-pulse': ['cat-health-mint', '#44D895'],
  pill: ['cat-health-mint', '#44D895'],
  // fun
  'party-popper': ['cat-entertainment-violet', '#FF8A3D'],
  film: ['cat-entertainment-violet', '#A855F7'],
  'gamepad-2': ['cat-entertainment-violet', '#A855F7'],
  music: ['cat-entertainment-violet', '#A855F7'],
  dices: ['cat-misc-box', '#E879F9'],
  // business & money
  briefcase: ['cat-business-gold', '#D4AF37'],
  store: ['cat-business-gold', '#D4AF37'],
  laptop: ['cat-bills-utility', '#4C8DFF'],
  megaphone: ['cat-shopping-magenta', '#4C8DFF'],
  users: ['cat-salary-emerald', '#9B6BFF'],
  server: ['cat-bills-utility', '#3FE0FF'],
  percent: ['cat-bills-utility', '#D4AF37'],
  'trending-up': ['cat-salary-emerald', '#2ECC71'],
  handshake: ['cat-business-gold', '#FF5C8A'],
  'credit-card': ['cat-business-gold', '#D4AF37'],
  'piggy-bank': ['cat-salary-emerald', '#F5C542'],
  coins: ['cat-salary-emerald', '#F5C542'],
  banknote: ['cat-salary-emerald', '#44D895'],
  wallet: ['cat-salary-emerald', '#44D895'],
  'hand-coins': ['cat-misc-box', '#F5C542'],
  // bills, fees & admin
  receipt: ['cat-transport-cyan', '#F59E0B'],
  'file-text': ['cat-bills-utility', '#F0D77B'],
  'arrow-left-right': ['cat-business-gold', '#D4AF37'],
  'rotate-ccw': ['cat-subscription-repeat', '#9AB0CC'],
  'shield-check': ['cat-housing-cobalt', '#2ECC71'],
  ellipsis: ['cat-housing-cobalt', '#7A8497'],
};

const FALLBACK = ['cat-misc-box', '#9AB0CC'];

/** Resolve a category's 3D artwork path + aura colour. */
export function categoryArt(cat) {
  const [asset, tone] = ART[cat?.icon] || FALLBACK;
  const src = CE_CANONICAL_ASSETS[asset];
  return src ? { src, tone } : null;
}
