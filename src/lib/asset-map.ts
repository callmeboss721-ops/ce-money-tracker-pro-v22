// src/lib/asset-map.ts — Canonical v17.1 Zero-404 Asset Resolver
export const CE_CANONICAL_ASSETS: Record<string, string> = {
  "nav-overview-chart": "/assets/ui/nav/nav-overview-chart.png",
  "nav-portfolio-emerald": "/assets/ui/nav/nav-portfolio-emerald.png",
  "nav-goals-trophy": "/assets/ui/nav/nav-goals-trophy.png",
  "nav-ai-robot": "/assets/ui/nav/nav-ai-robot.png",
  "act-add-plus": "/assets/ui/actions/act-add-plus.png",
  "act-income-in": "/assets/ui/actions/act-income-in.png",
  "act-expense-out": "/assets/ui/actions/act-expense-out.png",
  "act-scan-slip": "/assets/ui/actions/act-scan-slip.png",
  "act-voice-mic": "/assets/ui/actions/act-voice-mic.png",
  "act-cloud-sync": "/assets/ui/actions/act-cloud-sync.png",
  "act-biometric-lock": "/assets/ui/actions/act-biometric-lock.png",
  "act-bolt-fast": "/assets/ui/actions/act-bolt-fast.png",
  "act-transfer": "/assets/ui/actions/act-transfer.png",
  "cat-coffee-cup": "/assets/ui/categories/cat-coffee-cup.png",
  "cat-food-meal": "/assets/ui/categories/cat-food-meal.png",
  "cat-fuel-pump": "/assets/ui/categories/cat-fuel-pump.png",
  "cat-bills-utility": "/assets/ui/categories/cat-bills-utility.png",
  "cat-misc-box": "/assets/ui/categories/cat-misc-box.png",
  "cat-subscription-repeat": "/assets/ui/categories/cat-subscription-repeat.png",
  "cat-transport-cyan": "/assets/ui/categories/cat-transport-cyan.png",
  "cat-shopping-magenta": "/assets/ui/categories/cat-shopping-magenta.png",
  "cat-housing-cobalt": "/assets/ui/categories/cat-housing-cobalt.png",
  "cat-salary-emerald": "/assets/ui/categories/cat-salary-emerald.png",
  "wallet-mobile-app": "/assets/ui/wallets/wallet-mobile-app.png",
  "wallet-promptpay-qr": "/assets/ui/wallets/wallet-promptpay-qr.png",
  "wallet-bank-cobalt": "/assets/ui/wallets/wallet-bank-cobalt.png",
  "wallet-credit-obsidian": "/assets/ui/wallets/wallet-credit-obsidian.png",
  "wallet-cash-emerald": "/assets/ui/wallets/wallet-cash-emerald.png"
};

export function resolveCeIconPath(name: string): string {
  return CE_CANONICAL_ASSETS[name] ?? `/assets/ui/png/v14-literal/${name}.png`;
}
