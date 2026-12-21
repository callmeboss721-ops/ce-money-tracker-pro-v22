import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { Sheet, PngIcon, CategoryIcon, useUi } from './ui';
import { suggestCategoryId } from '../lib/autoRules';
import { inferChannelFromWallet } from '../lib/channels';

/** Fast entry: amount → note (auto-categorized) → save. */
export default function QuickAddSheet({ defaultType = 'expense', onClose, onFullForm, onOpenRules }) {
  const { activeWallets, categories, settings, saveTransaction } = useStore();
  const { toast } = useUi();
  const [type, setType] = useState(defaultType === 'income' ? 'income' : 'expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [pickedId, setPickedId] = useState(null);
  const [walletId, setWalletId] = useState(activeWallets[0]?.id || '');
  const [saving, setSaving] = useState(false);

  const cats = useMemo(
    () => (categories || []).filter((c) => !c.deletedAt && c.type === type),
    [categories, type],
  );
  const suggested = useMemo(
    () => suggestCategoryId({ text: note, type, categories, rules: settings?.autoRules }),
    [note, type, categories, settings?.autoRules],
  );
  const chosenId = pickedId || suggested || null;
  const chosen = cats.find((c) => c.id === chosenId) || null;

  const switchType = (next) => {
    setType(next);
    setPickedId(null);
  };

  const submit = async () => {
    const value = Number(String(amount).replace(/,/g, ''));
    if (!(value > 0)) {
      toast('ใส่จำนวนเงินก่อน');
      return;
    }
    if (!chosen) {
      toast('เลือกหมวดหมู่ก่อน');
      return;
    }
    const wallet = activeWallets.find((w) => w.id === walletId) || activeWallets[0];
    if (!wallet) {
      toast('ยังไม่มีบัญชีให้บันทึก');
      return;
    }
    setSaving(true);
    try {
      await saveTransaction({
        type,
        amount: value,
        currency: 'THB',
        categoryId: chosen.id,
        walletId: wallet.id,
        note: note.trim(),
        date: new Date().toISOString(),
        channel: inferChannelFromWallet(wallet),
      });
      toast(type === 'income' ? 'บันทึกรายรับแล้ว' : 'บันทึกรายจ่ายแล้ว');
      onClose();
    } catch (err) {
      toast(err?.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="บันทึกเร็ว" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="c-split">
          <button type="button" className={`c-btn c-btn-sm ${type === 'expense' ? 'c-btn-primary' : 'c-btn-soft'}`} onClick={() => switchType('expense')}>
            รายจ่าย
          </button>
          <button type="button" className={`c-btn c-btn-sm ${type === 'income' ? 'c-btn-primary' : 'c-btn-soft'}`} onClick={() => switchType('income')}>
            รายรับ
          </button>
        </div>

        <input
          id="quick-amount"
          className="c-input c-amount-input"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          aria-label="จำนวนเงิน"
        />

        <input
          id="quick-note"
          className="c-input"
          placeholder="จดสั้น ๆ เช่น ข้าวเที่ยง"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label="โน้ต"
        />

        <div className="stack" style={{ gap: 8 }}>
          <div className="between" style={{ padding: '0 2px' }}>
            <span className="c-label">{suggested && !pickedId ? 'หมวดที่เดาให้' : 'หมวดหมู่'}</span>
            {onOpenRules && (
              <button type="button" className="c-link" onClick={onOpenRules}>
                ตั้งกฎ <PngIcon name="chevron-right" size={13} />
              </button>
            )}
          </div>
          <div className="c-chips">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`c-chip c-chip-art ${chosen?.id === c.id ? 'on' : ''}`}
                onClick={() => setPickedId(c.id)}
              >
                <CategoryIcon cat={c} size={22} />
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {activeWallets.length > 1 && (
          <select className="c-input" value={walletId} onChange={(e) => setWalletId(e.target.value)} aria-label="บัญชี">
            {activeWallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        )}

        <button type="button" className="c-btn c-btn-primary" onClick={submit} disabled={saving}>
          {saving ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>

        {onFullForm && (
          <button type="button" className="c-btn c-btn-line c-btn-sm" style={{ width: '100%' }} onClick={onFullForm}>
            ตัวเลือกเพิ่มเติม (สลิป · แท็ก · โอน)
          </button>
        )}
      </div>
    </Sheet>
  );
}
