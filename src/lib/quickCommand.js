/**
 * Shared 1-Line Natural Financial Command Parser (isomorphic: Node server/bot.js + Browser UI)
 * Examples supported:
 *  - "กาแฟอเมซอน 65 kbank" -> expense, 65 THB, exp-food, CAFE_AMAZON, KBANK
 *  - "+50000 เงินเดือน scb" -> income, 50000 THB, inc-salary, SCB
 *  - "รับเงินลูกค้า 12500 bbl" -> income, 12500 THB, inc-sales, BBL
 *  - "เติมน้ำมัน ปตท 1200 ktc" -> expense, 1200 THB, exp-transport, PTT, KTC
 *  - "ซื้อเหรียญ 150 usdt" -> expense, 150 USDT, USDT
 */
import { detectMerchantCode } from './merchantRules.js';

const WALLET_ALIASES = [
  { code: 'KBANK', rx: /\b(kbank|kplus|k\+|กสิกร|เคพลัส)\b/i },
  { code: 'SCB', rx: /\b(scb|ไทยพาณิชย์|แม่มณี)\b/i },
  { code: 'KKP', rx: /\b(kkp|เกียรตินาคิน|ภัทร)\b/i },
  { code: 'DIME', rx: /\b(dime|ไดม์)\b/i },
  { code: 'BBL', rx: /\b(bbl|กรุงเทพ|บัวหลวง)\b/i },
  { code: 'KTB', rx: /\b(ktb|กรุงไทย|next)\b/i },
  { code: 'PAOTANG', rx: /\b(paotang|เป๋าตัง)\b/i },
  { code: 'BAY', rx: /\b(bay|krungsri|กรุงศรี|kma)\b/i },
  { code: 'KEPT', rx: /\b(kept|เคปท์)\b/i },
  { code: 'TTB', rx: /\b(ttb|ทีทีบี|ทหารไทย)\b/i },
  { code: 'GSB', rx: /\b(gsb|ออมสิน|mymo)\b/i },
  { code: 'UOB', rx: /\b(uob|ยูโอบี|tmrw)\b/i },
  { code: 'CIMBT', rx: /\b(cimb|cimbt|ซีไอเอ็มบี)\b/i },
  { code: 'TISCO', rx: /\b(tisco|ทิสโก้)\b/i },
  { code: 'LHBANK', rx: /\b(lhbank|lhb|แลนด์แอนด์เฮ้าส์)\b/i },
  { code: 'INNOVESTX', rx: /\b(innovestx|invx)\b/i },
  { code: 'MAKE', rx: /\b(make|เมค)\b/i },
  { code: 'KTC', rx: /\b(ktc|เคทีซี)\b/i },
  { code: 'TRUEMONEY', rx: /\b(truemoney|truewallet|tmn|ทรูมันนี่|ทรูวอลเล็ท)\b/i },
  { code: 'SHOPEEPAY', rx: /\b(shopeepay|ช้อปปี้เพย์)\b/i },
  { code: 'LINEPAY', rx: /\b(linepay|ไลน์เพย์)\b/i },
  { code: 'YOUTRIP', rx: /\b(youtrip|ยูทริป)\b/i },
  { code: 'PAYPAL', rx: /\b(paypal|เพย์พาล)\b/i },
  { code: 'BINANCE_TH', rx: /\b(binanceth|binance_th|กัลฟ์ไบแนนซ์)\b/i },
  { code: 'BINANCE', rx: /\b(binance|ไบแนนซ์)\b/i },
  { code: 'PHANTOM', rx: /\b(phantom|แฟนทอม)\b/i },
  { code: 'BITGET_WALLET', rx: /\b(bitgetwallet|bitget_wallet|bitkeep|บิทเก็ตวอลเล็ท)\b/i },
  { code: 'BITGET', rx: /\b(bitget|บิทเก็ต)\b/i },
  { code: 'OKX_WALLET', rx: /\b(okxwallet|okx_wallet)\b/i },
  { code: 'OKX', rx: /\b(okx|โอเคเอ็กซ์)\b/i },
  { code: 'BYBIT', rx: /\b(bybit|บายบิท)\b/i },
  { code: 'METAMASK', rx: /\b(metamask|เมตามาสก์)\b/i },
  { code: 'TRUST', rx: /\b(trustwallet|trust|ทรัสต์)\b/i },
  { code: 'BITKUB', rx: /\b(bitkub|บิทคับ)\b/i },
  { code: 'ORBIX', rx: /\b(orbix|ออร์บิกซ์)\b/i },
  { code: 'MAXBIT', rx: /\b(maxbit|แม็กซ์บิท)\b/i },
  { code: 'COINBASE', rx: /\b(coinbase|คอยน์เบส)\b/i },
  { code: 'LEDGER', rx: /\b(ledger|เลดเจอร์)\b/i },
  { code: 'BTC', rx: /\b(btc|bitcoin|บิตคอยน์)\b/i },
  { code: 'ETH', rx: /\b(eth|ethereum|อีเธอเรียม)\b/i },
  { code: 'SOL', rx: /\b(sol|solana|โซลานา)\b/i },
  { code: 'USDC', rx: /\b(usdc)\b/i },
  { code: 'USDT', rx: /\b(usdt|tether|คริปโต)\b/i },
  { code: 'CASH', rx: /\b(cash|เงินสด)\b/i },
];

const EXPENSE_CAT_RULES = [
  { id: 'exp-food', rx: /กาแฟ|ข้าว|อาหาร|ชาไข่มุก|ชานม|ขนม|มื้อ|ก๋วยเตี๋ยว|หมูกระทะ|ชาบู|บุฟเฟต์|น้ำดื่ม|เซเว่น|7-11|cafe|coffee|food|lunch|dinner|grabfood|lineman/i },
  { id: 'exp-transport', rx: /น้ำมัน|ปตท|บางจาก|เชลล์|ทางด่วน|รถไฟฟ้า|bts|mrt|แท็กซี่|วิน|เดินทาง|จอดรถ|grab|bolt|ค่ารถ/i },
  { id: 'exp-bills', rx: /ค่าไฟ|ค่าน้ำ|ค่าเน็ต|โทรศัพท์|บิล|ประกัน|บัตรเครดิต|เช่าบ้าน|คอนโด|ส่วนกลาง|pea|mea|ais|true|dtac|3bb/i },
  { id: 'exp-shopping', rx: /ช้อป|เสื้อผ้า|รองเท้า|ของใช้|shopee|lazada|tiktok|central|ikea|uniqlo|ซื้อของ/i },
  { id: 'exp-entertainment', rx: /ดูหนัง|เกม|ปาร์ตี้|ท่องเที่ยว|โรงแรม|ตั๋ว|netflix|youtube|spotify|apple|บันเทิง/i },
  { id: 'exp-health', rx: /ยา|หาหมอ|คลินิก|โรงพยาบาล|ฟิตเนส|วิตามิน|ทำฟัน|สุขภาพ/i },
  { id: 'exp-work', rx: /โฆษณา|ยิงแอด|เซิร์ฟเวอร์|โดเมน|ซอฟต์แวร์|อุปกรณ์งาน|ลูกน้อง|จ้างงาน|ภาษี|ธุรกิจ|chatgpt|vercel|notion/i },
];

const INCOME_CAT_RULES = [
  { id: 'inc-salary', rx: /เงินเดือน|โบนัส|salary|bonus/i },
  { id: 'inc-invest', rx: /ปันผล|ดอกเบี้ย|กำไรหุ้น|คริปโต|เทรด|dividend|profit/i },
  { id: 'inc-sales', rx: /ขายของ|ลูกค้า|ค่าจ้าง|ฟรีแลนซ์|คอมมิชชั่น|รับงาน|ยอดขาย/i },
];

export function parseQuickCommandLine(rawInput, { wallets = [], categories = [] } = {}) {
  const raw = String(rawInput || '').trim();
  if (!raw || raw.startsWith('/')) return null;

  // Must contain a standalone positive number (amount) and NOT look like a date/time only
  let working = raw;

  // Detect explicit income / expense prefix or keywords
  let isIncome = false;
  if (/^(\+|รับ\b|รายรับ\b|เข้า\b|in\b)/i.test(working)) {
    isIncome = true;
    working = working.replace(/^(\+|รับ\b|รายรับ\b|เข้า\b|in\b)\s*/i, '').trim();
  } else if (/^(-|จ่าย\b|รายจ่าย\b|ซื้อ\b|out\b)/i.test(working)) {
    isIncome = false;
    working = working.replace(/^(-|จ่าย\b|รายจ่าย\b|ซื้อ\b|out\b)\s*/i, '').trim();
  } else if (/เงินเดือน|โบนัส|ปันผล|ลูกค้าโอน|รับเงิน|ขายได้|ได้เงิน/.test(working)) {
    isIncome = true;
  }

  // Detect currency (USDT vs THB)
  let currency = /\busdt\b/i.test(working) ? 'USDT' : 'THB';

  // Extract wallet alias if present
  let providerHint = null;
  for (const wa of WALLET_ALIASES) {
    if (wa.rx.test(working)) {
      providerHint = wa.code;
      // Only strip English/short wallet code tokens from note if there are other descriptive words
      const stripped = working.replace(wa.rx, ' ').replace(/\s+/g, ' ').trim();
      if (stripped.replace(/[\d,.\s฿]/g, '').length >= 2) {
        working = stripped;
      }
      break;
    }
  }

  // Extract amount token (supports 65, 1,250.50, ฿120, 120บาท, 50usdt)
  const amtRx = /(?:^|\s)(?:฿\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?\s*(?:บาท|บ\.|thb|usdt)?(?=\s|$)/i;
  const m = working.match(amtRx);
  if (!m) return null;

  const numStr = `${m[1].replace(/,/g, '')}${m[2] ? `.${m[2]}` : ''}`;
  const amount = parseFloat(numStr);
  if (!(amount > 0) || amount > 1_000_000_000) return null;

  // Clean note by removing the matched amount phrase
  let note = working
    .replace(m[0], ' ')
    .replace(/\b(บาท|บ\.|thb|usdt)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Require at least some descriptive text OR an explicit +/-/provider so random bare numbers aren't misfired in chat
  const hadExplicitSignOrWallet = Boolean(providerHint) || /^[+-]/.test(raw) || /\b(บาท|บ\.|thb|usdt)\b/i.test(raw);
  if (!note && !hadExplicitSignOrWallet) return null;

  const type = isIncome ? 'income' : 'expense';
  const merchantCode = type === 'expense' ? detectMerchantCode(note) || null : null;

  // Match category
  let categoryId = type === 'income' ? 'inc-other' : 'exp-other';
  const rules = type === 'income' ? INCOME_CAT_RULES : EXPENSE_CAT_RULES;
  for (const r of rules) {
    if (r.rx.test(`${note} ${raw}`)) {
      categoryId = r.id;
      break;
    }
  }
  if (categories.length > 0) {
    const activeCats = categories.filter((c) => !c.deletedAt && c.type === type);
    const exactNameCat = activeCats.find((c) => c.name && note.toLowerCase().includes(c.name.toLowerCase()));
    if (exactNameCat) categoryId = exactNameCat.id;
    else if (!activeCats.some((c) => c.id === categoryId) && activeCats[0]) {
      categoryId = activeCats[0].id;
    }
  }

  // Match wallet
  const activeWallets = wallets.filter((w) => !w.deletedAt);
  let matchedWallet = null;
  if (providerHint) {
    matchedWallet = activeWallets.find((w) => w.providerCode === providerHint) || null;
  }
  if (!matchedWallet && note) {
    matchedWallet = activeWallets.find((w) => w.name && raw.toLowerCase().includes(w.name.toLowerCase())) || null;
  }
  if (!matchedWallet && currency === 'USDT') {
    matchedWallet = activeWallets.find((w) => w.currency === 'USDT') || null;
  }
  if (!matchedWallet && activeWallets.length > 0) {
    matchedWallet = activeWallets[0];
  }
  if (matchedWallet?.currency === 'USDT') currency = 'USDT';

  return {
    type,
    amount,
    currency,
    categoryId,
    merchantCode,
    providerHint,
    walletId: matchedWallet?.id || null,
    walletName: matchedWallet?.name || providerHint || 'กระเป๋าหลัก',
    note: note || (type === 'income' ? 'รายรับด่วน' : 'รายจ่ายด่วน'),
  };
}
