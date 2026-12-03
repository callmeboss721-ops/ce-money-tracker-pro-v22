import { detectMerchantCode } from './merchantRules.js';

/**
 * Shared Smart Slip & Receipt Intelligence Engine (Pure JS — runs in Browser, Standalone HTML, Node Server & Telegram Bot).
 * Implements:
 * 1. Thai EMVCo Bank Slip Mini-QR TLV Decoder (100% exact Bank Code + Reference ID)
 * 2. Thai/English Slip & Receipt OCR Text Parser (Amount, Fee, BE/CE Date-Time, Sender, Receiver, Last4, Memo)
 * 3. Owner Identity Auto-Classifier (Expense vs Income vs Self-Transfer between own wallets)
 * 4. Smart Counterparty Memory Matcher + Strict Official Brand Matcher (0% fake/random images)
 * 5. Multi-Layer Zero-Duplicate Slip Guard (SHA-256 image hash + QR Reference ID)
 */

export const THAI_BANK_BY_CODE = {
  '002': 'BBL',
  '004': 'KBANK',
  '006': 'KTB',
  '011': 'TTB',
  '014': 'SCB',
  '017': 'UOB',
  '022': 'CIMBT',
  '024': 'UOB',
  '025': 'BAY',
  '030': 'GSB',
  '033': 'GHB',
  '034': 'BAAC',
  '066': 'ISBT',
  '067': 'TISCO',
  '069': 'KKP',
  '073': 'LHBANK',
};

const BANK_NAME_PATTERNS = [
  { code: 'MAKE', rx: /make\s*by\s*kbank|\bmake\b/i },
  { code: 'KTC', rx: /\bktc\b|กรุงไทยคาร์ด/i },
  { code: 'KBANK', rx: /กสิกร|k\s*plus|kbank|kasikorn/i },
  { code: 'SCB', rx: /ไทยพาณิชย์|\bscb\b|siam\s*commercial/i },
  { code: 'BBL', rx: /กรุงเทพ|\bbbl\b|bangkok\s*bank|bualuang/i },
  { code: 'KTB', rx: /กรุงไทย|\bktb\b|krungthai|เป๋าตัง/i },
  { code: 'BAY', rx: /กรุงศรี|\bbay\b|krungsri|\bkma\b/i },
  { code: 'TTB', rx: /ทหารไทยธนชาต|ทหารไทย|ธนชาต|\bttb\b|\btmb\b/i },
  { code: 'GSB', rx: /ออมสิน|\bgsb\b|mymo/i },
  { code: 'BAAC', rx: /ธ\.?ก\.?ส\.?|เพื่อการเกษตร|\bbaac\b/i },
  { code: 'UOB', rx: /ยูโอบี|\buob\b/i },
  { code: 'CIMBT', rx: /ซีไอเอ็มบี|\bcimb\b/i },
  { code: 'KKP', rx: /เกียรตินาคิน|ภัทร|\bkkp\b/i },
  { code: 'DIME', rx: /\bdime!?\b|ไดม์/i },
  { code: 'KEPT', rx: /kept\s*by\s*krungsri|\bkept\b/i },
  { code: 'INNOVESTX', rx: /innovestx|\binvx\b/i },
  { code: 'TISCO', rx: /ทิสโก้|\btisco\b/i },
  { code: 'LHBANK', rx: /แลนด์\s*แอนด์\s*เฮ้าส์|lh\s*bank/i },
  { code: 'ICBCT', rx: /\bicbc\b|ไอซีบีซี/i },
  { code: 'SCBT', rx: /standard\s*chartered|สแตนดาร์ดชาร์เตอร์ด/i },
  { code: 'GHB', rx: /อาคารสงเคราะห์|ธอส|\bghb\b/i },
  { code: 'ISBT', rx: /อิสลามแห่งประเทศไทย|\bisbt\b|\bibank\b/i },
  { code: 'TRUEMONEY', rx: /ทรูมันนี่|truemoney/i },
  { code: 'SHOPEEPAY', rx: /shopeepay|ช้อปปี้เพย์/i },
  { code: 'LINEPAY', rx: /line\s*pay|ไลน์เพย์/i },
  { code: 'PAOTANG', rx: /เป๋าตัง|paotang/i },
  { code: 'YOUTRIP', rx: /youtrip|ยูทริป/i },
  { code: 'PAYPAL', rx: /paypal|เพย์พาล/i },
  { code: 'PROMPTPAY', rx: /พร้อมเพย์|promptpay/i },
  { code: 'BINANCE_TH', rx: /binance\s*th|gulf\s*binance/i },
  { code: 'BINANCE', rx: /binance|ไบแนนซ์/i },
  { code: 'PHANTOM', rx: /phantom\s*wallet|\bphantom\b/i },
  { code: 'BITGET_WALLET', rx: /bitget\s*wallet|bitkeep/i },
  { code: 'BITGET', rx: /\bbitget\b|บิทเก็ต/i },
  { code: 'OKX_WALLET', rx: /okx\s*wallet/i },
  { code: 'OKX', rx: /\bokx\b/i },
  { code: 'BYBIT', rx: /\bbybit\b|บายบิท/i },
  { code: 'METAMASK', rx: /metamask|เมตามาสก์/i },
  { code: 'TRUST', rx: /trust\s*wallet/i },
  { code: 'BITKUB', rx: /bitkub|บิทคับ/i },
  { code: 'ORBIX', rx: /\borbix\b|ออร์บิกซ์/i },
  { code: 'MAXBIT', rx: /\bmaxbit\b|แม็กซ์บิท/i },
  { code: 'COINBASE', rx: /coinbase/i },
  { code: 'USDC', rx: /\busdc\b/i },
  { code: 'USDT', rx: /\busdt\b|tether/i },
];

const TH_MONTH_MAP = {
  'ม.ค.': 0, 'มกราคม': 0, jan: 0,
  'ก.พ.': 1, 'กุมภาพันธ์': 1, feb: 1,
  'มี.ค.': 2, 'มีนาคม': 2, mar: 2,
  'เม.ย.': 3, 'เมษายน': 3, apr: 3,
  'พ.ค.': 4, 'พฤษภาคม': 4, may: 4,
  'มิ.ย.': 5, 'มิถุนายน': 5, jun: 5,
  'ก.ค.': 6, 'กรกฎาคม': 6, jul: 6,
  'ส.ค.': 7, 'สิงหาคม': 7, aug: 7,
  'ก.ย.': 8, 'กันยายน': 8, sep: 8,
  'ต.ค.': 9, 'ตุลาคม': 9, oct: 9,
  'พ.ย.': 10, 'พฤศจิกายน': 10, nov: 10,
  'ธ.ค.': 11, 'ธันวาคม': 11, dec: 11,
};

const CATEGORY_TEXT_HINTS = [
  { id: 'exp-food', rx: /7-eleven|7-11|เซเว่น|grab\s*food|lineman|line\s*man|foodpanda|starbucks|amazon|กาแฟ|อาหาร|ร้านอาหาร|ข้าว|ก๋วยเตี๋ยว|ชาบู|หมูกระทะ|kfc|mcdonald|pizza|swensen/i },
  { id: 'exp-travel', rx: /\bptt\b|ปตท|บางจาก|bangchak|shell|น้ำมัน|ชาร์จ|ทางด่วน|\bbts\b|\bmrt\b|\bbolt\b|\bgrab\b|แท็กซี่|airasia|โรงแรม|agoda|booking|trip\.com/i },
  { id: 'exp-utility', rx: /การไฟฟ้า|\bpea\b|\bmea\b|การประปา|\bmwa\b|ค่าไฟ|ค่าน้ำ|ค่าเน็ต|\bais\b|\bdtac\b|\b3bb\b|ทรูมูฟ|เน็ตทรู|true\s*online/i },
  { id: 'exp-shopping', rx: /shopee|lazada|tiktok|lotus|โลตัส|big\s*c|บิ๊กซี|makro|แม็คโคร|central|เซ็นทรัล|uniqlo|ikea|watsons/i },
  { id: 'exp-ads', rx: /meta\s*ads|facebook\s*ads|google\s*ads|ยิงแอด|โฆษณา|บูสต์โพสต์/i },
  { id: 'exp-tools', rx: /chatgpt|openai|claude|anthropic|canva|capcut|github|apple|icloud|google\s*drive|google\s*one|zoom|server|cloud|domain/i },
  { id: 'exp-tax', rx: /สรรพากร|ภาษี|ภ\.ง\.ด|ภ\.พ\.|ประกันสังคม|\bsso\b|บัญชี|กฎหมาย/i },
  { id: 'exp-health', rx: /โรงพยาบาล|คลินิก|ร้านยา|ทำฟัน|ประกันชีวิต|ประกันสุขภาพ|\baia\b|เมืองไทยประกัน/i },
  { id: 'exp-goods', rx: /flash|j&t|ไปรษณีย์|kerry|\bkex\b|lalamove|ค่าส่ง|พัสดุ|กล่อง/i },
  { id: 'exp-fun', rx: /netflix|youtube|spotify|ดูหนัง|เกม|คอนเสิร์ต/i },
];

/** Parse EMVCo TLV string into Map<tag, value>. */
function parseTlv(str) {
  const out = new Map();
  let i = 0;
  const s = String(str || '');
  while (i + 4 <= s.length) {
    const tag = s.slice(i, i + 2);
    const len = parseInt(s.slice(i + 2, i + 4), 10);
    if (!Number.isFinite(len) || len < 0 || i + 4 + len > s.length) break;
    out.set(tag, s.slice(i + 4, i + 4 + len));
    i += 4 + len;
  }
  return out;
}

/**
 * Decode Thai Bank e-Slip Mini-QR (`00...5102TH...9104XXXX`).
 * Extracts exact sending bank providerCode, bank reference ID, and embedded date if present.
 */
export function parseEmvSlipQr(rawQr) {
  const raw = String(rawQr || '').trim();
  if (!raw) return null;

  const top = parseTlv(raw);
  // Thai NITMX Slip Verify QR: Tag 00 contains sub-TLV (00=000001, 01=SendingBankCode, 02=TransRef)
  if (top.has('00') && raw.startsWith('00') && raw.length >= 24) {
    const sub = parseTlv(top.get('00'));
    const apiId = sub.get('00');
    const bankNum = sub.get('01');
    const transRef = sub.get('02');
    if ((apiId === '000001' || bankNum) && transRef) {
      const senderBankCode = THAI_BANK_BY_CODE[bankNum] || null;
      // Check if transRef contains a plausible YYYYMMDD (e.g. 2024..2035)
      let dateHint = null;
      const dm = transRef.match(/(20[2-3]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])([01]\d|2[0-3])?([0-5]\d)?/);
      if (dm) {
        const [, yy, mm, dd, hh = '12', mi = '00'] = dm;
        dateHint = new Date(`${yy}-${mm}-${dd}T${hh}:${mi}:00+07:00`).toISOString();
      }
      return {
        isThaiSlipQr: true,
        senderBankCode,
        bankNumericCode: bankNum || null,
        reference: transRef.trim(),
        amount: top.has('54') ? parseFloat(top.get('54')) || null : null,
        dateHint,
        rawQr: raw,
      };
    }
  }

  // Generic URL or reference QR fallback
  if (/^[A-Za-z0-9_-]{10,36}$/.test(raw)) {
    return { isThaiSlipQr: false, senderBankCode: null, reference: raw, amount: null, dateHint: null, rawQr: raw };
  }
  return { isThaiSlipQr: false, senderBankCode: null, reference: null, amount: null, dateHint: null, rawQr: raw };
}

export function detectBankFromText(text) {
  const s = String(text || '');
  for (const b of BANK_NAME_PATTERNS) {
    if (b.rx.test(s)) return b.code;
  }
  return null;
}

function normalizeThaiOcr(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/\u0E4D\u0E32/g, '\u0E33') // Nikhahit + Sara Aa -> Sara Am (ำ)
    .replace(/\u0E33\u0E48/g, '\u0E48\u0E33')
    .replace(/\u0E33\u0E49/g, '\u0E49\u0E33');
}

function extractLast4FromSegment(seg) {
  const s = String(seg || '');
  const m =
    s.match(/[xX*•%-]{2,}[\s%๒๐๕-]*(\d{4})(?!\d)/) ||
    s.match(/\b\d{3}-\d-\d(\d{4})-\d\b/) ||
    s.match(/(\d{4})-[xX*•%]\b/);
  return m ? m[1] : null;
}

function normalizeYear(yNum) {
  if (yNum >= 2400) return yNum - 543; // Buddhist Era 2569 -> 2026
  if (yNum >= 60 && yNum <= 85) return 2500 + yNum - 543; // 2-digit BE "69" -> 2026
  if (yNum >= 20 && yNum <= 45) return 2000 + yNum; // 2-digit CE "26" -> 2026
  return yNum;
}

export function parseThaiDateFromText(text) {
  const s = normalizeThaiOcr(text).replace(/\s+/g, ' ');
  // Pattern 1: "3 ธ.ค. 69 14:25" or "03 ธันวาคม 2569 - 09:15"
  const monthKeys = Object.keys(TH_MONTH_MAP)
    .map((k) => k.replace(/\./g, '\\.'))
    .join('|');
  const rx1 = new RegExp(`(\\d{1,2})\\s*(${monthKeys})\\s*(\\d{2,4})(?:[\\s,-เวลา]*([01]?\\d|2[0-3]):([0-5]\\d))?`, 'i');
  const m1 = s.match(rx1);
  if (m1) {
    const day = parseInt(m1[1], 10);
    const monRaw = m1[2].toLowerCase();
    const mon = TH_MONTH_MAP[monRaw] ?? TH_MONTH_MAP[m1[2]];
    const yr = normalizeYear(parseInt(m1[3], 10));
    const hh = m1[4] != null ? String(m1[4]).padStart(2, '0') : '12';
    const mi = m1[5] != null ? String(m1[5]).padStart(2, '0') : '00';
    if (mon != null && day >= 1 && day <= 31 && yr >= 2015 && yr <= 2040) {
      const dt = new Date(`${yr}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${hh}:${mi}:00+07:00`);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
  }

  // Pattern 2: "03/12/2569 14:25" or "2026-12-03 14:25"
  const m2 = s.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+([01]?\d|2[0-3]):([0-5]\d))?/);
  if (m2) {
    const day = parseInt(m2[1], 10);
    const mon = parseInt(m2[2], 10) - 1;
    const yr = normalizeYear(parseInt(m2[3], 10));
    const hh = m2[4] != null ? String(m2[4]).padStart(2, '0') : '12';
    const mi = m2[5] != null ? String(m2[5]).padStart(2, '0') : '00';
    if (mon >= 0 && mon <= 11 && day >= 1 && day <= 31 && yr >= 2015 && yr <= 2040) {
      const dt = new Date(`${yr}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${hh}:${mi}:00+07:00`);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
  }
  return null;
}

/**
 * Parse OCR text from a Thai bank slip, receipt, or crypto screenshot.
 */
export function parseSlipOcrText(rawText) {
  const text = normalizeThaiOcr(rawText).trim();
  if (!text) return {};

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Extract Fee first so we never confuse "ค่าธรรมเนียม 0.00 บาท" (or OCR "คำธรรมเนียม") with main amount
  let fee = 0;
  const feeRx = /(?:ค่าธรรมเนียม|คำธรรมเนียม|ธรรมเนียม)[^\d\n]{0,20}([\d,]+(?:\.\d{1,2})?)/i;
  const feeMatch = text.match(feeRx);
  if (feeMatch) fee = parseFloat(feeMatch[1].replace(/,/g, '')) || 0;

  // 2. Extract Amount & Currency
  let currency = 'THB';
  let amount = 0;

  // Strip fee & balance lines before searching for amount
  const nonFeeText = lines.filter((l) => !/ธรรมเนียม|\bfee\b|ยอดคงเหลือ/i.test(l)).join('\n');

  const labeledAmt = nonFeeText.match(/(?:จำนวน[^\d\n]{0,12}|ยอดโอน|ยอดชำระ|รวมทั้งสิ้น|สุทธิ|total|amount)[^\d\n]{0,20}([\d,]+(?:\.\d{1,4})?)\s*(บาท|บ\.|THB|USDT|USD|EUR|JPY)?/i);
  const fxBefore = nonFeeText.match(/\b(THB|USDT|USD|EUR|JPY|GBP|SGD)\s*([\d,]+(?:\.\d{1,4})?)/i);
  const fxAfter = nonFeeText.match(/([\d,]+(?:\.\d{2,4}))\s*(บาท|บ\.|THB|USDT|USD|EUR|JPY)(?=\s|$|[^A-Za-z])/i);
  const bahtSym = nonFeeText.match(/฿\s*([\d,]+(?:\.\d{1,2})?)/);

  if (labeledAmt && parseFloat(labeledAmt[1].replace(/,/g, '')) > 0) {
    amount = parseFloat(labeledAmt[1].replace(/,/g, ''));
    const u = (labeledAmt[2] || 'THB').toUpperCase();
    currency = u === 'บาท' || u === 'บ.' ? 'THB' : u;
  } else if (fxBefore && parseFloat(fxBefore[2].replace(/,/g, '')) > 0) {
    currency = fxBefore[1].toUpperCase();
    amount = parseFloat(fxBefore[2].replace(/,/g, ''));
  } else if (fxAfter && parseFloat(fxAfter[1].replace(/,/g, '')) > 0) {
    const u = fxAfter[2].toUpperCase();
    currency = u === 'บาท' || u === 'บ.' ? 'THB' : u;
    amount = parseFloat(fxAfter[1].replace(/,/g, ''));
  } else if (bahtSym && parseFloat(bahtSym[1].replace(/,/g, '')) > 0) {
    amount = parseFloat(bahtSym[1].replace(/,/g, ''));
    currency = 'THB';
  } else {
    // Fallback: pick prominent decimal money figure > 0 (e.g. "1,250.00")
    const allDecimals = [...nonFeeText.matchAll(/\b([\d,]{1,12}\.\d{2})\b/g)]
      .map((m) => parseFloat(m[1].replace(/,/g, '')))
      .filter((n) => n > 0 && n < 100000000);
    if (allDecimals.length > 0) amount = allDecimals[0];
  }

  // 3. Reference ID
  let reference = '';
  const refMatch = text.match(/(?:รหัสอ้างอิง|เลขที่รายการ|หมายเลขอ้างอิง|อ้างอิง|ref(?:\.|erence)?\s*(?:no\.?|id)?)[:\s#]*([A-Za-z0-9]{8,32})/i);
  if (refMatch) reference = refMatch[1].trim();

  // 4. Date-Time
  const dateIso = parseThaiDateFromText(text);

  // 5. Split Sender vs Receiver sections
  let senderName = '';
  let receiverName = '';
  let senderBankCode = null;
  let receiverBankCode = null;
  let senderLast4 = null;
  let receiverLast4 = null;

  const toSplit = text.split(/(?:ไปยัง|โอนไปยัง|ผู้รับเงิน|ถึง|ชำระให้|\bto\b)/i);
  if (toSplit.length >= 2) {
    const fromPart = toSplit[0];
    const toPart = toSplit.slice(1).join(' ');
    senderBankCode = detectBankFromText(fromPart);
    receiverBankCode = detectBankFromText(toPart);
    senderLast4 = extractLast4FromSegment(fromPart);
    receiverLast4 = extractLast4FromSegment(toPart);

    const fromMatch = fromPart.match(/(?:จาก|ผู้โอน|\bfrom\b)[:\s]*([^\n]{2,50})/i);
    if (fromMatch) senderName = cleanPartyName(fromMatch[1]);

    const toLines = toPart
      .split(/\r?\n/)
      .map((l) => cleanPartyName(l))
      .filter((l) => l.length >= 2 && !/^(xxx|รหัส|จำนวน|ค่าธรรมเนียม|คำธรรมเนียม|\d{3}-)/i.test(l));
    if (toLines.length > 0) receiverName = toLines[0];
  } else {
    senderBankCode = detectBankFromText(text);
    senderLast4 = extractLast4FromSegment(text);
  }

  // 6. Memo / Note
  let memo = '';
  const memoMatch = text.match(/(?:บันทึกช่วยจำ|หมายเหตุ|ข้อความ|memo)[:\s]*([^\n]{1,80})/i);
  if (memoMatch) memo = memoMatch[1].trim();

  return {
    amount: amount > 0 ? amount : null,
    currency,
    fee,
    dateIso,
    reference: reference || null,
    senderName: senderName || null,
    senderBankCode,
    senderLast4,
    receiverName: receiverName || null,
    receiverBankCode,
    receiverLast4,
    memo: memo || null,
  };
}

export function cleanPartyName(raw) {
  return String(raw || '')
    .replace(/[xX*•]{2,}[-\d\sxX*•]*/g, '')
    .replace(/\b\d{3}-\d-\d{5}-\d\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/** Normalize person/company name into a stable lookup key for Smart Counterparty Memory. */
export function normalizeCounterpartyKey(name) {
  if (!name) return '';
  return String(name)
    .toLowerCase()
    .replace(/^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|คุณ|บจก\.|หจก\.|บริษัท|ร้าน|mr\.?|mrs\.?|ms\.?|miss)\s*/gi, '')
    .replace(/\s*(จำกัด|มหาชน|co\.?,?\s*ltd\.?|plc\.?)$/gi, '')
    .replace(/[^a-z0-9ก-๙]/gi, '')
    .slice(0, 48);
}

function matchesAliases(partyName, aliases) {
  if (!partyName || !aliases?.length) return false;
  const normParty = normalizeCounterpartyKey(partyName);
  const rawLower = partyName.toLowerCase();
  return aliases.some((a) => {
    const clean = String(a || '').trim();
    if (clean.length < 2) return false;
    const normA = normalizeCounterpartyKey(clean);
    return (normA.length >= 2 && normParty.includes(normA)) || rawLower.includes(clean.toLowerCase());
  });
}

function findMatchingUserWallet(wallets, bankCode, last4, currency = 'THB') {
  const active = (wallets || []).filter((w) => !w.deletedAt);
  if (last4) {
    const byLast4 = active.find((w) => w.last4 && w.last4 === last4 && (!bankCode || w.providerCode === bankCode));
    if (byLast4) return byLast4;
    const anyLast4 = active.find((w) => w.last4 && w.last4 === last4);
    if (anyLast4) return anyLast4;
  }
  if (bankCode) {
    const byBank = active.find((w) => w.providerCode === bankCode);
    if (byBank) return byBank;
  }
  if (currency === 'USDT') {
    const usdtW = active.find((w) => w.currency === 'USDT');
    if (usdtW) return usdtW;
  }
  return null;
}

/**
 * Master Classifier: Combines QR + Vision/OCR data with Owner Identity (`ownerAliases` + `wallet.last4`),
 * Official 95-Brand Registry, and Smart Counterparty Memory (`counterpartyRules`).
 */
export function classifyAndEnrichSlip(rawSlip, { settings, wallets = [], counterpartyRules = [], user = null } = {}) {
  const activeWallets = wallets.filter((w) => !w.deletedAt);
  const aliases = [
    ...(Array.isArray(settings?.ownerAliases)
      ? settings.ownerAliases
      : String(settings?.ownerAliases || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)),
    user?.firstName && user.firstName !== 'บัญชีส่วนตัว' && user.firstName !== 'Telegram User' ? user.firstName : null,
    user?.lastName || null,
  ].filter(Boolean);

  const senderWalletMatch = findMatchingUserWallet(activeWallets, rawSlip.senderBankCode, rawSlip.senderLast4, rawSlip.currency);
  const receiverWalletMatch = findMatchingUserWallet(activeWallets, rawSlip.receiverBankCode, rawSlip.receiverLast4, rawSlip.currency);

  const senderByLast4 = Boolean(rawSlip.senderLast4 && activeWallets.some((w) => w.last4 === rawSlip.senderLast4));
  const receiverByLast4 = Boolean(rawSlip.receiverLast4 && activeWallets.some((w) => w.last4 === rawSlip.receiverLast4));

  const senderIsOwner = matchesAliases(rawSlip.senderName, aliases) || senderByLast4;
  const receiverIsOwner = matchesAliases(rawSlip.receiverName, aliases) || receiverByLast4;

  let type = rawSlip.type || 'expense';
  let walletId = null;
  let toWalletId = null;
  let counterpartyName = '';

  if (senderIsOwner && receiverIsOwner) {
    const fromW = senderWalletMatch || activeWallets[0];
    const toW =
      receiverWalletMatch && receiverWalletMatch.id !== fromW?.id
        ? receiverWalletMatch
        : activeWallets.find((w) => w.id !== fromW?.id) || null;
    if (fromW && toW) {
      type = 'transfer';
      walletId = fromW.id;
      toWalletId = toW.id;
    } else {
      type = 'expense';
      walletId = fromW?.id || activeWallets[0]?.id || null;
      counterpartyName = rawSlip.receiverName || '';
    }
  } else if (receiverIsOwner && !senderIsOwner) {
    type = 'income';
    walletId = receiverWalletMatch?.id || senderWalletMatch?.id || activeWallets.find((w) => w.group === 'bank')?.id || activeWallets[0]?.id || null;
    counterpartyName = rawSlip.senderName || '';
  } else {
    type = 'expense';
    walletId = senderWalletMatch?.id || activeWallets.find((w) => w.group === 'bank')?.id || activeWallets[0]?.id || null;
    counterpartyName = rawSlip.receiverName || rawSlip.merchantHint || '';
  }

  // Channel inference from chosen wallet
  const chosenWallet = activeWallets.find((w) => w.id === walletId);
  let channel = 'BANK';
  if (chosenWallet?.providerCode === 'TRUEMONEY' || chosenWallet?.group === 'ewallet') channel = 'TRUEMONEY';
  else if (chosenWallet?.currency === 'USDT' || chosenWallet?.group === 'crypto') channel = 'USDT';
  else if (chosenWallet?.group === 'cash') channel = 'CASH';

  // 1. Smart Counterparty Memory lookup
  const cpKey = normalizeCounterpartyKey(counterpartyName);
  const remembered = cpKey
    ? (counterpartyRules || []).find((r) => r.key === cpKey && (!r.type || r.type === type))
    : null;

  // 2. Official Brand lookup (strict, never guesses!)
  const combinedText = [counterpartyName, rawSlip.merchantHint, rawSlip.memo].filter(Boolean).join(' ');
  const detectedMerch =
    type === 'transfer'
      ? null
      : remembered?.merchantCode || rawSlip.merchantCode || detectMerchantCode(combinedText) || null;

  // 3. Category inference
  let categoryId = type === 'transfer' ? 'transfer' : remembered?.categoryId || rawSlip.categoryId || null;
  if (!categoryId && type === 'expense') {
    for (const h of CATEGORY_TEXT_HINTS) {
      if (h.rx.test(combinedText)) {
        categoryId = h.id;
        break;
      }
    }
    if (!categoryId) categoryId = 'exp-other';
  } else if (!categoryId && type === 'income') {
    categoryId = 'inc-sales';
  }

  // 4. Clean human-readable note + tags
  const cleanLabel = remembered?.displayName || counterpartyName || rawSlip.merchantHint || '';
  const noteParts = [cleanLabel, rawSlip.memo].filter(Boolean);
  const note = noteParts.join(' · ').slice(0, 200);
  const tags = remembered?.tags?.length ? [...remembered.tags] : [];

  return {
    type,
    amount: rawSlip.amount || null,
    currency: rawSlip.currency || chosenWallet?.currency || 'THB',
    fee: rawSlip.fee || 0,
    categoryId,
    merchantCode: detectedMerch,
    walletId,
    toWalletId,
    channel,
    date: rawSlip.dateIso || rawSlip.dateHint || new Date().toISOString(),
    reference: rawSlip.reference || '',
    note,
    tags,
    counterpartyName: counterpartyName || null,
    counterpartyKey: cpKey || null,
    matchedMemory: Boolean(remembered),
    senderName: rawSlip.senderName || null,
    receiverName: rawSlip.receiverName || null,
    senderBankCode: rawSlip.senderBankCode || null,
    receiverBankCode: rawSlip.receiverBankCode || null,
    slipHash: rawSlip.slipHash || null,
  };
}

/**
 * Multi-Layer Zero-Duplicate Slip Guard:
 * Checks SHA-256 image hash AND bank slip QR/Ref ID against existing active transactions.
 */
export function findSlipDuplicate(candidate, activeTransactions = [], seenBatchRefs = new Set(), seenBatchHashes = new Set()) {
  const hash = String(candidate?.slipHash || '').trim();
  const ref = String(candidate?.reference || '').trim();

  if (hash) {
    if (seenBatchHashes.has(hash)) {
      return { duplicate: true, reason: 'ไฟล์รูปซ้ำในชุดที่เลือก', matchedTx: null };
    }
    const hitHash = activeTransactions.find((t) => !t.deletedAt && t.slipHash && t.slipHash === hash);
    if (hitHash) {
      return { duplicate: true, reason: `รูปสลิปนี้เคยบันทึกแล้ว (${hitHash.note || hitHash.amount})`, matchedTx: hitHash };
    }
  }

  if (ref && ref.length >= 6) {
    const refLower = ref.toLowerCase();
    if (seenBatchRefs.has(refLower)) {
      return { duplicate: true, reason: `เลขอ้างอิง #${ref} ซ้ำในชุดที่เลือก`, matchedTx: null };
    }
    const hitRef = activeTransactions.find((t) => !t.deletedAt && t.reference && t.reference.trim().toLowerCase() === refLower);
    if (hitRef) {
      return { duplicate: true, reason: `เลขอ้างอิง #${ref} มีในระบบแล้ว`, matchedTx: hitRef };
    }
  }

  return { duplicate: false, reason: null, matchedTx: null };
}
