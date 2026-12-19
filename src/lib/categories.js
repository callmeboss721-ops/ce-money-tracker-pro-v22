// Default categories. IDs are stable so future seed updates can add new
// defaults without touching anything the user has edited.
// ชื่อหมวดใช้ภาษาไทยที่คนใช้จริงในชีวิตประจำวัน
export const DEFAULT_CATEGORIES = [
  // รายจ่าย (Expense) — ชีวิตประจำวันก่อน
  ['exp-rice', 'expense', 'ค่าข้าว', 'utensils', '#FF6B6B'],
  ['exp-alcohol', 'expense', 'ของเมา', 'wine', '#C98B4B'],
  ['exp-gambling', 'expense', 'พนัน', 'dices', '#E879F9'],
  ['exp-give', 'expense', 'ให้/แบ่งปัน', 'gift', '#FF5C8A'],
  ['exp-lend', 'expense', 'ให้ยืม', 'hand-coins', '#F5C542'],
  ['exp-repay', 'expense', 'คืนยืม', 'rotate-ccw', '#8E9AAF'],
  ['exp-stock', 'expense', 'ค่าสต็อก', 'boxes', '#19B5FF'],
  ['exp-ads', 'expense', 'โฆษณา', 'megaphone', '#4C8DFF'],
  ['exp-labor', 'expense', 'เงินเดือนทีม', 'users', '#9B6BFF'],
  ['exp-tools', 'expense', 'ซอฟต์แวร์', 'server', '#19B5FF'],
  ['exp-transfer-fee', 'expense', 'ค่าธรรมเนียมโอน', 'receipt', '#F59E0B'],
  ['exp-food', 'expense', 'อาหาร-เครื่องดื่ม', 'coffee', '#FF6B6B'],
  ['exp-travel', 'expense', 'ค่าเดินทาง', 'car', '#F5C542'],
  ['exp-utility', 'expense', 'ค่าน้ำไฟเน็ต', 'zap', '#FFD166'],
  ['exp-shopping', 'expense', 'ซื้อของ', 'shopping-bag', '#2A9D8F'],
  ['exp-platform-fee', 'expense', 'ค่าธรรมเนียมแพลตฟอร์ม', 'arrow-left-right', '#D4AF37'],
  ['exp-kyc', 'expense', 'ยืนยันตัวตน', 'shield-check', '#2ECC71'],
  ['exp-tax', 'expense', 'ภาษี-บัญชี', 'file-text', '#8E9AAF'],
  ['exp-health', 'expense', 'สุขภาพ', 'heart-pulse', '#FF5C8A'],
  ['exp-fun', 'expense', 'เที่ยว/สังสรรค์', 'party-popper', '#FF8A3D'],
  ['exp-goods', 'expense', 'ของใช้', 'package', '#C98B4B'],
  ['exp-other', 'expense', 'อื่นๆ', 'ellipsis', '#7A8497'],
  // รายรับ (Income)
  ['inc-sales', 'income', 'ขายของ/บริการ', 'store', '#19B5FF'],
  ['inc-fee', 'income', 'ค่าธรรมเนียม', 'percent', '#D4AF37'],
  ['inc-fx', 'income', 'กำไรแลกเปลี่ยน', 'trending-up', '#2ECC71'],
  ['inc-commission', 'income', 'ค่าคอม', 'handshake', '#FF5C8A'],
  ['inc-project', 'income', 'โปรเจกต์', 'laptop', '#9B6BFF'],
  ['inc-salary', 'income', 'เงินเดือน', 'briefcase', '#4C8DFF'],
  ['inc-interest', 'income', 'ดอกเบี้ย', 'piggy-bank', '#F5C542'],
  ['inc-borrow', 'income', 'ยืมมา', 'hand-coins', '#F5C542'],
  ['inc-refund', 'income', 'เงินคืน', 'rotate-ccw', '#8E9AAF'],
  ['inc-other', 'income', 'อื่นๆ', 'ellipsis', '#7A8497'],
].map(([id, type, name, icon, color], i) => ({
  id,
  type,
  name,
  icon,
  color,
  order: i,
  isDefault: true,
  deletedAt: null,
}));

// 16 colours for user-defined categories.
export const CATEGORY_COLORS = [
  '#FF6B6B', '#FF5C8A', '#FF8A3D', '#F59E0B', '#F5C542', '#FFD166', '#D4AF37', '#C98B4B',
  '#2ECC71', '#2A9D8F', '#19B5FF', '#4C8DFF', '#9B6BFF', '#E879F9', '#8E9AAF', '#7A8497',
];
