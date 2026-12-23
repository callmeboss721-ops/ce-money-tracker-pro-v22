/**
 * Pure JS Official Merchant & Counterparty Brand Rules (shared by both Node 22 ESM server & Vite browser).
 * STRICT RULE ("ห้ามใช้ภาพมั่ว"):
 * - Every `file` points to a 100% genuine official corporate/government brand icon in `public/assets/logos/`.
 * - `rx` ONLY matches explicit, unambiguous brand names — never generic words.
 */
export const MERCHANTS = [
  // 1. อาหาร / กาแฟ / ร้านสะดวกซื้อ / เดลิเวอรี
  // seven-alpha / grab-alpha = the same official art with the baked-in white plate removed,
  // so the mark sits on a dark glass tile instead of a white box.
  { code: 'SEVEN', name: '7-Eleven', file: 'merchants/seven-alpha.png', cats: ['exp-food', 'exp-goods', 'exp-shopping'], rx: /7-eleven|7-11|7eleven|เซเว่น/i },
  { code: 'GRAB', name: 'Grab', file: 'merchants/grab-alpha.png', cats: ['exp-food', 'exp-travel'], rx: /\bgrab(?:\s*food|\s*mart|\s*car|\s*express|\s*bike)?\b|แกร็บ/i },
  { code: 'LINEMAN', name: 'LINE MAN', file: 'merchants/lineman.png', cats: ['exp-food', 'exp-travel'], rx: /line\s*man|lineman|ไลน์แมน/i },
  { code: 'FOODPANDA', name: 'foodpanda', file: 'merchants/foodpanda.png', cats: ['exp-food'], rx: /food\s*panda|ฟู้ดแพนด้า/i },
  { code: 'CAFE_AMAZON', name: 'Café Amazon', file: 'merchants/cafeamazon.png', cats: ['exp-food'], rx: /caf[eé]\s*amazon|คาเฟ่\s*อเมซอน|กาแฟ\s*อเมซอน|\bamazon\s*cafe\b/i },
  { code: 'STARBUCKS', name: 'Starbucks', file: 'merchants/starbucks.png', cats: ['exp-food'], rx: /starbucks|สตาร์บัคส์/i },
  { code: 'KFC', name: 'KFC', file: 'merchants/kfc.png', cats: ['exp-food'], rx: /\bkfc\b|เคเอฟซี/i },
  { code: 'MCDONALDS', name: "McDonald's", file: 'merchants/mcdonalds.png', cats: ['exp-food'], rx: /mcdonald|แมคโดนัลด์/i },
  { code: 'PIZZA1112', name: '1112 Delivery / Pizza', file: 'merchants/pizza1112.png', cats: ['exp-food'], rx: /\b1112\b|pizza\s*company|เดอะ\s*พิซซ่า/i },
  { code: 'SWENSENS', name: "Swensen's", file: 'merchants/swensens.png', cats: ['exp-food', 'exp-fun'], rx: /swensen|สเวนเซ่น/i },

  // 2. ช้อปปิ้ง / ซูเปอร์มาร์เก็ต / ของใช้
  { code: 'SHOPEE', name: 'Shopee', file: 'merchants/shopee.png', cats: ['exp-shopping', 'exp-goods', 'inc-sales'], rx: /shopee|ช้อปปี้/i },
  { code: 'LAZADA', name: 'Lazada', file: 'merchants/lazada.png', cats: ['exp-shopping', 'exp-goods', 'inc-sales'], rx: /lazada|ลาซาด้า/i },
  { code: 'TIKTOK', name: 'TikTok / TikTok Shop', file: 'merchants/tiktok.png', cats: ['exp-shopping', 'exp-ads', 'inc-sales', 'exp-fun'], rx: /tiktok|ติ๊กต๊อก|ติ๊กตอก/i },
  { code: 'LOTUSS', name: "Lotus's", file: 'merchants/lotuss.png', cats: ['exp-shopping', 'exp-goods', 'exp-food'], rx: /lotus'?s|โลตัส/i },
  { code: 'BIGC', name: 'Big C', file: 'merchants/bigc.png', cats: ['exp-shopping', 'exp-goods', 'exp-food'], rx: /\bbig\s*c\b|บิ๊กซี/i },
  { code: 'MAKRO', name: 'Makro', file: 'merchants/makro.png', cats: ['exp-shopping', 'exp-goods', 'exp-food'], rx: /\bmakro\b|แม็คโคร/i },
  { code: 'CENTRAL', name: 'Central', file: 'merchants/central.png', cats: ['exp-shopping'], rx: /\bcentral\b|เซ็นทรัล/i },
  { code: 'WATSONS', name: 'Watsons', file: 'merchants/watsons.png', cats: ['exp-health', 'exp-shopping', 'exp-goods'], rx: /watsons?|วัตสัน/i },
  { code: 'UNIQLO', name: 'UNIQLO', file: 'merchants/uniqlo.png', cats: ['exp-shopping'], rx: /uniqlo|ยูนิโคล่/i },
  { code: 'IKEA', name: 'IKEA', file: 'merchants/ikea.png', cats: ['exp-shopping', 'exp-goods'], rx: /\bikea\b|อิเกีย/i },

  // 3. เดินทาง / น้ำมัน / ชาร์จ EV / สายการบิน / โรงแรม
  { code: 'EVPLUZ', name: 'PTT EV Station PluZ', file: 'merchants/evpluz.png', cats: ['exp-travel'], rx: /ev\s*station|\bpluz\b/i },
  { code: 'PTT', name: 'PTT Station / OR', file: 'merchants/ptt.png', cats: ['exp-travel'], rx: /\bptt\b|blueplus|ปตท\.?(?![ก-๙])/i },
  { code: 'BANGCHAK', name: 'บางจาก (Bangchak)', file: 'merchants/bangchak.png', cats: ['exp-travel'], rx: /bangchak|บางจาก/i },
  { code: 'SHELL', name: 'Shell', file: 'merchants/shell.png', cats: ['exp-travel'], rx: /\bshell\b|ปั๊มเชลล์/i },
  { code: 'BOLT', name: 'Bolt', file: 'merchants/bolt.png', cats: ['exp-travel'], rx: /\bbolt\b|โบลท์/i },
  { code: 'BTS', name: 'รถไฟฟ้า BTS', file: 'merchants/bts.png', cats: ['exp-travel'], rx: /\bbts\b|skytrain/i },
  { code: 'AIRASIA', name: 'AirAsia', file: 'merchants/airasia.png', cats: ['exp-travel'], rx: /air\s*asia|แอร์เอเชีย/i },
  { code: 'AGODA', name: 'Agoda', file: 'merchants/agoda.png', cats: ['exp-travel'], rx: /\bagoda\b|อโกด้า/i },
  { code: 'BOOKING', name: 'Booking.com', file: 'merchants/booking.png', cats: ['exp-travel'], rx: /booking\.com/i },
  { code: 'TRIP', name: 'Trip.com', file: 'merchants/trip.png', cats: ['exp-travel'], rx: /trip\.com/i },

  // 4. ค่าน้ำ / ค่าไฟ / มือถือ / อินเทอร์เน็ต
  { code: 'PEA', name: 'การไฟฟ้าส่วนภูมิภาค (PEA)', file: 'merchants/pea.png', cats: ['exp-utility'], rx: /\bpea\b|การไฟฟ้าส่วนภูมิภาค/i },
  { code: 'MEA', name: 'การไฟฟ้านครหลวง (MEA)', file: 'merchants/mea.png', cats: ['exp-utility'], rx: /\bmea\b|การไฟฟ้านครหลวง/i },
  { code: 'MWA', name: 'การประปา (MWA)', file: 'merchants/mwa.png', cats: ['exp-utility'], rx: /\bmwa\b|การประปา/i },
  { code: 'AIS', name: 'AIS / AIS Fibre', file: 'merchants/ais.png', cats: ['exp-utility'], rx: /\bais\b|myais|เอไอเอส/i },
  { code: 'DTAC', name: 'dtac', file: 'merchants/dtac.png', cats: ['exp-utility'], rx: /\bdtac\b|ดีแทค/i },
  { code: 'THREEBB', name: '3BB Broadband', file: 'merchants/threebb.png', cats: ['exp-utility'], rx: /\b3bb\b/i },
  { code: 'TRUE', name: 'True / TrueOnline', file: 'merchants/true.png', cats: ['exp-utility'], rx: /\btrue(?:\s*move|\s*online|\s*visions|\s*id|\s*corp)?\b|ทรูมูฟ|เน็ตทรู/i },

  // 5. ขนส่งพัสดุ / เรียกรถส่งของ
  { code: 'FLASH', name: 'Flash Express', file: 'merchants/flash.png', cats: ['exp-goods', 'inc-sales'], rx: /flash\s*express|แฟลช\s*เอ็กซ์เพรส|\bflash\b(?=.*ส่ง|.*พัสดุ)/i },
  { code: 'JT', name: 'J&T Express', file: 'merchants/jtexpress.png', cats: ['exp-goods', 'inc-sales'], rx: /j\s*&\s*t|เจแอนด์ที/i },
  { code: 'THPOST', name: 'ไปรษณีย์ไทย (EMS)', file: 'merchants/thpost.png', cats: ['exp-goods', 'inc-sales'], rx: /ไปรษณีย์ไทย|thailand\s*post|\bems\b/i },
  { code: 'KEX', name: 'KEX (Kerry Express)', file: 'merchants/kex.png', cats: ['exp-goods', 'inc-sales'], rx: /\bkex\b|kerry|เคอรี่/i },
  { code: 'LALAMOVE', name: 'Lalamove', file: 'merchants/lalamove.png', cats: ['exp-goods', 'exp-travel'], rx: /lalamove|ลาล่ามูฟ/i },

  // 6. ภาษี / ประกันสังคม / ประกันชีวิต / บัตรสินเชื่อ
  { code: 'RD_TAX', name: 'กรมสรรพากร (ภาษี)', file: 'merchants/rdtax.png', cats: ['exp-tax', 'inc-refund'], rx: /กรมสรรพากร|สรรพากร|ภ\.ง\.ด|ภ\.พ\.30|rd\s*smart\s*tax/i },
  { code: 'SSO', name: 'ประกันสังคม (SSO)', file: 'merchants/sso.png', cats: ['exp-tax', 'exp-labor', 'exp-health'], rx: /ประกันสังคม|\bsso\b/i },
  { code: 'AIA', name: 'AIA ประกันชีวิต/สุขภาพ', file: 'merchants/aia.png', cats: ['exp-health'], rx: /\baia\b|เอไอเอ/i },
  { code: 'MTL', name: 'เมืองไทยประกันชีวิต (MTL)', file: 'merchants/mtl.png', cats: ['exp-health'], rx: /เมืองไทยประกัน|muang\s*thai\s*life|\bmtl\b/i },
  { code: 'UCHOOSE', name: 'Krungsri First Choice / UCHOOSE', file: 'merchants/uchoose.png', cats: ['exp-transfer-fee', 'exp-shopping'], rx: /uchoose|เฟิร์สช้อยส์|first\s*choice/i },
  { code: 'AEON', name: 'AEON (อิออน)', file: 'merchants/aeon.png', cats: ['exp-transfer-fee', 'exp-shopping'], rx: /\baeon\b|อิออน/i },

  // 7. โฆษณา / เครื่องมือซอฟต์แวร์ / AI / คลาวด์ / บันเทิง
  { code: 'META_ADS', name: 'Meta Ads', file: 'merchants/metaads.png', cats: ['exp-ads'], rx: /meta\s*ads|facebook\s*ads|\bfb\s*ads\b|ยิงแอด\s*(?:fb|facebook|meta|เพจ)/i },
  { code: 'FACEBOOK', name: 'Facebook', file: 'merchants/facebook.png', cats: ['exp-ads', 'inc-sales'], rx: /\bfacebook\b|เฟซบุ๊ก/i },
  { code: 'GOOGLE_ADS', name: 'Google Ads', file: 'merchants/googleads.png', cats: ['exp-ads', 'exp-tools'], rx: /google\s*ads|adwords|ยิงแอด\s*google/i },
  { code: 'CHATGPT', name: 'ChatGPT (OpenAI)', file: 'merchants/chatgpt.png', cats: ['exp-tools', 'inc-project'], rx: /chatgpt|openai/i },
  { code: 'CLAUDE', name: 'Claude (Anthropic)', file: 'merchants/claude.png', cats: ['exp-tools', 'inc-project'], rx: /\bclaude\b|anthropic/i },
  { code: 'CANVA', name: 'Canva', file: 'merchants/canva.png', cats: ['exp-tools', 'exp-ads'], rx: /\bcanva\b|แคนวา/i },
  { code: 'CAPCUT', name: 'CapCut', file: 'merchants/capcut.png', cats: ['exp-tools', 'exp-ads'], rx: /\bcapcut\b|แคปคัท/i },
  { code: 'GDRIVE', name: 'Google Drive / Google One', file: 'merchants/gdrive.png', cats: ['exp-tools'], rx: /google\s*(?:drive|one|workspace)/i },
  { code: 'ZOOM', name: 'Zoom', file: 'merchants/zoom.png', cats: ['exp-tools'], rx: /\bzoom\b/i },
  { code: 'GITHUB', name: 'GitHub', file: 'merchants/github.png', cats: ['exp-tools', 'inc-project'], rx: /\bgithub\b/i },
  { code: 'APPLE', name: 'Apple / iCloud', file: 'merchants/apple.png', cats: ['exp-tools', 'exp-shopping', 'exp-fun'], rx: /\bapple(?:\.com|\s*store|\s*one|\s*icloud)?\b|\bicloud\b/i },
  { code: 'NETFLIX', name: 'Netflix', file: 'merchants/netflix.png', cats: ['exp-fun', 'exp-tools'], rx: /\bnetflix\b|เน็ตฟลิกซ์/i },
  { code: 'YOUTUBE', name: 'YouTube', file: 'merchants/youtube.png', cats: ['exp-fun', 'exp-ads', 'inc-sales'], rx: /\byoutube\b|ยูทูบ|ยูทูป/i },
  { code: 'SPOTIFY', name: 'Spotify', file: 'merchants/spotify.png', cats: ['exp-fun'], rx: /\bspotify\b|สปอติฟาย/i },
  { code: 'TELEGRAM', name: 'Telegram', file: 'merchants/telegram.png', cats: ['exp-tools', 'exp-ads'], rx: /\btelegram\b|เทเลแกรม/i },
  { code: 'LINE', name: 'LINE / LINE OA', file: 'merchants/line.png', cats: ['exp-ads', 'exp-tools', 'inc-sales'], rx: /\bline\s*(?:oa|official|ads|sticker|voom)\b/i },
];

export const PROVIDER_COUNTERPARTIES = [
  { code: 'BINANCE', label: 'Binance', rx: /binance|ไบแนนซ์/i, cats: ['exp-platform-fee', 'inc-fx', 'exp-transfer-fee'] },
  { code: 'BITKUB', label: 'Bitkub', rx: /bitkub|บิทคับ/i, cats: ['exp-platform-fee', 'inc-fx', 'exp-transfer-fee'] },
  { code: 'BITTAZA', label: 'Bittaza', rx: /bittaza|บิทตาซ่า/i, cats: ['exp-platform-fee', 'inc-fx', 'exp-transfer-fee'] },
  { code: 'UPBIT', label: 'Upbit', rx: /upbit|อัพบิต/i, cats: ['exp-platform-fee', 'inc-fx', 'exp-transfer-fee'] },
  { code: 'MOONPAY', label: 'MoonPay', rx: /moonpay|มูนเพย์/i, cats: ['exp-platform-fee', 'inc-fx'] },
  { code: 'WISE', label: 'Wise', rx: /\bwise\b|ไวส์/i, cats: ['exp-transfer-fee', 'exp-platform-fee', 'inc-fx'] },
  { code: 'REVOLUT', label: 'Revolut', rx: /revolut|เรโวลุต/i, cats: ['exp-transfer-fee', 'exp-platform-fee', 'inc-fx'] },
  { code: 'TRUEMONEY', label: 'TrueMoney', rx: /truemoney|ทรูมันนี่/i, cats: ['exp-transfer-fee', 'exp-platform-fee'] },
  { code: 'PROMPTPAY', label: 'PromptPay', rx: /promptpay|พร้อมเพย์/i, cats: ['exp-transfer-fee'] },
  { code: 'KTC', label: 'บัตรเครดิต KTC', rx: /\bktc\b/i, cats: ['exp-transfer-fee', 'inc-refund'] },
  { code: 'KBANK', label: 'K PLUS (กสิกรไทย)', rx: /k\s*plus|\bkbank\b|กสิกร/i, cats: ['exp-transfer-fee', 'inc-interest'] },
  { code: 'SCB', label: 'SCB (ไทยพาณิชย์)', rx: /\bscb\b|ไทยพาณิชย์/i, cats: ['exp-transfer-fee', 'inc-interest'] },
];

export function detectMerchantCode(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  for (const pc of PROVIDER_COUNTERPARTIES) {
    if (pc.rx.test(s)) return pc.code;
  }
  for (const m of MERCHANTS) {
    if (m.rx.test(s)) return m.code;
  }
  return null;
}

export function merchantNameByCode(code) {
  if (!code || code === '__NONE__') return '';
  const m = MERCHANTS.find((x) => x.code === code);
  if (m) return m.name;
  const p = PROVIDER_COUNTERPARTIES.find((x) => x.code === code);
  return p ? p.label : code;
}
