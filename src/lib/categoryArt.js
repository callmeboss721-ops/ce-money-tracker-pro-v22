// src/lib/categoryArt.js — 3D category artwork + aura tone for the luxury icon system.
// Artwork: public/assets/ui/categories/*.png (256×256, transparent, glass + gold render).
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
  dices: ['cat-entertainment-violet', '#E879F9'],
  // business & money
  briefcase: ['cat-business-gold', '#D4AF37'],
  store: ['cat-business-gold', '#D4AF37'],
  laptop: ['cat-business-gold', '#4C8DFF'],
  megaphone: ['cat-business-gold', '#D4AF37'],
  users: ['cat-business-gold', '#D4AF37'],
  server: ['cat-business-gold', '#3FE0FF'],
  percent: ['cat-business-gold', '#D4AF37'],
  'trending-up': ['cat-business-gold', '#2ECC71'],
  handshake: ['cat-business-gold', '#D4AF37'],
  'credit-card': ['cat-business-gold', '#D4AF37'],
  'piggy-bank': ['cat-salary-emerald', '#44D895'],
  coins: ['cat-salary-emerald', '#F5C542'],
  banknote: ['cat-salary-emerald', '#44D895'],
  wallet: ['cat-salary-emerald', '#44D895'],
  'hand-coins': ['cat-salary-emerald', '#44D895'],
  // bills, fees & admin
  receipt: ['cat-bills-utility', '#F0D77B'],
  'file-text': ['cat-bills-utility', '#F0D77B'],
  'arrow-left-right': ['cat-transport-cyan', '#3FE0FF'],
  'rotate-ccw': ['cat-subscription-repeat', '#9AB0CC'],
  'shield-check': ['badge-sovereign-crest', '#D4AF37'],
  ellipsis: ['cat-misc-box', '#9AB0CC'],
};

const FALLBACK = ['cat-misc-box', '#9AB0CC'];

/** Resolve a category's 3D artwork path + aura colour. */
export function categoryArt(cat) {
  const [asset, tone] = ART[cat?.icon] || FALLBACK;
  const src = CE_CANONICAL_ASSETS[asset];
  return src ? { src, tone } : null;
}
