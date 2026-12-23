import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { txTHB, collectAllTags } from '../lib/calc';
import { fmtTHB, fmtCurrency, dateTimeLabel, round2 } from '../lib/format';
import { findMerchant, detectMerchantCode, merchantsForCategory, resolveTxMerchant } from '../lib/merchants';
import { Sheet, CategoryIcon, MerchantLogo, TxRealAvatar, Switch, PngBadge, PngIcon, useUi } from '../components/ui';
import { haptic } from '../lib/telegram';

/* ======================= 1. Luxury PIN Lock Screen ======================= */
export function PinLockScreen() {
  const { verifyPin } = useStore();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const press = async (d) => {
    if (busy || pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setErr('');
    haptic('light');
  };

  const submit = async (code = pin) => {
    if (code.length < 4 || busy) return;
    setBusy(true);
    try {
      await verifyPin(code);
      haptic('success');
    } catch (e) {
      haptic('error');
      setErr(e.message || 'รหัส PIN ไม่ถูกต้อง');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pin-screen">
      <PngBadge name="act-pin-lock" size={62} className="empty-float-badge" />
      <div className="col" style={{ alignItems: 'center', gap: 4 }}>
        <span className="en gold" style={{ fontWeight: 600, fontSize: 14, letterSpacing: '0.14em' }}>CE MONEY TRACKER PRO</span>
        <h1 className="h1">กรอกรหัส PIN เพื่อปลดล็อก</h1>
        <span className="label-xs" style={{ color: err ? 'var(--expense)' : 'var(--text-3)' }}>
          {err || 'รหัสผ่านตัวเลข 4–6 หลักของคุณ'}
        </span>
      </div>

      <div className="pin-dots" aria-label={`กรอกแล้ว ${pin.length} หลัก`}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <i key={i} className={i < pin.length ? 'filled' : ''} />
        ))}
      </div>

      <div className="pin-pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button key={n} id={`pin-key-${n}`} type="button" className="pin-key" onClick={() => press(n)}>
            {n}
          </button>
        ))}
        <button
          type="button"
          className="pin-key"
          style={{ fontSize: 14, fontFamily: 'var(--f-th)', color: 'var(--text-2)' }}
          onClick={() => { setPin(''); setErr(''); }}
        >
          ล้าง
        </button>
        <button id="pin-key-0" type="button" className="pin-key" onClick={() => press('0')}>
          0
        </button>
        <button
          type="button"
          className="pin-key"
          aria-label="ลบตัวเลข"
          onClick={() => setPin((p) => p.slice(0, -1))}
        >
          <PngIcon name="delete-key" size={22} />
        </button>
      </div>

      <button
        id="btn-pin-unlock"
        type="button"
        className="btn-gold"
        style={{ maxWidth: 290 }}
        disabled={pin.length < 4 || busy}
        onClick={() => submit(pin)}
      >
        {busy ? 'กำลังตรวจสอบ…' : 'ปลดล็อก'}
      </button>
    </div>
  );
}

/* ======================= 2. Recurring Transactions Page (รายการประจำ) ======================= */
const FREQ_LABELS = { daily: 'รายวัน', weekly: 'รายสัปดาห์', monthly: 'รายเดือน', yearly: 'รายปี' };
const FREQ_MONTH_MULT = { daily: 30, weekly: 4.33, monthly: 1, yearly: 1 / 12 };

const QUICK_RECURRING_PRESETS = [
  { label: '🎬 Netflix 419', type: 'expense', amount: 419, categoryId: 'exp-fun', note: 'Netflix Premium' },
  { label: '🤖 ChatGPT 700', type: 'expense', amount: 700, categoryId: 'exp-tools', note: 'ChatGPT Plus AI' },
  { label: '⚡ เน็ต/ค่าไฟ 1,500', type: 'expense', amount: 1500, categoryId: 'exp-utility', note: 'ค่าอินเทอร์เน็ต & สาธารณูปโภค' },
  { label: '💼 รายรับประจำ 50,000', type: 'income', amount: 50000, categoryId: 'inc-salary', note: 'เงินเดือน / ค่าที่ปรึกษาประจำ' },
];

export function RecurringPage({ onClose }) {
  const { activeRecurring, categories, wallets, activeWallets, settings, fxMap, saveRecurring, runRecurringNow } = useStore();
  const { toast } = useUi();
  const [form, setForm] = useState(null);
  const hide = settings.hideBalance;

  const monthlySummary = useMemo(() => {
    let monthlyExp = 0;
    let monthlyInc = 0;
    for (const r of activeRecurring) {
      if (!r.active) continue;
      const mult = FREQ_MONTH_MULT[r.frequency] ?? 1;
      const thb = (Number(r.amount) || 0) * (r.currency && r.currency !== 'THB' ? fxMap[r.currency] || r.fxRate || 1 : 1) * mult;
      if (r.type === 'income') monthlyInc += thb;
      else monthlyExp += thb;
    }
    return { monthlyExp: round2(monthlyExp), monthlyInc: round2(monthlyInc) };
  }, [activeRecurring, fxMap]);

  const handleRunNow = async (r) => {
    await runRecurringNow(r.id);
    haptic('success');
    toast('บันทึกรายการประจำเข้าบัญชีแล้ว');
  };

  const openPreset = (p) => {
    setForm({
      type: p.type,
      amount: p.amount,
      currency: 'THB',
      categoryId: p.categoryId,
      walletId: activeWallets[0]?.id || '',
      frequency: 'monthly',
      nextRunDate: new Date().toISOString().slice(0, 10),
      note: p.note,
    });
  };

  return (
    <Sheet
      title="รายการประจำอัตโนมัติ"
      onClose={onClose}
      full
      right={
        <button id="btn-add-recurring" className="icon-btn" onClick={() => setForm({})} aria-label="เพิ่มรายการประจำ">
          <PngIcon name="plus" size={20} />
        </button>
      }
    >
      <div className="stack">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <div className="col" style={{ padding: '11px 13px', borderRadius: 18, background: 'var(--pastel-rose)', border: '1px solid var(--pastel-rose-bd)', gap: 2 }}>
            <span className="label-xs">ภาระรายจ่ายประจำ / เดือน</span>
            <b className="num expense" style={{ fontSize: 15 }}>{hide ? '••••' : fmtTHB(monthlySummary.monthlyExp)}</b>
          </div>
          <div className="col" style={{ padding: '11px 13px', borderRadius: 18, background: 'var(--pastel-mint)', border: '1px solid var(--pastel-mint-bd)', gap: 2 }}>
            <span className="label-xs">รายรับประจำ / เดือน</span>
            <b className="num income" style={{ fontSize: 15 }}>{hide ? '••••' : fmtTHB(monthlySummary.monthlyInc)}</b>
          </div>
        </div>

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {QUICK_RECURRING_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="f-chip"
              onClick={() => openPreset(p)}
            >
              <span>+ {p.label}</span>
            </button>
          ))}
        </div>

        {activeRecurring.length === 0 ? (
          <div className="empty">
            <PngBadge name="menu-recurring" size={50} className="empty-float-badge" />
            ยังไม่มีรายการประจำ (แตะปุ่มลัดด้านบนหรือกดเพิ่มรายการใหม่)
            <button className="btn-gold" style={{ maxWidth: 240 }} onClick={() => setForm({})}>
              <PngIcon name="plus-dark" size={18} /> เพิ่มรายการประจำ
            </button>
          </div>
        ) : (
          activeRecurring.map((r) => {
            const cat = categories.find((c) => c.id === r.categoryId);
            const w = wallets.find((x) => x.id === r.walletId);
            return (
              <div key={r.id} className="card stack" style={{ gap: 10, opacity: r.active ? 1 : 0.6 }}>
                <div className="row">
                  <button type="button" className="row grow" style={{ textAlign: 'left', gap: 12 }} onClick={() => setForm(r)}>
                    <TxRealAvatar tx={r} size={42} />
                    <div className="col grow" style={{ gap: 0 }}>
                      <span className="truncate" style={{ fontWeight: 600 }}>{r.note || cat?.name || 'รายการประจำ'}</span>
                      <span className="label-xs">
                        {FREQ_LABELS[r.frequency] || r.frequency} · ถัดไป {r.nextRunDate} · {w?.name || ''}
                      </span>
                    </div>
                  </button>
                  <span className={`num-md ${r.type}`}>{fmtCurrency(r.amount, r.currency)}</span>
                </div>
                <div className="between" style={{ paddingTop: 8, borderTop: '1px solid var(--line-2)' }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Switch
                      on={r.active}
                      onChange={(v) => saveRecurring({ ...r, active: v })}
                      label="เปิดใช้งานรายการประจำ"
                    />
                    <span className="label-xs">{r.active ? 'ทำงานอัตโนมัติ' : 'หยุดชั่วคราว'}</span>
                  </div>
                  <button type="button" className="btn-ghost" style={{ minHeight: 36, padding: '0 12px' }} onClick={() => handleRunNow(r)}>
                    <PngIcon name="play" size={14} /> บันทึกตอนนี้
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {form && <RecurringForm initial={form.id ? form : null} onClose={() => setForm(null)} />}
    </Sheet>
  );
}

function RecurringForm({ initial, onClose }) {
  const { activeWallets, categories, usdtRate, saveRecurring, deleteRecurring } = useStore();
  const { confirm, toast } = useUi();
  const [type, setType] = useState(initial?.type || 'expense');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [currency, setCurrency] = useState(initial?.currency || 'THB');
  const [categoryId, setCategoryId] = useState(initial?.categoryId || categories.find((c) => c.type === 'expense' && !c.deletedAt)?.id || '');
  const [merchantCode, setMerchantCode] = useState(initial?.merchantCode || '');
  const [walletId, setWalletId] = useState(initial?.walletId || activeWallets[0]?.id || '');
  const [frequency, setFrequency] = useState(initial?.frequency || 'monthly');
  const [nextRunDate, setNextRunDate] = useState(initial?.nextRunDate || new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState(initial?.note || '');

  const amt = parseFloat(String(amount).replace(/,/g, '')) || 0;
  const cats = categories.filter((c) => c.type === type && !c.deletedAt);
  const effCat = categoryId || cats[0]?.id || 'exp-other';
  const autoMerch = useMemo(() => (merchantCode ? null : detectMerchantCode(note)), [merchantCode, note]);
  const effectiveMerchant = merchantCode === '__NONE__' ? null : merchantCode || autoMerch || null;
  const activeMerchObj = effectiveMerchant ? findMerchant(effectiveMerchant) : null;
  const quickMerchants = useMemo(() => merchantsForCategory(effCat).slice(0, 12), [effCat]);

  const save = async () => {
    if (!(amt > 0) || !walletId) return;
    await saveRecurring({
      id: initial?.id,
      type,
      amount: amt,
      currency,
      fxRate: currency === 'USDT' ? usdtRate : 1,
      categoryId: effCat,
      merchantCode: merchantCode === '__NONE__' ? '__NONE__' : effectiveMerchant,
      walletId,
      frequency,
      nextRunDate,
      note: note.trim(),
      active: initial ? initial.active : true,
    });
    toast('บันทึกรายการประจำแล้ว');
    onClose();
  };

  const del = async () => {
    const ok = await confirm({ title: 'ลบรายการประจำนี้?', message: 'ย้ายไปยังถังขยะ (กู้คืนได้)', okText: 'ลบ', danger: true });
    if (!ok) return;
    await deleteRecurring(initial.id);
    toast('ย้ายรายการประจำไปถังขยะแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial ? 'แก้ไขรายการประจำ' : 'เพิ่มรายการประจำ'} onClose={onClose}>
      <div className="stack">
        <div className="seg">
          <button type="button" className={type === 'expense' ? 'on t-expense' : ''} onClick={() => { setType('expense'); setCategoryId(''); }}>รายจ่าย</button>
          <button type="button" className={type === 'income' ? 'on t-income' : ''} onClick={() => { setType('income'); setCategoryId(''); }}>รายรับ</button>
        </div>

        <div className="field">
          <div className="between">
            <label className="label" htmlFor="rec-amount">จำนวนเงิน ({currency})</label>
            <div className="seg" style={{ width: 128, padding: 2 }}>
              <button type="button" style={{ minHeight: 30 }} className={currency === 'THB' ? 'on' : ''} onClick={() => setCurrency('THB')}>THB</button>
              <button type="button" style={{ minHeight: 30 }} className={currency === 'USDT' ? 'on' : ''} onClick={() => setCurrency('USDT')}>USDT</button>
            </div>
          </div>
          <input id="rec-amount" inputMode="decimal" className="num" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} />
        </div>

        <div className="field">
          <label className="label" htmlFor="rec-cat">หมวดหมู่</label>
          <select id="rec-cat" value={effCat} onChange={(e) => setCategoryId(e.target.value)}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="field">
          <div className="between">
            <span className="label row" style={{ gap: 5 }}><PngIcon name="store-gold" size={15} /> แบรนด์ / ผู้ให้บริการจริง (ไม่บังคับ)</span>
            {activeMerchObj && (
              <button type="button" className="label-xs" style={{ color: '#ff8a95' }} onClick={() => setMerchantCode('__NONE__')}>
                ล้างโลโก้
              </button>
            )}
          </div>
          {activeMerchObj && (
            <div className="row" style={{ gap: 8, padding: '6px 10px', borderRadius: 11, background: 'rgba(228,201,139,0.1)', border: '1px solid var(--line)' }}>
              <MerchantLogo code={activeMerchObj.code} size={26} rounded={7} />
              <span className="grow truncate" style={{ fontWeight: 600, fontSize: 13.5 }}>{activeMerchObj.name}</span>
              <button type="button" className="icon-btn plain" style={{ width: 28, height: 28 }} onClick={() => setMerchantCode('__NONE__')}>
                <PngIcon name="x" size={15} />
              </button>
            </div>
          )}
          <div className="merchant-strip">
            {quickMerchants.map((m) => {
              const isOn = effectiveMerchant === m.code;
              return (
                <button
                  key={m.code}
                  type="button"
                  className={`m-chip ${isOn ? 'on' : ''}`}
                  onClick={() => {
                    setMerchantCode(isOn ? '__NONE__' : m.code);
                    if (!isOn && !note.trim()) setNote(m.name);
                  }}
                >
                  <MerchantLogo code={m.code} size={22} rounded={6} />
                  <span className="ce-clamp-2">{m.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="rec-note">ชื่อรายการประจำ / โน้ต</label>
          <input id="rec-note" placeholder="เช่น ค่าไฟ PEA, Netflix, ChatGPT Plus, ประกันสังคม" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        <div className="field">
          <label className="label" htmlFor="rec-freq">ความถี่</label>
          <select id="rec-freq" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
            <option value="daily">รายวัน</option>
            <option value="weekly">รายสัปดาห์</option>
            <option value="monthly">รายเดือน</option>
            <option value="yearly">รายปี</option>
          </select>
        </div>

        <div className="field">
          <label className="label" htmlFor="rec-next">วันที่เริ่ม / รอบถัดไป</label>
          <input id="rec-next" type="date" value={nextRunDate} onChange={(e) => setNextRunDate(e.target.value)} />
        </div>

        <div className="field">
          <label className="label" htmlFor="rec-wallet">วอลเล็ท</label>
          <select id="rec-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            {activeWallets.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
          </select>
        </div>

        <button id="rec-save" className="btn-gold" disabled={!(amt > 0)} onClick={save}>บันทึก</button>
        {initial && <button className="btn-danger" onClick={del}><PngIcon name="trash" size={18} /> ลบรายการประจำ</button>}
      </div>
    </Sheet>
  );
}

/* ======================= 3. Advanced Reports & Export Page (รายงานและส่งออก) ======================= */
export function AdvancedReportsPage({ onClose }) {
  const { activeTx, activeWallets, categories, settings, fxMap, exportCsv, exportBackup } = useStore();
  const { toast } = useUi();

  const today = new Date();
  const fmtYmd = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const firstOfMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
  const todayStr = fmtYmd(today);

  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(todayStr);
  const [type, setType] = useState('all');
  const [walletId, setWalletId] = useState('all');
  const [tag, setTag] = useState('all');

  const applyDatePreset = (preset) => {
    const y = today.getFullYear();
    const m = today.getMonth();
    if (preset === 'this_month') {
      setFrom(firstOfMonth);
      setTo(todayStr);
    } else if (preset === 'last_month') {
      const firstPrev = new Date(y, m - 1, 1);
      const lastPrev = new Date(y, m, 0);
      setFrom(fmtYmd(firstPrev));
      setTo(fmtYmd(lastPrev));
    } else if (preset === 'this_quarter') {
      const qStartMonth = Math.floor(m / 3) * 3;
      setFrom(fmtYmd(new Date(y, qStartMonth, 1)));
      setTo(todayStr);
    } else if (preset === 'ytd') {
      setFrom(`${y}-01-01`);
      setTo(todayStr);
    }
  };

  const allTags = useMemo(() => collectAllTags(activeTx), [activeTx]);

  const filtered = useMemo(() => {
    return activeTx.filter((t) => {
      const ymd = t.date.slice(0, 10);
      if (from && ymd < from) return false;
      if (to && ymd > to) return false;
      if (type !== 'all' && t.type !== type) return false;
      if (walletId !== 'all' && t.walletId !== walletId && t.toWalletId !== walletId) return false;
      if (tag !== 'all' && !(t.tags || []).includes(tag)) return false;
      return true;
    });
  }, [activeTx, from, to, type, walletId, tag]);

  const stats = useMemo(() => {
    let inc = 0;
    let exp = 0;
    const byTag = new Map();
    const byCat = new Map();
    const byMerch = new Map();
    for (const t of filtered) {
      const v = txTHB(t, fxMap);
      if (t.type === 'income') inc += v;
      else if (t.type === 'expense') {
        exp += v;
        byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + v);
      }
      const m = resolveTxMerchant(t);
      if (m && v > 0) {
        const curM = byMerch.get(m.code) || { code: m.code, name: m.name, count: 0, val: 0 };
        curM.count += 1;
        curM.val = round2(curM.val + v);
        byMerch.set(m.code, curM);
      }
      for (const tg of t.tags || []) {
        byTag.set(tg, (byTag.get(tg) || 0) + (t.type === 'income' ? v : -v));
      }
    }
    return {
      income: round2(inc),
      expense: round2(exp),
      net: round2(inc - exp),
      topCats: [...byCat.entries()]
        .map(([id, val]) => ({ cat: categories.find((c) => c.id === id), val: round2(val) }))
        .sort((a, b) => b.val - a.val),
      topMerchants: [...byMerch.values()].sort((a, b) => b.val - a.val),
      tagRows: [...byTag.entries()].map(([tg, val]) => ({ tag: tg, val: round2(val) })),
    };
  }, [filtered, fxMap, categories]);

  const doCsv = async () => {
    await exportCsv({ from, to, type, walletId, tag });
    toast('ดาวน์โหลดไฟล์ CSV ตามเงื่อนไขแล้ว');
  };

  const doJson = async () => {
    const blob = await exportBackup();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ce-money-tracker-backup-${todayStr}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('ดาวน์โหลดไฟล์สำรอง JSON แล้ว');
  };

  const doPrintStatement = () => {
    const esc = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const walletMap = new Map(activeWallets.map((w) => [w.id, w.name]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const ownerName = settings?.profile?.displayName || 'Executive Portfolio';

    const rowsHtml = filtered
      .slice(0, 300)
      .map((t) => {
        const thb = txTHB(t, fxMap);
        const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '-' : '⇄';
        const cls = t.type === 'income' ? 'inc' : t.type === 'expense' ? 'exp' : 'trf';
        const catName = t.type === 'transfer' ? 'โอนระหว่างบัญชี' : catMap.get(t.categoryId) || 'ทั่วไป';
        const wName =
          t.type === 'transfer'
            ? `${walletMap.get(t.walletId) || '-'} → ${walletMap.get(t.toWalletId) || '-'}`
            : walletMap.get(t.walletId) || '-';
        return `<tr>
          <td>${esc(t.date.slice(0, 10))}</td>
          <td>${esc(catName)}</td>
          <td>${esc(wName)}</td>
          <td>${esc(t.note || t.counterpartyName || '-')}</td>
          <td class="num ${cls}">${sign}${esc(fmtTHB(thb))}</td>
        </tr>`;
      })
      .join('');

    const catHtml = stats.topCats
      .slice(0, 8)
      .map(
        (c) =>
          `<tr><td>${esc(c.cat?.name || 'อื่นๆ')}</td><td class="num">${esc(fmtTHB(c.val))}</td></tr>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8" />
<title>CE Financial Statement (${esc(from)} - ${esc(to)})</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Tahoma, sans-serif; color: #0F172A; margin: 28px; line-height: 1.45; }
  .hdr { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0F172A; padding-bottom: 12px; margin-bottom: 18px; }
  .hdr h1 { margin: 0; font-size: 20px; }
  .sub { color: #475569; font-size: 12.5px; }
  .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
  .kpi { border: 1px solid #CBD5E1; border-radius: 12px; padding: 12px 14px; background: #F8FAFC; }
  .kpi span { display: block; font-size: 11.5px; color: #64748B; }
  .kpi b { font-size: 17px; font-variant-numeric: tabular-nums; }
  h2 { font-size: 14px; margin: 18px 0 8px; color: #1E293B; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border-bottom: 1px solid #E2E8F0; padding: 7px 8px; text-align: left; }
  th { background: #F1F5F9; font-weight: 700; color: #334155; }
  .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
  .inc { color: #059669; }
  .exp { color: #DC2626; }
  .trf { color: #2563EB; }
  @media print { body { margin: 12mm; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;text-align:right">
    <button onclick="window.print()" style="padding:8px 16px;border-radius:8px;border:1px solid #0F172A;background:#0F172A;color:#fff;cursor:pointer;font-weight:600">พิมพ์ / บันทึกเป็น PDF</button>
  </div>
  <div class="hdr">
    <div>
      <h1>CE Money Tracker Pro — Executive Statement</h1>
      <div class="sub">เจ้าของพอร์ต: ${esc(ownerName)} · ช่วงวันที่ ${esc(from)} ถึง ${esc(to)} (${filtered.length} รายการ)</div>
    </div>
    <div class="sub">พิมพ์เมื่อ ${esc(todayStr)}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><span>รายรับรวม (THB)</span><b class="inc">+${esc(fmtTHB(stats.income))}</b></div>
    <div class="kpi"><span>รายจ่ายรวม (THB)</span><b class="exp">-${esc(fmtTHB(stats.expense))}</b></div>
    <div class="kpi"><span>กระแสเงินสดสุทธิ</span><b class="${stats.net >= 0 ? 'inc' : 'exp'}">${esc(fmtTHB(stats.net))}</b></div>
  </div>
  ${catHtml ? `<h2>สรุปรายจ่ายสูงสุดตามหมวดหมู่</h2><table><thead><tr><th>หมวดหมู่</th><th class="num">ยอดรวม</th></tr></thead><tbody>${catHtml}</tbody></table>` : ''}
  <h2>รายการเดินบัญชี (${Math.min(filtered.length, 300)} รายการล่าสุดตามตัวกรอง)</h2>
  <table>
    <thead><tr><th>วันที่</th><th>หมวดหมู่</th><th>บัญชี</th><th>บันทึก</th><th class="num">จำนวนเงิน (THB)</th></tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="5">ไม่มีรายการในช่วงที่เลือก</td></tr>'}</tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (win && win.document) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {}
      }, 250);
      toast('เปิดหน้า Statement พร้อมพิมพ์ / บันทึกเป็น PDF แล้ว');
    } else {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ce-statement-${from}-to-${to}.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('ดาวน์โหลดไฟล์ Statement (เปิดเพื่อสั่งพิมพ์เป็น PDF ได้ทันที)');
    }
  };

  return (
    <Sheet title="รายงานและส่งออกขั้นสูง" onClose={onClose} full>
      <div className="stack">
        <section className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="f-chip" onClick={() => applyDatePreset('this_month')}>เดือนนี้</button>
            <button type="button" className="f-chip" onClick={() => applyDatePreset('last_month')}>เดือนก่อน</button>
            <button type="button" className="f-chip" onClick={() => applyDatePreset('this_quarter')}>ไตรมาสนี้</button>
            <button type="button" className="f-chip" onClick={() => applyDatePreset('ytd')}>ปีนี้ YTD</button>
          </div>

          <div className="row" style={{ gap: 10 }}>
            <div className="field grow">
              <label className="label" htmlFor="rep-from">ตั้งแต่วันที่</label>
              <input id="rep-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="field grow">
              <label className="label" htmlFor="rep-to">ถึงวันที่</label>
              <input id="rep-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>

          <div className="row" style={{ gap: 10 }}>
            <div className="field grow">
              <label className="label" htmlFor="rep-wallet">วอลเล็ท</label>
              <select id="rep-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                <option value="all">ทุกวอลเล็ท</option>
                {activeWallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div className="field grow">
              <label className="label" htmlFor="rep-tag">แท็ก</label>
              <select id="rep-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="all">ทุกแท็ก</option>
                {allTags.map((tg) => <option key={tg} value={tg}>#{tg}</option>)}
              </select>
            </div>
          </div>

          <div className="seg">
            <button type="button" className={type === 'all' ? 'on' : ''} onClick={() => setType('all')}>ทั้งหมด</button>
            <button type="button" className={type === 'expense' ? 'on t-expense' : ''} onClick={() => setType('expense')}>รายจ่าย</button>
            <button type="button" className={type === 'income' ? 'on t-income' : ''} onClick={() => setType('income')}>รายรับ</button>
            <button type="button" className={type === 'transfer' ? 'on t-transfer' : ''} onClick={() => setType('transfer')}>โอน</button>
          </div>
        </section>

        <section className="card stack" style={{ gap: 8 }}>
          <span className="label">ผลลัพธ์ ({filtered.length} รายการ · คำนวณมูลค่าเป็นบาท)</span>
          <div className="between">
            <span className="label-xs">รายรับรวม</span>
            <span className="num-md income">{fmtTHB(stats.income)}</span>
          </div>
          <div className="between">
            <span className="label-xs">รายจ่ายรวม</span>
            <span className="num-md expense">{fmtTHB(stats.expense)}</span>
          </div>
          <div className="between" style={{ paddingTop: 6, borderTop: '1px solid var(--line-2)' }}>
            <span className="label">สุทธิ</span>
            <span className={`num-lg ${stats.net >= 0 ? 'income' : 'expense'}`}>{fmtTHB(stats.net)}</span>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <button id="btn-adv-csv" className="btn-gold grow" onClick={doCsv}>
              <PngIcon name="download-dark" size={18} /> ส่งออก CSV
            </button>
            <button id="btn-adv-pdf" type="button" className="btn-ghost" onClick={doPrintStatement}>
              พิมพ์ / PDF
            </button>
            <button type="button" className="btn-ghost" onClick={doJson}>JSON</button>
          </div>
        </section>

        {stats.topMerchants.length > 0 && (
          <section className="card stack" style={{ gap: 8 }}>
            <h3 className="h2">สรุปยอดตามร้านค้า / แบรนด์จริง</h3>
            <div className="list">
              {stats.topMerchants.map((m) => (
                <div key={m.code} className="item" style={{ cursor: 'default' }}>
                  <MerchantLogo code={m.code} size={38} rounded={10} />
                  <div className="col grow" style={{ gap: 0 }}>
                    <span className="truncate" style={{ fontWeight: 500 }}>{m.name}</span>
                    <span className="label-xs">{m.count} รายการ</span>
                  </div>
                  <span className="num-md">{fmtTHB(m.val)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {stats.tagRows.length > 0 && (
          <section className="card stack" style={{ gap: 8 }}>
            <h3 className="h2">สรุปยอดสุทธิตามแท็ก</h3>
            <div className="list">
              {stats.tagRows.map((r) => (
                <div key={r.tag} className="between" style={{ minHeight: 40 }}>
                  <span className="tag-chip">#{r.tag}</span>
                  <span className={`num-md ${r.val >= 0 ? 'income' : 'expense'}`}>{fmtTHB(r.val)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {stats.topCats.length > 0 && (
          <section className="card stack" style={{ gap: 8 }}>
            <h3 className="h2">รายจ่ายสูงสุดตามหมวด</h3>
            <div className="list">
              {stats.topCats.map((r, i) => (
                <div key={i} className="item" style={{ cursor: 'default' }}>
                  <CategoryIcon cat={r.cat} />
                  <span className="grow truncate">{r.cat?.name || 'อื่นๆ'}</span>
                  <span className="num-md expense">{fmtTHB(r.val)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}

/* ======================= 4. Security & PIN Page (ความปลอดภัย) ======================= */
export function SecurityPinPage({ onClose }) {
  const { hasPin, setPinCode, removePinCode, lockNow } = useStore();
  const { toast } = useUi();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSet = async () => {
    if (!/^\d{4,6}$/.test(newPin)) return toast('กรุณาตั้งรหัส PIN ตัวเลข 4–6 หลัก');
    if (newPin !== confirmPin) return toast('รหัส PIN ยืนยันไม่ตรงกัน');
    setBusy(true);
    try {
      await setPinCode(currentPin, newPin);
      toast(hasPin ? 'เปลี่ยนรหัส PIN สำเร็จ' : 'เปิดใช้งานรหัส PIN สำเร็จ');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (e) {
      toast(e.message || 'ตั้งรหัส PIN ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!currentPin) return toast('กรุณากรอกรหัส PIN ปัจจุบันเพื่อปิดใช้งาน');
    setBusy(true);
    try {
      await removePinCode(currentPin);
      toast('ปิดการใช้รหัส PIN แล้ว');
      setCurrentPin('');
    } catch (e) {
      toast(e.message || 'รหัส PIN ปัจจุบันไม่ถูกต้อง');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="ความปลอดภัยและรหัส PIN" onClose={onClose} full>
      <div className="stack">
        <section className="card stack" style={{ gap: 10 }}>
          <div className="between">
            <div className="row" style={{ gap: 11 }}>
              <PngBadge name="menu-security" size={44} />
              <div className="col" style={{ gap: 0 }}>
                <span style={{ fontWeight: 600 }}>ล็อกแอปด้วยรหัส PIN</span>
                <span className="label-xs">{hasPin ? 'เปิดใช้งานอยู่ (เข้ารหัสแบบ Scrypt)' : 'ยังไม่ได้ตั้งรหัส PIN'}</span>
              </div>
            </div>
            {hasPin && (
              <button
                id="btn-lock-now"
                type="button"
                className="btn-ghost"
                onClick={() => { onClose(); lockNow(); }}
              >
                <PngIcon name="lock" size={16} /> ล็อกทันที
              </button>
            )}
          </div>

          {hasPin && (
            <div className="field">
              <label className="label" htmlFor="pin-cur">รหัส PIN ปัจจุบัน</label>
              <input id="pin-cur" type="password" inputMode="numeric" maxLength={6} className="num" placeholder="••••" value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))} />
            </div>
          )}

          <div className="field">
            <label className="label" htmlFor="pin-new">{hasPin ? 'รหัส PIN ใหม่ (4–6 หลัก)' : 'ตั้งรหัส PIN (ตัวเลข 4–6 หลัก)'}</label>
            <input id="pin-new" type="password" inputMode="numeric" maxLength={6} className="num" placeholder="••••" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
          </div>

          <div className="field">
            <label className="label" htmlFor="pin-confirm">ยืนยันรหัส PIN อีกครั้ง</label>
            <input id="pin-confirm" type="password" inputMode="numeric" maxLength={6} className="num" placeholder="••••" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))} />
          </div>

          <button id="btn-save-pin" className="btn-gold" disabled={busy || newPin.length < 4} onClick={handleSet}>
            {hasPin ? 'เปลี่ยนรหัส PIN' : 'ตั้งรหัส PIN'}
          </button>

          {hasPin && (
            <button id="btn-remove-pin" className="btn-danger" disabled={busy || !currentPin} onClick={handleRemove}>
              ปิดใช้งานรหัส PIN
            </button>
          )}
        </section>

        <section className="card stack" style={{ gap: 8 }}>
          <span style={{ fontWeight: 600 }}>มาตรฐานความปลอดภัยระบบ</span>
          <span className="label">• ตรวจ Telegram initData HMAC-SHA256 ด้วย BOT_TOKEN ที่เซิร์ฟเวอร์ทุกครั้ง</span>
          <span className="label">• รหัส PIN จัดเก็บแบบ Salted Scrypt Hash และจำกัดจำนวนครั้งที่เดาผิด</span>
          <span className="label">• ไฟล์สลิปเก็บในพื้นที่ส่วนตัว เข้าดูได้เฉพาะเจ้าของบัญชี</span>
          <span className="label">• ปิดบังเลขบัญชีอัตโนมัติใน Log และเก็บเฉพาะเลขท้าย 4 ตัว</span>
        </section>
      </div>
    </Sheet>
  );
}

/* ======================= 5. Trash & Edit History Page (ถังขยะ + ประวัติการแก้ไข) ======================= */
export function TrashAndHistoryPage({ onClose }) {
  const {
    transactions,
    wallets,
    categories,
    budgets,
    recurring,
    lifeTasks,
    lifeHabits,
    lifeGoals,
    history,
    settings,
    restoreTrashItem,
  } = useStore();
  const { toast } = useUi();
  const [tab, setTab] = useState('trash');

  const deletedItems = useMemo(() => {
    const out = [];
    for (const t of transactions) {
      if (t.deletedAt) {
        const c = categories.find((x) => x.id === t.categoryId);
        out.push({
          kind: 'transaction',
          id: t.id,
          title: `${t.type === 'transfer' ? 'โอนเงิน' : c?.name || 'ธุรกรรม'} · ${fmtCurrency(t.amount, t.currency)}`,
          sub: `${t.note || ''} · ลบเมื่อ ${dateTimeLabel(t.deletedAt, settings.yearFormat)}`,
          deletedAt: t.deletedAt,
        });
      }
    }
    for (const w of wallets) {
      if (w.deletedAt) out.push({ kind: 'wallet', id: w.id, title: `วอลเล็ท: ${w.name}`, sub: `ลบเมื่อ ${dateTimeLabel(w.deletedAt, settings.yearFormat)}`, deletedAt: w.deletedAt });
    }
    for (const c of categories) {
      if (c.deletedAt) out.push({ kind: 'category', id: c.id, title: `หมวดหมู่: ${c.name}`, sub: `ลบเมื่อ ${dateTimeLabel(c.deletedAt, settings.yearFormat)}`, deletedAt: c.deletedAt });
    }
    for (const b of budgets) {
      if (b.deletedAt) {
        const c = categories.find((x) => x.id === b.categoryId);
        out.push({ kind: 'budget', id: b.id, title: `งบประมาณ: ${c?.name || ''}`, sub: fmtTHB(b.amount), deletedAt: b.deletedAt });
      }
    }
    for (const r of recurring) {
      if (r.deletedAt) out.push({ kind: 'recurring', id: r.id, title: `รายการประจำ: ${r.note || fmtCurrency(r.amount, r.currency)}`, sub: r.frequency, deletedAt: r.deletedAt });
    }
    for (const lt of lifeTasks || []) {
      if (lt.deletedAt) out.push({ kind: 'life_task', id: lt.id, title: `สิ่งที่ต้องทำ: ${lt.title}`, sub: `ลบเมื่อ ${dateTimeLabel(lt.deletedAt, settings.yearFormat)}`, deletedAt: lt.deletedAt });
    }
    for (const lh of lifeHabits || []) {
      if (lh.deletedAt) out.push({ kind: 'life_habit', id: lh.id, title: `กิจวัตร: ${lh.title}`, sub: `ลบเมื่อ ${dateTimeLabel(lh.deletedAt, settings.yearFormat)}`, deletedAt: lh.deletedAt });
    }
    for (const lg of lifeGoals || []) {
      if (lg.deletedAt) out.push({ kind: 'life_goal', id: lg.id, title: `เป้าหมาย: ${lg.title}`, sub: `ลบเมื่อ ${dateTimeLabel(lg.deletedAt, settings.yearFormat)}`, deletedAt: lg.deletedAt });
    }
    return out.sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  }, [transactions, wallets, categories, budgets, recurring, lifeTasks, lifeHabits, lifeGoals, settings.yearFormat]);

  const handleRestore = async (item) => {
    await restoreTrashItem(item.kind, item.id);
    haptic('success');
    toast('กู้คืนข้อมูลเรียบร้อยแล้ว');
  };

  const actionLabel = { create: 'สร้างรายการ', update: 'แก้ไขรายการ', delete: 'ย้ายไปถังขยะ', restore: 'กู้คืนจากถังขยะ' };

  return (
    <Sheet title="ถังขยะและประวัติการแก้ไข" onClose={onClose} full>
      <div className="stack">
        <div className="seg">
          <button type="button" className={tab === 'trash' ? 'on' : ''} onClick={() => setTab('trash')}>ถังขยะ ({deletedItems.length})</button>
          <button type="button" id="tab-audit-history" className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>ประวัติการแก้ไข ({history.length})</button>
        </div>

        {tab === 'trash' ? (
          deletedItems.length === 0 ? (
            <div className="empty">
              <PngBadge name="menu-trash" size={48} className="empty-float-badge" />
              ไม่มีรายการในถังขยะ (ข้อมูลทุกรายการที่ลบจะถูกเก็บไว้ที่นี่เพื่อกู้คืนได้เสมอ)
            </div>
          ) : (
            <section className="card" style={{ padding: '6px 12px' }}>
              <div className="list">
                {deletedItems.map((it) => (
                  <div key={`${it.kind}-${it.id}`} className="item" style={{ cursor: 'default' }}>
                    <div className="col grow" style={{ gap: 2 }}>
                      <span className="truncate" style={{ fontWeight: 500 }}>{it.title}</span>
                      <span className="label-xs truncate">{it.sub}</span>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost btn-restore-item"
                      style={{ minHeight: 38, padding: '0 12px' }}
                      onClick={() => handleRestore(it)}
                    >
                      <PngIcon name="rotate-ccw" size={15} /> กู้คืน
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )
        ) : history.length === 0 ? (
          <div className="empty"><PngIcon name="history" size={24} />ยังไม่มีประวัติการแก้ไข</div>
        ) : (
          <section className="card" style={{ padding: '6px 12px' }}>
            <div className="list">
              {history.map((h) => (
                <div key={h.id} className="item" style={{ cursor: 'default', alignItems: 'flex-start' }}>
                  <div className="col grow" style={{ gap: 2 }}>
                    <div className="between">
                      <span style={{ fontWeight: 500 }}>{actionLabel[h.action] || h.action}</span>
                      <span className="label-xs">{dateTimeLabel(h.changedAt, settings.yearFormat)}</span>
                    </div>
                    <span className="label-xs">{h.summary}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}

/* ======================= 6. Phase 4 Telegram Bot Page (บอทแจ้งเตือน) ======================= */
export function BotSettingsPage({ onClose }) {
  const { serverUser, botPrefs, botConfigured, botMeta, updateBotPrefs, sendBotTest, setupBotWebhook } = useStore();
  const { toast } = useUi();
  const [chatId, setChatId] = useState(serverUser?.telegramId || '');
  const [sending, setSending] = useState(false);
  const [syncingWh, setSyncingWh] = useState(false);

  const toggle = async (patch) => {
    await updateBotPrefs(patch);
    toast('บันทึกการตั้งค่าแจ้งเตือนแล้ว');
  };

  const handleSetupWebhook = async () => {
    setSyncingWh(true);
    try {
      await setupBotWebhook();
      haptic('success');
      toast('เชื่อมต่อ Webhook และปุ่มเมนู Telegram เรียบร้อยแล้ว');
    } catch (e) {
      toast(e.message || 'ตั้งค่า Webhook ไม่สำเร็จ');
    } finally {
      setSyncingWh(false);
    }
  };

  const handleTest = async () => {
    setSending(true);
    try {
      if (chatId) await updateBotPrefs({ telegramChatId: chatId });
      await sendBotTest(chatId);
      haptic('success');
      toast('ส่งข้อความเข้า Telegram สำเร็จ!');
    } catch (e) {
      toast(e.message || 'ส่งข้อความไม่สำเร็จ');
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet title="บอทแจ้งเตือน Telegram (24 ชม.)" onClose={onClose} full>
      <div className="stack">
        <section className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 12 }}>
            <PngBadge name={botConfigured ? 'act-bot-online' : 'menu-bot'} size={44} />
            <div className="col grow" style={{ gap: 2 }}>
              <div className="row" style={{ gap: 6 }}>
                <span style={{ fontWeight: 600 }}>
                  {botMeta?.botUsername ? `@${botMeta.botUsername}` : 'สถานะ BOT_TOKEN (Serverless 24 ชม.)'}
                </span>
                {botConfigured && <PngIcon name="check-circle" size={16} />}
              </div>
              <span className="label-xs">
                {botConfigured
                  ? botMeta?.webhookUrl
                    ? `Webhook ออนไลน์ 24 ชม. (${botMeta.cloudStorage ? 'Cloud KV ถาวร' : 'Serverless Sync'})`
                    : 'เชื่อมต่อ BOT_TOKEN แล้ว พร้อมผูก Webhook อัตโนมัติ'
                  : 'ตั้งค่า BOT_TOKEN ใน Vercel Environment Variables เพื่อเปิดบอท 24 ชม.'}
              </span>
            </div>
          </div>
          {botConfigured && (
            <button type="button" className="btn-ghost" disabled={syncingWh} onClick={handleSetupWebhook} style={{ minHeight: 42 }}>
              <PngIcon name="rotate-ccw" size={16} className={syncingWh ? 'spin' : ''} />{' '}
              {syncingWh ? 'กำลังซิงก์ Webhook…' : 'เชื่อมต่อ / รีเฟรช Webhook & ปุ่มเปิดแอปอัตโนมัติ'}
            </button>
          )}
        </section>

        <section className="card stack" style={{ gap: 12 }}>
          <div className="between">
            <div className="col" style={{ gap: 0 }}>
              <span>แจ้งเตือนงบประมาณ</span>
              <span className="label-xs">ส่ง Telegram เมื่อใช้งบถึง 70% หรือเกิน 100%</span>
            </div>
            <Switch on={Boolean(botPrefs.budgetAlerts)} onChange={(v) => toggle({ budgetAlerts: v })} label="แจ้งเตือนงบประมาณ" />
          </div>

          <div className="between" style={{ paddingTop: 10, borderTop: '1px solid var(--line-2)' }}>
            <div className="col" style={{ gap: 0 }}>
              <span>แจ้งเตือนรายการประจำ</span>
              <span className="label-xs">แจ้งเตือนเมื่อระบบบันทึกรายการประจำให้อัตโนมัติ</span>
            </div>
            <Switch on={Boolean(botPrefs.recurringAlerts)} onChange={(v) => toggle({ recurringAlerts: v })} label="แจ้งเตือนรายการประจำ" />
          </div>

          <div className="between" style={{ paddingTop: 10, borderTop: '1px solid var(--line-2)' }}>
            <div className="col" style={{ gap: 0 }}>
              <span>สรุปยอดรายวันอัตโนมัติ</span>
              <span className="label-xs">ส่งสรุปยอดคงเหลือและรายรับ-รายจ่ายประจำวัน</span>
            </div>
            <Switch on={Boolean(botPrefs.dailySummary)} onChange={(v) => toggle({ dailySummary: v })} label="สรุปยอดรายวัน" />
          </div>

          {botPrefs.dailySummary && (
            <div className="field">
              <label className="label" htmlFor="bot-hour">เวลาส่งสรุปรายวัน</label>
              <select id="bot-hour" value={botPrefs.dailyHour ?? 20} onChange={(e) => toggle({ dailyHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>{String(h).padStart(2, '0')}:00 น.</option>
                ))}
              </select>
            </div>
          )}
        </section>

        <section className="card stack" style={{ gap: 10 }}>
          <span style={{ fontWeight: 600 }}>ทดสอบส่งแจ้งเตือน</span>
          {!serverUser?.telegramId && (
            <div className="field">
              <label className="label" htmlFor="bot-chat-id">Telegram Chat ID (กรณีเปิดนอกแอป Telegram)</label>
              <input id="bot-chat-id" className="num" placeholder="เช่น 123456789" value={chatId} onChange={(e) => setChatId(e.target.value)} />
            </div>
          )}
          <button id="btn-bot-test" className="btn-gold" disabled={sending} onClick={handleTest}>
            <PngIcon name="send-dark" size={18} /> {sending ? 'กำลังส่ง…' : 'ส่งสรุปเข้า Telegram ตอนนี้'}
          </button>
        </section>

        <section className="card stack" style={{ gap: 6 }}>
          <span style={{ fontWeight: 600 }}>คำสั่งด่วนและแนบรูปจริงในแชทบอท</span>
          <span className="label">• <b>ส่งรูปถ่ายสินค้า/อาหาร/สลิป</b> พร้อมพิมพ์ยอดใน Caption เช่น <code className="num">85 ข้าวมันไก่</code> หรือ <code className="num">+5000 ขายของ</code> — บันทึกพร้อมใช้รูปนั้นเป็นภาพจริงประจำรายการทันที</span>
          <span className="label">• <code className="num">/out 150 กาแฟ Café Amazon</code> — บันทึกรายจ่ายด่วนพร้อมโลโก้แบรนด์จริง</span>
          <span className="label">• <code className="num">/in 5000 ขายของ</code> — บันทึกรายรับด่วนผ่านแชท</span>
          <span className="label">• <code className="num">/summary</code> — ดูยอดรวมทุกวอลเล็ทและสรุปเดือนนี้ทันที</span>
        </section>
      </div>
    </Sheet>
  );
}
