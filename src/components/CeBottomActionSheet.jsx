import { useMemo, useState } from 'react';
import { CHANNELS, inferChannelFromWallet } from '../lib/channels.js';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useAnimation, useDragControls } from 'framer-motion';
import { useStore } from '../lib/store';
import { sfx } from '../lib/soundFx';
import { useUi } from './ui';

const SHEET_SPRING = { type: 'spring', stiffness: 380, damping: 34, mass: 0.9 };
const TAP_SPRING = { type: 'spring', stiffness: 460, damping: 24 };
const TAB_SPRING = { type: 'spring', stiffness: 420, damping: 32 };
const gridVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { delayChildren: 0.08, staggerChildren: 0.032 } },
  exit: { opacity: 0, transition: { staggerChildren: 0.018, staggerDirection: -1 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 14, scale: 0.92 },
  visible: { opacity: 1, y: 0, scale: 1, transition: TAP_SPRING },
  exit: { opacity: 0, y: 8, scale: 0.94, transition: { duration: 0.14 } },
};
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
const ICON = '/assets/ui/png/v8/categories/';
function iconFor(id = '') {
  if (/food/.test(id)) return 'cat-food-amber';
  if (/travel/.test(id)) return 'cat-transport-cyan';
  if (/shopping|goods/.test(id)) return 'cat-shopping-magenta';
  if (/utility/.test(id)) return 'cat-housing-cobalt';
  if (/health/.test(id)) return 'cat-health-mint';
  if (/fun/.test(id)) return 'cat-entertainment-violet';
  if (/ads|tools|platform|sales|fee|fx|project|commission|interest/.test(id)) return 'cat-business-gold';
  if (/salary/.test(id)) return 'cat-salary-emerald';
  return 'cat-misc-pearl';
}

export default function CeBottomActionSheet({ isOpen, onClose, onFullForm }) {
  const { categories, activeWallets, saveTransaction } = useStore();
  const { toast } = useUi();
  const [type, setType] = useState('expense');
  const [amountStr, setAmountStr] = useState('0');
  const [catId, setCatId] = useState(null);
  const [walletId, setWalletId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [chan, setChan] = useState(null);
  const drag = useDragControls();
  const shake = useAnimation();

  const cats = useMemo(
    () => (categories || []).filter((c) => !c.deletedAt && c.type === type).slice(0, 9),
    [categories, type],
  );
  const selCat = cats.find((c) => c.id === catId) ? catId : cats[0]?.id;
  const selChan = chan || inferChannelFromWallet((activeWallets || []).find((w) => w.id === (walletId || activeWallets?.[0]?.id)));
  const selWallet = walletId || activeWallets?.[0]?.id || '';

  const press = (k) => {
    sfx.tap?.();
    if (k === 'C') setAmountStr('0');
    else if (k === '⌫') setAmountStr((p) => (p.length > 1 ? p.slice(0, -1) : '0'));
    else setAmountStr((p) => (p === '0' ? k : (p + k).slice(0, 8)));
  };

  const submit = async () => {
    const amount = Number(amountStr || 0);
    if (amount <= 0 || !selCat || !selWallet) {
      await shake.start({ x: [0, -8, 8, -6, 6, 0], transition: { duration: 0.34 } });
      if (!selWallet) toast('ยังไม่มีกระเป๋าเงิน — เปิดฟอร์มเต็มเพื่อเพิ่ม');
      return;
    }
    setSaving(true);
    try {
      await saveTransaction({
        type, amount, currency: 'THB', fxRate: 1, amountTHB: amount,
        categoryId: selCat, walletId: selWallet, toWalletId: null, toAmount: null, fee: 0,
        channel: selChan, merchantCode: null, date: new Date().toISOString(),
        reference: '', note: '', tags: [], slipHash: null, counterpartyName: null,
      });
      toast('บันทึกรายการแล้ว');
      setAmountStr('0');
      onClose();
    } catch (e) {
      toast(e?.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const shown = `${type === 'income' ? '+' : '-'}฿${Number(amountStr || 0).toLocaleString('en-US')}`;
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {isOpen && (
          <motion.div key="bk" className="ce-qs-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} aria-hidden="true" />
        )}
        {isOpen && (
          <motion.section
            key="panel" id="ce-quick-sheet" className="ce-qs-panel" role="dialog" aria-modal="true" aria-label="บันทึกรายการด่วน CE EMPIRE"
            initial={{ y: '100%', opacity: 0.6 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '100%', opacity: 0.6 }} transition={SHEET_SPRING}
            drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.06, bottom: 0.4 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 480) onClose(); }}
          >
            <div className="ce-qs-grip" onPointerDown={(e) => drag.start(e)}><i /></div>
            <div className="ce-qs-head">
              <h2>บันทึกรายการด่วน</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <motion.button type="button" whileTap={{ scale: 0.92 }} transition={TAP_SPRING} className="ce-qs-chip" onClick={onFullForm}>ฟอร์มเต็ม</motion.button>
                <motion.button type="button" whileTap={{ scale: 0.92 }} transition={TAP_SPRING} className="ce-qs-chip" onClick={onClose}>ปิด</motion.button>
              </div>
            </div>
            <LayoutGroup id="ce-sheet-seg">
              <div className="ce-qs-seg">
                {[{ id: 'expense', label: 'รายจ่าย (-)', c: 'exp' }, { id: 'income', label: 'รายรับ (+)', c: 'inc' }].map((s) => (
                  <button key={s.id} type="button" onClick={() => setType(s.id)} className={type === s.id ? 'on' : ''}>
                    {type === s.id && <motion.div layoutId="ce-seg-pill" transition={TAB_SPRING} className={`ce-qs-pill ${s.c}`} />}
                    <motion.span layout="position">{s.label}</motion.span>
                  </button>
                ))}
              </div>
            </LayoutGroup>
            <motion.div animate={shake} className="ce-qs-amount">{shown}</motion.div>
            {activeWallets?.length > 1 && (
              <select className="ce-qs-wallet" value={selWallet} onChange={(e) => setWalletId(e.target.value)} aria-label="กระเป๋าเงิน">
                {activeWallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            )}
            <div className="ce-pay-strip" role="radiogroup" aria-label="ช่องทางจ่าย">
              {CHANNELS.map((c) => (
                <button key={c.code} type="button" role="radio" aria-checked={selChan === c.code} className={`ce-pay-pill ${selChan === c.code ? 'on' : ''}`} onClick={() => setChan(c.code)}>{c.label}</button>
              ))}
            </div>
            <motion.div key={type} variants={gridVariants} initial="hidden" animate="visible" exit="exit" className="ce-qs-grid">
              {cats.map((c) => (
                <motion.button key={c.id} type="button" variants={itemVariants} whileTap={{ scale: 0.92 }} onClick={() => setCatId(c.id)} className={`ce-qs-cat ${selCat === c.id ? 'on' : ''}`}>
                  <img src={`${ICON}${iconFor(c.id)}.png`} alt="" />
                  <span>{c.name}</span>
                </motion.button>
              ))}
            </motion.div>
            <div className="ce-qs-keys">
              {KEYS.map((k) => (
                <motion.button key={k} type="button" whileTap={{ scale: 0.92 }} transition={TAP_SPRING} onClick={() => press(k)}>{k}</motion.button>
              ))}
            </div>
            <motion.button type="button" whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.96 }} transition={TAP_SPRING} onClick={submit} disabled={saving} className="ce-qs-cta btn-gold">
              {saving ? 'กำลังบันทึก…' : 'ยืนยันบันทึกรายการ'}
            </motion.button>
          </motion.section>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
