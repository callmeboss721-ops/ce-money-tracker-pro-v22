// Auto-categorize: keyword → category suggestion.
// Built-in keywords point at the stable default category ids (src/lib/categories.js).
// User rules live in settings.autoRules as [{ id, keyword, categoryId, type }].

const BUILTIN_RULES = [
  { catId: 'exp-rice', type: 'expense', keywords: ['ข้าว', 'ก๋วยเตี๋ยว', 'ส้มตำ', 'ชาบู', 'หมูกระทะ', 'ข้าวมันไก่', 'สุกี้', 'ราเมน', 'ข้าวผัด', 'ผัดไทย'] },
  { catId: 'exp-food', type: 'expense', keywords: ['กาแฟ', 'coffee', 'ชานม', 'เครื่องดื่ม', 'ขนม', 'lineman', 'grabfood', 'foodpanda', 'ร้านอาหาร', 'อาหาร'] },
  { catId: 'exp-travel', type: 'expense', keywords: ['น้ำมัน', 'แก๊ส', 'bts', 'mrt', 'วิน', 'แท็กซี่', 'taxi', 'grab', 'รถเมล์', 'ทางด่วน', 'ที่จอด', 'ค่าเดินทาง'] },
  { catId: 'exp-utility', type: 'expense', keywords: ['ค่าไฟ', 'ค่าน้ำ', 'ค่าเน็ต', 'internet', 'ais', 'true', 'dtac', '3bb', 'โทรศัพท์', 'ไฟฟ้า', 'ประปา'] },
  { catId: 'exp-shopping', type: 'expense', keywords: ['shopee', 'lazada', 'tiktok', 'เสื้อผ้า', 'รองเท้า', 'ซื้อของ', 'กระเป๋า'] },
  { catId: 'exp-goods', type: 'expense', keywords: ['ของใช้', 'สบู่', 'ยาสีฟัน', 'ทิชชู่', 'ผงซักฟอก'] },
  { catId: 'exp-health', type: 'expense', keywords: ['ยา', 'หมอ', 'โรงพยาบาล', 'คลินิก', 'ฟิตเนส', 'gym', 'ทันตกรรม'] },
  { catId: 'exp-fun', type: 'expense', keywords: ['หนัง', 'เที่ยว', 'บาร์', 'เหล้า', 'ปาร์ตี้', 'เกม', 'คอนเสิร์ต'] },
  { catId: 'exp-tax', type: 'expense', keywords: ['ภาษี', 'tax', 'สรรพากร'] },
  { catId: 'exp-transfer-fee', type: 'expense', keywords: ['ค่าธรรมเนียม', 'fee'] },
  { catId: 'inc-salary', type: 'income', keywords: ['เงินเดือน', 'salary', 'ค่าจ้าง'] },
  { catId: 'inc-sales', type: 'income', keywords: ['ขาย', 'sale', 'ยอดขาย'] },
  { catId: 'inc-project', type: 'income', keywords: ['โปรเจกต์', 'project', 'งาน'] },
  { catId: 'inc-interest', type: 'income', keywords: ['ดอกเบี้ย', 'interest', 'ปันผล'] },
  { catId: 'inc-refund', type: 'income', keywords: ['เงินคืน', 'refund', 'คืนเงิน'] },
];

/**
 * Suggest a category id for free text (a note, merchant or slip description).
 * User rules win over the built-in keyword dictionary; the longest keyword match wins.
 */
export function suggestCategoryId({ text, type, categories, rules }) {
  const q = String(text || '').toLowerCase().trim();
  if (!q) return null;
  const active = (categories || []).filter((c) => !c.deletedAt);
  const byId = new Map(active.map((c) => [c.id, c]));

  const userRules = [...(rules || [])].sort((a, b) => String(b?.keyword || '').length - String(a?.keyword || '').length);
  for (const r of userRules) {
    const kw = String(r?.keyword || '').toLowerCase().trim();
    if (!kw) continue;
    if (r.type && r.type !== 'any' && r.type !== type) continue;
    if (!q.includes(kw)) continue;
    const cat = byId.get(r.categoryId);
    if (cat && cat.type === type) return cat.id;
  }

  let best = null;
  for (const r of BUILTIN_RULES) {
    if (r.type !== type) continue;
    for (const kw of r.keywords) {
      if (!q.includes(kw)) continue;
      const cat = byId.get(r.catId);
      if (cat && cat.type === type && (!best || kw.length > best.len)) best = { id: cat.id, len: kw.length };
    }
  }
  return best?.id || null;
}

export function makeAutoRule({ keyword, categoryId, type = 'any' }) {
  return {
    id: `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    keyword: String(keyword || '').trim().slice(0, 40),
    categoryId,
    type: ['expense', 'income', 'any'].includes(type) ? type : 'any',
  };
}
