import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { findDuplicate, walletBalance, collectAllTags, txTHB } from '../lib/calc';
import { fmtTHB, fmtCurrency, toLocalInput, dateTimeLabel, maskLast4, round2, round4 } from '../lib/format';
import { findProvider } from '../lib/logos';
import { findMerchant, detectMerchantCode, merchantsForCategory, resolveTxMerchant } from '../lib/merchants';
import { CHANNELS, channelInfo, inferChannelFromWallet } from '../lib/channels';
import { parseBankNotification } from '../lib/bankParser';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/soundFx';
import { WALLET_CURRENCIES, fetchPublicAddressBalance, DEFAULT_MARKET_RATES_THB } from '../lib/cryptoHub';
import { Sheet, WalletLogo, MerchantLogo, CategoryIcon, TxRealAvatar, useUi, Icon, PngIcon, Steps, NumericStepper } from './ui';
import { CategoryGrid, WalletSelect, ProviderPicker, IconPicker, ColorPicker } from './pickers';

const MAX_SLIP = 5 * 1024 * 1024;

export function evalSafeMathExpr(raw) {
  let s = String(raw ?? '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .replace(/[+\-*/.(]+$/, '');
  if (!s || !/^[0-9.+\-*/()]+$/.test(s)) return 0;

  let pos = 0;
  const parseExpr = () => {
    let v = parseTerm();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const rhs = parseTerm();
      v = op === '+' ? v + rhs : v - rhs;
    }
    return v;
  };
  const parseTerm = () => {
    let v = parseFactor();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const rhs = parseFactor();
      v = op === '*' ? v * rhs : rhs !== 0 ? v / rhs : 0;
    }
    return v;
  };
  const parseFactor = () => {
    if (s[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (s[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (s[pos] === '(') {
      pos++;
      const v = parseExpr();
      if (s[pos] === ')') pos++;
      return v;
    }
    const start = pos;
    while (pos < s.length && ((s[pos] >= '0' && s[pos] <= '9') || s[pos] === '.')) pos++;
    if (pos === start) return NaN;
    return parseFloat(s.slice(start, pos));
  };

  const out = parseExpr();
  if (pos !== s.length || !Number.isFinite(out) || out <= 0) return 0;
  return out;
}

/* ======================= Add / edit transaction (Expense / Income / Transfer + Multi-Coin + Tags + Real Photo & Official Brand) ======================= */
export function TxForm({ initial, defaultType, onClose, onAddWallet }) {
  const { activeWallets, categories, activeTx, settings, updateSettings, usdtRate, refreshRate, saveUsdtRate, saveTransaction, analyzeSlipFile, getSlipUrl } = useStore();
  const { confirm, toast, openSlip } = useUi();

  const fxMap = useMemo(() => ({ ...DEFAULT_MARKET_RATES_THB, USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) }), [usdtRate, settings]);
  const currencyOptions = useMemo(() => ['THB', ...Object.keys(fxMap).filter((c) => c !== 'THB')], [fxMap]);

  const isEdit = Boolean(initial?.id);
  const [type, setType] = useState(initial?.type || defaultType || 'expense');

  const defaultWallet = activeWallets.find((w) => w.id === initial?.walletId) || activeWallets[0] || null;
  const [walletId, setWalletId] = useState(defaultWallet?.id || null);
  const secondWallet =
    activeWallets.find((w) => w.id === initial?.toWalletId) ||
    activeWallets.find((w) => w.id !== defaultWallet?.id) ||
    null;
  const [toWalletId, setToWalletId] = useState(secondWallet?.id || null);

  const [currency, setCurrency] = useState(initial?.currency || defaultWallet?.currency || 'THB');
  const [amount, setAmount] = useState(isEdit ? String(initial.amount) : '');
  const [fxRate, setFxRate] = useState(String(initial?.fxRate && initial.fxRate !== 1 ? initial.fxRate : fxMap[initial?.currency] || usdtRate || 34.5));
  const [toAmount, setToAmount] = useState(isEdit && initial?.toAmount != null ? String(initial.toAmount) : '');
  const [fee, setFee] = useState(isEdit && initial?.fee ? String(initial.fee) : '');

  const [categoryId, setCategoryId] = useState(initial?.categoryId && initial.categoryId !== 'transfer' ? initial.categoryId : null);
  const [merchantCode, setMerchantCode] = useState(initial?.merchantCode || '');
  const [merchantSheet, setMerchantSheet] = useState(false);
  const [channel, setChannel] = useState(initial?.channel || inferChannelFromWallet(defaultWallet));
  const [date, setDate] = useState(toLocalInput(initial?.date || new Date()));
  const [reference, setReference] = useState(initial?.reference || '');
  const [note, setNote] = useState(initial?.note || '');
  const [tags, setTags] = useState(initial?.tags || []);
  const [tagInput, setTagInput] = useState('');

  const [slipFile, setSlipFile] = useState(undefined);
  const [slipPreview, setSlipPreview] = useState(null);
  const [slipHash, setSlipHash] = useState(initial?.slipHash || null);
  const [counterpartyName, setCounterpartyName] = useState(initial?.counterpartyName || '');
  const [scanningSlip, setScanningSlip] = useState(false);
  const [slipScanBadge, setSlipScanBadge] = useState(null);
  const [slipDupWarn, setSlipDupWarn] = useState(null);
  const [pickWallet, setPickWallet] = useState(null); // null | 'from' | 'to'
  const [catModal, setCatModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fetchingRate, setFetchingRate] = useState(false);
  const fileRef = useRef();
  const camRef = useRef();

  const knownTags = useMemo(() => collectAllTags(activeTx), [activeTx]);

  // Effective official merchant: explicit selection ('__NONE__' disables auto), else strict unambiguous match from note/tags
  const autoDetectedMerchant = useMemo(() => {
    if (merchantCode) return null;
    return detectMerchantCode([note, ...tags, reference].filter(Boolean).join(' '));
  }, [merchantCode, note, tags, reference]);

  const effectiveMerchantCode =
    merchantCode === '__NONE__' ? null : merchantCode || autoDetectedMerchant || null;
  const activeMerchantObj = effectiveMerchantCode ? findMerchant(effectiveMerchantCode) : null;
  const quickMerchants = useMemo(() => merchantsForCategory(categoryId).slice(0, 14), [categoryId]);

  useEffect(() => {
    let url;
    if (initial?.slipId && slipFile === undefined) {
      getSlipUrl(initial.slipId).then((u) => setSlipPreview((url = u)));
    }
    return () => url && URL.revokeObjectURL(url);
  }, [initial, getSlipUrl]); // eslint-disable-line

  useEffect(() => {
    if (type !== 'transfer') {
      const c = categories.find((x) => x.id === categoryId && !x.deletedAt);
      if (c && c.type !== type) setCategoryId(null);
    }
  }, [type]); // eslint-disable-line

  const wallet = activeWallets.find((w) => w.id === walletId);
  const toWallet = activeWallets.find((w) => w.id === toWalletId);
  const destCur = toWallet?.currency || 'THB';
  const crossCurrency = type === 'transfer' && wallet && toWallet && currency !== destCur;
  const needsFx = currency !== 'THB' || crossCurrency;

  const rawEvaluatedAmt = evalSafeMathExpr(amount);
  const amt = currency === 'THB' ? round2(rawEvaluatedAmt) : round4(rawEvaluatedAmt);
  const hasMathExpr = /[+\-*/()]/.test(String(amount));
  const rateNum = parseFloat(String(fxRate).replace(/,/g, '')) || fxMap[currency] || usdtRate || 34.5;
  const feeNum = parseFloat(String(fee).replace(/,/g, '')) || 0;
  const computedThb = currency !== 'THB' ? round2(amt * rateNum) : round2(amt);

  const autoDestAmt = useMemo(() => {
    if (!amt || type !== 'transfer') return 0;
    if (currency === destCur) return amt;
    return currency !== 'THB' && destCur === 'THB' ? round2(amt * rateNum) : round4(amt / rateNum);
  }, [amt, type, currency, destCur, rateNum]);

  const selectChannel = (chCode) => {
    setChannel(chCode);
    const ch = channelInfo(chCode);
    const match =
      activeWallets.find((w) => w.providerCode === ch.defaultProvider) ||
      activeWallets.find((w) => w.group === ch.group);
    if (match) {
      setWalletId(match.id);
      setCurrency(match.currency || (chCode === 'USDT' ? 'USDT' : 'THB'));
    } else if (chCode === 'USDT') {
      setCurrency('USDT');
    }
  };

  const handleRefreshRate = async () => {
    setFetchingRate(true);
    try {
      const res = await refreshRate();
      setFxRate(String(res.rate));
      toast(res.source === 'live' ? `อัปเดตเรทล่าสุด ${res.rate} บาท/USDT` : `ใช้เรทที่บันทึกไว้ ${res.rate} บาท/USDT`);
    } catch {
      toast('ไม่สามารถดึงเรทได้');
    } finally {
      setFetchingRate(false);
    }
  };

  const addTag = (raw) => {
    const clean = String(raw || '').trim().replace(/^#+/, '').slice(0, 30);
    if (!clean) return;
    if (!tags.includes(clean)) setTags([...tags, clean]);
    setTagInput('');
  };

  const valid =
    amt > 0 &&
    walletId &&
    date &&
    (type === 'transfer' ? toWalletId && toWalletId !== walletId : Boolean(categoryId));

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return toast('รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP');
    if (f.size > MAX_SLIP) return toast('ไฟล์ต้องมีขนาดไม่เกิน 5MB');
    setSlipFile(f);
    setSlipPreview(URL.createObjectURL(f));
    setSlipDupWarn(null);
    setSlipScanBadge(null);
    setScanningSlip(true);

    try {
      const res = await analyzeSlipFile(f);
      if (res.slipHash) setSlipHash(res.slipHash);
      if (res.counterpartyName) setCounterpartyName(res.counterpartyName);

      if (res.duplicate && !isEdit) {
        setSlipDupWarn(res.duplicateReason || 'สลิปหรือเลขอ้างอิงนี้มีในระบบแล้ว');
        haptic('warning');
        toast(`⚠️ สลิปซ้ำ: ${res.duplicateReason || 'เคยบันทึกไปแล้ว'}`);
      }

      const foundSomething = Boolean(res.amount > 0 || res.reference || res.senderBankCode || res.merchantCode);
      if (foundSomething) {
        if (res.type) setType(res.type);
        if (res.amount > 0) setAmount(String(res.amount));
        if (res.currency) {
          setCurrency(res.currency);
          if (res.currency !== 'THB' && fxMap[res.currency]) setFxRate(String(fxMap[res.currency]));
        }
        if (res.walletId) {
          setWalletId(res.walletId);
          const matchW = activeWallets.find((w) => w.id === res.walletId);
          if (matchW) setChannel(inferChannelFromWallet(matchW));
        }
        if (res.type === 'transfer' && res.toWalletId) {
          setToWalletId(res.toWalletId);
        }
        if (res.type !== 'transfer' && res.categoryId) {
          setCategoryId(res.categoryId);
        }
        if (res.merchantCode) {
          setMerchantCode(res.merchantCode);
        }
        if (res.date) {
          setDate(toLocalInput(res.date));
        }
        if (res.reference) {
          setReference(res.reference);
        }
        if (res.note && (!note.trim() || !isEdit)) {
          setNote(res.note);
        }
        if (Array.isArray(res.tags) && res.tags.length > 0) {
          setTags((prev) => [...new Set([...prev, ...res.tags])]);
        }

        const summaryBits = [
          res.amount > 0 ? fmtCurrency(res.amount, res.currency || 'THB') : null,
          res.qrDetected ? 'Mini-QR แท้' : null,
          res.matchedMemory ? 'จำหมวดผู้รับประจำ' : null,
        ].filter(Boolean);
        setSlipScanBadge(summaryBits.join(' · ') || 'ดึงข้อมูลจากสลิปแล้ว');
        if (!res.duplicate) {
          haptic('success');
          toast('อ่านข้อมูลจากสลิปและกรอกให้อัตโนมัติแล้ว');
        }
      }
    } catch {
      /* graceful silent fallback for regular item/food photos */
    } finally {
      setScanningSlip(false);
    }
  };

  const [parseOpen, setParseOpen] = useState(false);
  const [rawSms, setRawSms] = useState('');

  const applyParsedSms = (txt) => {
    const p = parseBankNotification(txt);
    if (!p) {
      toast('ไม่พบยอดเงินในข้อความ กรุณาตรวจสอบข้อความแจ้งเตือน');
      return;
    }
    setType(p.type);
    setAmount(String(p.amount));
    setCurrency(p.currency);
    if (p.currency !== 'THB') {
      setFxRate(fxMap[p.currency] ? String(fxMap[p.currency]) : '');
    } else {
      setFxRate('1');
    }
    setCategoryId(p.categoryId);
    if (p.merchantCode) setMerchantCode(p.merchantCode);
    setNote(p.note);
    const matchW = activeWallets.find((w) => w.providerCode === p.providerCode);
    if (matchW) {
      setWalletId(matchW.id);
      setChannel(inferChannelFromWallet(matchW));
    }
    setParseOpen(false);
    setRawSms('');
    haptic('success');
    toast(`ดึงข้อมูลจาก ${p.providerCode} สำเร็จ`);
  };

  const save = async () => {
    if (!valid || saving) return;
    if (tagInput.trim()) addTag(tagInput);
    const finalTags = tagInput.trim()
      ? [...new Set([...tags, tagInput.trim().replace(/^#+/, '')])]
      : tags;

    const explicitRate = parseFloat(String(fxRate).replace(/,/g, ''));
    const effectiveFx = currency === 'THB' ? 1 : explicitRate > 0 ? explicitRate : 0;

    const draft = {
      id: isEdit ? initial.id : undefined,
      type,
      amount: amt,
      currency,
      fxRate: effectiveFx,
      amountTHB: currency === 'THB' ? round2(amt) : effectiveFx > 0 ? round2(amt * effectiveFx) : null,
      categoryId: type === 'transfer' ? 'transfer' : categoryId,
      walletId,
      toWalletId: type === 'transfer' ? toWalletId : null,
      toAmount:
        type === 'transfer'
          ? toAmount && parseFloat(toAmount) > 0
            ? parseFloat(toAmount)
            : autoDestAmt
          : null,
      fee: type === 'transfer' ? feeNum : 0,
      channel,
      merchantCode: type === 'transfer' ? null : merchantCode === '__NONE__' ? '__NONE__' : effectiveMerchantCode,
      date: new Date(date).toISOString(),
      reference: reference.trim(),
      note: note.trim(),
      tags: finalTags,
      slipHash,
      counterpartyName: type === 'transfer' ? null : (counterpartyName || '').trim() || null,
    };

    const dup = findDuplicate(activeTx, draft, isEdit ? initial.id : undefined);
    if (dup || (slipDupWarn && !isEdit)) {
      haptic('warning');
      const ok = await confirm({
        title: slipDupWarn ? 'ตรวจพบสลิปซ้ำในระบบ!' : 'อาจเป็นรายการซ้ำ',
        message: slipDupWarn
          ? `${slipDupWarn} — คุณต้องการบังคับบันทึกซ้ำหรือไม่?`
          : `พบรายการยอด ${fmtCurrency(dup.amount, dup.currency)} เวลาหรือเลขอ้างอิงตรงกับรายการเดิม${dup.reference ? ` (อ้างอิง: ${dup.reference})` : ''} ต้องการบันทึกซ้ำหรือไม่?`,
        okText: 'บันทึกต่อ',
      });
      if (!ok) return;
    }

    setSaving(true);
    try {
      if (currency === 'USDT' && effectiveFx > 0) await saveUsdtRate(effectiveFx).catch(() => {});
      await saveTransaction(draft, slipFile);
      haptic('success');
      toast(isEdit ? 'บันทึกการแก้ไขแล้ว' : 'บันทึกรายการแล้ว');
      onClose();
    } catch (err) {
      toast(err.message || 'บันทึกไม่สำเร็จ');
      setSaving(false);
    }
  };

  const smartTemplates = useMemo(() => {
    const pinned = (settings?.quickPresets || []).filter((p) => p.type === type);
    const freqMap = new Map();
    for (const t of activeTx) {
      if (t.type !== type || !t.categoryId || t.amount <= 0) continue;
      const cat = categories.find((c) => c.id === t.categoryId && !c.deletedAt);
      if (!cat) continue;
      const label = (t.note || cat.name || '').trim().slice(0, 22);
      const key = `${t.categoryId}|${Math.round(t.amount)}|${label}`;
      const cur = freqMap.get(key);
      if (cur) cur.count += 1;
      else {
        freqMap.set(key, {
          id: `auto_${key}`,
          label: label || cat.name,
          type: t.type,
          amount: t.amount,
          categoryId: t.categoryId,
          walletId: t.walletId,
          note: t.note || '',
          count: 1,
          auto: true,
        });
      }
    }
    const autoTop = [...freqMap.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
    const combined = [...pinned];
    for (const a of autoTop) {
      if (combined.length >= 6) break;
      if (!combined.some((p) => p.label === a.label && Number(p.amount) === Number(a.amount))) {
        combined.push(a);
      }
    }
    return combined;
  }, [settings?.quickPresets, activeTx, categories, type]);

  const applyQuickTemplate = (tpl) => {
    sfx.tap();
    if (tpl.amount > 0) setAmount(String(tpl.amount));
    if (tpl.categoryId) setCategoryId(tpl.categoryId);
    if (tpl.walletId && activeWallets.some((w) => w.id === tpl.walletId)) {
      setWalletId(tpl.walletId);
    }
    if (typeof tpl.note === 'string') setNote(tpl.note);
    toast(`เติมข้อมูลด่วน "${tpl.label}" แล้ว`);
  };

  const pinCurrentAsPreset = async () => {
    if (!(amt > 0) || (type !== 'transfer' && !categoryId)) {
      toast('กรุณากรอกยอดเงินและเลือกหมวดหมู่ก่อนปักหมุด');
      return;
    }
    const cat = categories.find((c) => c.id === categoryId);
    const label = (note.trim() || cat?.name || 'รายการด่วน').slice(0, 24);
    const nextList = [
      {
        id: `qp_${Date.now()}`,
        label,
        type,
        amount: amt,
        categoryId: type === 'transfer' ? null : categoryId,
        walletId,
        note: note.trim().slice(0, 60),
      },
      ...(settings?.quickPresets || []).filter((p) => !(p.label === label && p.type === type)),
    ].slice(0, 12);
    await updateSettings({ quickPresets: nextList });
    sfx.profileSave();
    toast(`ปักหมุดปุ่มลัด "${label}" แล้ว`);
  };

  return (
    <Sheet title={isEdit ? 'แก้ไขรายการ' : 'บันทึกรายการ'} onClose={onClose}>
      <div className="stack">
        {/* 3 Tabs: รายจ่าย | รายรับ | โอน */}
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={type === 'expense'} className={type === 'expense' ? 'on t-expense' : ''} onClick={() => setType('expense')}>รายจ่าย</button>
          <button type="button" role="tab" aria-selected={type === 'income'} className={type === 'income' ? 'on t-income' : ''} onClick={() => setType('income')}>รายรับ</button>
          <button type="button" id="tab-transfer" role="tab" aria-selected={type === 'transfer'} className={type === 'transfer' ? 'on t-transfer' : ''} onClick={() => setType('transfer')}>โอน</button>
        </div>

        {/* 1-Tap Smart Slip Auto-Scan + Bank Notification Paste + Smart Quick Templates */}
        {!isEdit && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                id="btn-quick-scan-slip"
                className="btn-gold grow"
                style={{ minHeight: 46, padding: '0 12px', fontSize: 14.5 }}
                disabled={scanningSlip}
                onClick={() => fileRef.current?.click()}
              >
                {scanningSlip ? (
                  <>
                    <PngIcon name="loader-dark" size={17} className="spin" /> กำลังสแกนอ่านสลิป…
                  </>
                ) : (
                  <>
                    <PngIcon name="sparkles-dark" size={17} /> สแกนสลิป / ใบเสร็จอัตโนมัติ
                  </>
                )}
              </button>
              <button
                type="button"
                id="btn-toggle-autoparse"
                className="btn-ghost"
                style={{ minHeight: 46, padding: '0 12px', fontSize: 13.5 }}
                onClick={() => setParseOpen((o) => !o)}
              >
                <PngIcon name="paste" size={16} /> วางแจ้งเตือน
              </button>
            </div>

            {type !== 'transfer' && (smartTemplates.length > 0 || amt > 0) && (
              <div className="quick-tpl-bar">
                {smartTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="quick-tpl-chip"
                    onClick={() => applyQuickTemplate(tpl)}
                  >
                    <span>{tpl.label}</span>
                    <strong className="num">฿{tpl.amount.toLocaleString()}</strong>
                  </button>
                ))}
                {amt > 0 && categoryId && (
                  <button
                    type="button"
                    className="quick-tpl-chip pin"
                    onClick={pinCurrentAsPreset}
                  >
                    <PngIcon name="plus" size={12} /> ปักหมุดด่วน
                  </button>
                )}
              </div>
            )}

            {slipDupWarn && (
              <div
                id="tx-slip-dup-banner"
                className="row"
                style={{
                  gap: 8,
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: 'rgba(255, 176, 32, 0.14)',
                  border: '1px solid rgba(255, 176, 32, 0.45)',
                  color: 'var(--warn)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <PngIcon name="alert" size={17} />
                <span>สลิปซ้ำ: {slipDupWarn}</span>
              </div>
            )}

            {slipScanBadge && !slipDupWarn && (
              <div
                id="tx-slip-ok-banner"
                className="row"
                style={{
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 12,
                  background: 'rgba(39, 209, 142, 0.12)',
                  border: '1px solid rgba(39, 209, 142, 0.35)',
                  color: 'var(--ok)',
                  fontSize: 13,
                  fontWeight: 500,
                }}
              >
                <PngIcon name="check" size={16} />
                <span>อ่านสลิปสำเร็จ: {slipScanBadge}</span>
              </div>
            )}

            {parseOpen && (
              <div className="card stack" style={{ gap: 8, padding: 12 }}>
                <span className="label-xs">
                  รองรับ K PLUS, MAKE, KTC, SCB Connect, BBL, KTB, Krungsri, TTB, TrueMoney และสกุลเงินต่างประเทศ
                </span>
                <textarea
                  id="autoparse-input"
                  rows={3}
                  placeholder="วางข้อความ เช่น รายการเงินออก 455.00 บาท จาก K PLUS ชำระค่า Grab หรือ ใช้บัตร KTC USD 19.99 ที่ OPENAI"
                  value={rawSms}
                  onChange={(e) => setRawSms(e.target.value)}
                />
                <button type="button" id="btn-run-autoparse" className="btn-gold" style={{ minHeight: 42 }} onClick={() => applyParsedSms(rawSms)}>
                  อ่านยอดและกรอกอัตโนมัติ
                </button>
              </div>
            )}
          </div>
        )}

        {/* Amount + Currency (THB / USDT / custom FX) + Inline Math & Bill-Split */}
        <div className="card stack" style={{ padding: '12px 16px', gap: 8 }}>
          <div className="between" style={{ flexWrap: 'wrap', gap: 6 }}>
            <span className="label">จำนวนเงิน ({currency === 'THB' ? 'บาท' : currency}) · พิมพ์บวกลบ/หารบิลได้</span>
            <div className="seg" style={{ minWidth: 132, padding: 2 }}>
              {currencyOptions.map((c) => (
                <button
                  key={c}
                  type="button"
                  id={`cur-${c}`}
                  style={{ minHeight: 32, padding: '0 8px', fontSize: 14 }}
                  className={currency === c ? 'on' : ''}
                  onClick={() => {
                    setCurrency(c);
                    if (c !== 'THB' && fxMap[c]) setFxRate(String(fxMap[c]));
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <span className={`num-lg ${type}`}>{currency === 'THB' ? '฿' : currency === 'USDT' ? '₮' : currency}</span>
            <input
              id="tx-amount"
              className={`amount-input ${type}`}
              inputMode="text"
              placeholder={currency === 'USDT' ? '0.0000' : '0.00 หรือ 120+65'}
              value={amount}
              autoFocus={!isEdit}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,+\-*/()]/g, ''))}
            />
          </div>

          {hasMathExpr && amt > 0 && (
            <div className="between" style={{ paddingTop: 4, borderTop: '1px dashed var(--line-2)' }}>
              <span className="label-xs">ผลลัพธ์คำนวณอัตโนมัติ</span>
              <button
                id="btn-apply-math"
                type="button"
                className="f-chip active num"
                style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                onClick={() => setAmount(String(amt))}
              >
                = {fmtCurrency(amt, currency)} (แตะรวมยอด)
              </button>
            </div>
          )}

          <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
            {[100, 500, 1000].map((step) => (
              <button
                key={step}
                type="button"
                className="f-chip num"
                style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5 }}
                onClick={() => setAmount(String(round2((amt || 0) + step)))}
              >
                +{step.toLocaleString('en-US')}
              </button>
            ))}
            {amt > 0 && (
              <>
                <button
                  id="btn-split-2"
                  type="button"
                  className="f-chip"
                  style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5 }}
                  onClick={() => setAmount(String(currency === 'THB' ? round2(amt / 2) : round4(amt / 2)))}
                >
                  ÷2 หารครึ่ง
                </button>
                <button
                  id="btn-split-4"
                  type="button"
                  className="f-chip"
                  style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5 }}
                  onClick={() => setAmount(String(currency === 'THB' ? round2(amt / 4) : round4(amt / 4)))}
                >
                  ÷4
                </button>
                <button
                  id="btn-add-vat"
                  type="button"
                  className="f-chip"
                  style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5 }}
                  onClick={() => setAmount(String(currency === 'THB' ? round2(amt * 1.07) : round4(amt * 1.07)))}
                >
                  +VAT 7%
                </button>
              </>
            )}
          </div>

          {currency !== 'THB' && amt > 0 && (
            <div className="between" style={{ paddingTop: 6, borderTop: '1px solid var(--line-2)' }}>
              <span className="label-xs">คิดเป็นเงินบาท</span>
              <span className="num-md gold">≈ {fmtTHB(computedThb)}</span>
            </div>
          )}
        </div>

        {/* Foreign currency / Cross-currency exchange rate */}
        {needsFx && (
          <div className="card" style={{ padding: '10px 14px' }}>
            <div className="between">
              <label className="label" htmlFor="tx-fx-rate">เรทแลกเปลี่ยน (บาท / 1 {currency === 'THB' ? destCur : currency})</label>
              {currency === 'USDT' && (
                <button type="button" className="link" style={{ minHeight: 32 }} onClick={handleRefreshRate} disabled={fetchingRate}>
                  <PngIcon name="refresh" size={14} className={fetchingRate ? 'spin' : ''} /> {fetchingRate ? 'กำลังดึง…' : 'ดึงเรทล่าสุด'}
                </button>
              )}
            </div>
            <input
              id="tx-fx-rate"
              inputMode="decimal"
              className="num"
              value={fxRate}
              onChange={(e) => setFxRate(e.target.value.replace(/[^\d.,]/g, ''))}
            />
          </div>
        )}

        {/* Transfer Wallets OR Category + Channel */}
        {type === 'transfer' ? (
          <div className="stack" style={{ gap: 10 }}>
            <div className="field">
              <span className="label">โอนจากวอลเล็ท (ต้นทาง)</span>
              <button id="tx-from-wallet" type="button" className="pick-btn" onClick={() => setPickWallet('from')}>
                {wallet ? <WalletLogo code={wallet.providerCode} /> : <span className="logo-fallback">—</span>}
                <span className="col grow">
                  <span className="truncate">{wallet?.name || 'เลือกวอลเล็ทต้นทาง'}</span>
                  <span className="label-xs num">{wallet?.currency || 'THB'}{wallet?.last4 ? ` · ${maskLast4(wallet.last4)}` : ''}</span>
                </span>
                <PngIcon name="chevron-right" size={18} />
              </button>
            </div>

            <div className="row" style={{ justifyContent: 'center' }}>
              <span className="icon-btn" style={{ width: 36, height: 36, borderRadius: '50%', color: 'var(--gold)' }}>
                <PngIcon name="arrow-down" size={18} />
              </span>
            </div>

            <div className="field">
              <span className="label">ไปยังวอลเล็ท (ปลายทาง)</span>
              <button id="tx-to-wallet" type="button" className="pick-btn" onClick={() => setPickWallet('to')}>
                {toWallet ? <WalletLogo code={toWallet.providerCode} /> : <span className="logo-fallback">—</span>}
                <span className="col grow">
                  <span className="truncate">{toWallet?.name || 'เลือกวอลเล็ทปลายทาง'}</span>
                  <span className="label-xs num">{toWallet?.currency || 'THB'}{toWallet?.last4 ? ` · ${maskLast4(toWallet.last4)}` : ''}</span>
                </span>
                <PngIcon name="chevron-right" size={18} />
              </button>
            </div>

            {activeWallets.length < 2 && (
              <button type="button" className="btn-ghost" onClick={onAddWallet}>
                <PngIcon name="plus" size={18} /> เพิ่มวอลเล็ทที่สองเพื่อโอนเงิน
              </button>
            )}

            {crossCurrency && (
              <div className="field">
                <label className="label" htmlFor="tx-to-amount">ยอดที่ได้รับปลายทาง ({destCur})</label>
                <input
                  id="tx-to-amount"
                  inputMode="decimal"
                  className="num"
                  placeholder={String(autoDestAmt || '0')}
                  value={toAmount}
                  onChange={(e) => setToAmount(e.target.value.replace(/[^\d.,]/g, ''))}
                />
                <span className="label-xs">คำนวณตามเรทอัตโนมัติ: {fmtCurrency(autoDestAmt, destCur)}</span>
              </div>
            )}

            <div className="field">
              <label className="label" htmlFor="tx-fee">ค่าธรรมเนียมโอน ({currency}, ไม่บังคับ)</label>
              <input id="tx-fee" inputMode="decimal" className="num" placeholder="0.00" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.,]/g, ''))} />
            </div>
          </div>
        ) : (
          <>
            <div className="field">
              <div className="between">
                <span className="label">หมวดหมู่</span>
                <button type="button" className="link" style={{ minHeight: 34 }} onClick={() => setCatModal(true)}>
                  <PngIcon name="plus" size={15} /> เพิ่มหมวด
                </button>
              </div>
              <CategoryGrid type={type} value={categoryId} onPick={(c) => setCategoryId(c.id)} />
            </div>

            {/* Official Merchant / Brand Logo Quick Selector ("ใช้ภาพของจริงของรายการนั้น ห้ามใช้ภาพมั่ว") */}
            <div className="field">
              <div className="between">
                <span className="label row" style={{ gap: 5 }}>
                  <PngIcon name="store-gold" size={15} /> ร้านค้า / แบรนด์จริง (ไม่บังคับ)
                </span>
                <div className="row" style={{ gap: 8 }}>
                  {activeMerchantObj && (
                    <button
                      type="button"
                      className="label-xs"
                      style={{ color: '#ff8a95' }}
                      onClick={() => setMerchantCode('__NONE__')}
                    >
                      ไม่ใช้โลโก้ร้าน
                    </button>
                  )}
                  <button
                    type="button"
                    id="btn-pick-merchant"
                    className="link"
                    style={{ minHeight: 32 }}
                    onClick={() => setMerchantSheet(true)}
                  >
                    ดูทั้งหมด
                  </button>
                </div>
              </div>

              {activeMerchantObj && (
                <div
                  className="between"
                  style={{
                    padding: '8px 11px',
                    borderRadius: 13,
                    background: 'rgba(228, 201, 139, 0.1)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <div className="row" style={{ gap: 9, minWidth: 0 }}>
                    <MerchantLogo code={activeMerchantObj.code} size={30} rounded={8} />
                    <div className="col" style={{ gap: 0, minWidth: 0 }}>
                      <span className="truncate" style={{ fontWeight: 600, fontSize: 14 }}>
                        {activeMerchantObj.name}
                      </span>
                      <span className="label-xs" style={{ fontSize: 11.5 }}>
                        {merchantCode ? 'เลือกโลโก้ทางการของร้านนี้แล้ว' : 'ตรวจพบโลโก้ทางการจากชื่อรายการอัตโนมัติ'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn plain"
                    style={{ width: 32, height: 32 }}
                    onClick={() => setMerchantCode('__NONE__')}
                    aria-label="ล้างโลโก้ร้านค้า"
                  >
                    <PngIcon name="x" size={16} />
                  </button>
                </div>
              )}

              <div className="merchant-strip" role="region" aria-label="เลือกร้านค้าหรือแบรนด์ของจริง">
                {quickMerchants.map((m) => {
                  const isOn = effectiveMerchantCode === m.code;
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
                      <MerchantLogo code={m.code} size={24} rounded={7} />
                      <span className="ce-clamp-2">{m.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field">
              <span className="label">ช่องทางชำระเงิน</span>
              <div className="channel-grid" role="radiogroup" aria-label="ช่องทาง">
                {CHANNELS.map((ch) => (
                  <button
                    key={ch.code}
                    type="button"
                    id={`ch-${ch.code}`}
                    role="radio"
                    aria-checked={channel === ch.code}
                    className={`ch-btn ${channel === ch.code ? 'on' : ''}`}
                    onClick={() => selectChannel(ch.code)}
                  >
                    <Icon name={ch.icon} size={18} />
                    <span>{ch.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <span className="label">บัญชี / วอลเล็ท</span>
              <button id="tx-wallet" type="button" className="pick-btn" onClick={() => setPickWallet('from')}>
                {wallet ? <WalletLogo code={wallet.providerCode} /> : <span className="logo-fallback">—</span>}
                <span className="col grow">
                  <span className="truncate">{wallet?.name || 'เลือกวอลเล็ท'}</span>
                  <span className="label-xs num">{wallet?.currency || 'THB'}{wallet?.last4 ? ` · ${maskLast4(wallet.last4)}` : ''}</span>
                </span>
                <PngIcon name="chevron-right" size={18} />
              </button>
            </div>
          </>
        )}

        <div className="field">
          <label className="label row" style={{ gap: 5 }} htmlFor="tx-note"><PngIcon name="sticky-note" size={15} /> ชื่อรายการ / โน้ต (แสดงบนหน้ารายการ)</label>
          <textarea
            id="tx-note"
            rows={2}
            placeholder="เช่น กาแฟ Café Amazon, ค่าไฟ PEA, ข้าวมันไก่, ยิงแอด Meta"
            value={note}
            onChange={(e) => {
              const v = e.target.value;
              setNote(v);
              if (merchantCode === '__NONE__' && !v.trim()) setMerchantCode('');
            }}
          />
        </div>

        {/* Real Item Photo / Slip Attachment — becomes #1 real thumbnail on TxRow! */}
        <div className="field">
          <div className="between">
            <span className="label">รูปจริงของรายการ / รูปสลิป (แสดงเป็นภาพประจำรายการทันที)</span>
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onFile} />
          <input ref={camRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={onFile} />
          {slipPreview ? (
            <div className="stack" style={{ gap: 8 }}>
              <div style={{ position: 'relative' }}>
                <img
                  className="slip-prev"
                  src={slipPreview}
                  alt="รูปจริงของรายการ"
                  style={{ cursor: 'zoom-in' }}
                  onClick={() => openSlip({ src: slipPreview, caption: 'รูปจริงของรายการ / สลิป' })}
                />
                <button
                  type="button"
                  className="slip-pill"
                  style={{ position: 'absolute', right: 8, bottom: 8, background: 'rgba(7,8,12,0.82)' }}
                  onClick={() => openSlip({ src: slipPreview, caption: 'รูปจริงของรายการ / สลิป' })}
                >
                  <PngIcon name="maximize" size={14} /> ขยายเต็มจอ
                </button>
              </div>
              <div className="row">
                <button type="button" className="btn-ghost grow" onClick={() => camRef.current.click()}><PngIcon name="camera" size={17} /> ถ่ายใหม่</button>
                <button type="button" className="btn-ghost grow" onClick={() => fileRef.current.click()}><PngIcon name="image-plus" size={17} /> เลือกรูป</button>
                <button type="button" className="btn-ghost" style={{ color: '#ff8a95', borderColor: 'rgba(255,92,108,.35)', background: 'rgba(255,92,108,.06)' }} onClick={() => { setSlipFile(null); setSlipPreview(null); }}>
                  <PngIcon name="trash" size={17} />
                </button>
              </div>
            </div>
          ) : (
            <div className="row" style={{ gap: 8 }}>
              <button
                id="tx-camera"
                type="button"
                className="btn-ghost grow"
                style={{ minHeight: 50 }}
                onClick={() => camRef.current.click()}
              >
                <PngIcon name="camera" size={19} /> ถ่ายรูปของจริง
              </button>
              <button
                id="tx-slip"
                type="button"
                className="btn-ghost grow"
                style={{ minHeight: 50 }}
                onClick={() => fileRef.current.click()}
              >
                <PngIcon name="image-plus" size={19} /> แนบรูป / สลิป
              </button>
            </div>
          )}
        </div>

        <div className="field">
          <label className="label row" style={{ gap: 5 }} htmlFor="tx-date"><PngIcon name="calendar-clock" size={15} /> วันที่-เวลา</label>
          <input id="tx-date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        {/* Phase 2: Tags */}
        <div className="field">
          <label className="label row" style={{ gap: 5 }} htmlFor="tx-tags"><PngIcon name="tag" size={15} /> แท็ก (ไม่บังคับ)</label>
          <div className="row" style={{ gap: 8 }}>
            <input
              id="tx-tags"
              placeholder="พิมพ์ชื่อแท็ก เช่น ลูกค้าA, ทริปญี่ปุ่น"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag(tagInput);
                }
              }}
            />
            <button type="button" id="btn-add-tag" className="btn-ghost" onClick={() => addTag(tagInput)}>เพิ่ม</button>
          </div>
          {tags.length > 0 && (
            <div className="tag-list" style={{ marginTop: 4 }}>
              {tags.map((tg) => (
                <span key={tg} className="tag-chip">
                  #{tg}
                  <button type="button" onClick={() => setTags(tags.filter((x) => x !== tg))} aria-label={`ลบแท็ก ${tg}`} style={{ display: 'grid', placeItems: 'center' }}>
                    <PngIcon name="x" size={13} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {knownTags.filter((t) => !tags.includes(t)).length > 0 && (
            <div className="tag-list" style={{ marginTop: 2 }}>
              {knownTags
                .filter((t) => !tags.includes(t))
                .slice(0, 6)
                .map((tg) => (
                  <button key={tg} type="button" className="tag-chip sug" onClick={() => addTag(tg)}>
                    + #{tg}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="field">
          <label className="label row" style={{ gap: 5 }} htmlFor="tx-ref"><PngIcon name="hash" size={15} /> อ้างอิง / เลขที่สลิป (ไม่บังคับ)</label>
          <input id="tx-ref" placeholder="เช่น 202611250001 หรือรหัสอ้างอิง" value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>

        <button id="tx-save" className="btn-gold" disabled={!valid || saving} onClick={save}>
          {saving ? 'กำลังบันทึก…' : 'บันทึกรายการ'}
        </button>
      </div>

      {pickWallet && (
        <WalletSelect
          title={pickWallet === 'to' ? 'เลือกวอลเล็ทปลายทาง' : 'เลือกวอลเล็ท'}
          value={pickWallet === 'to' ? toWalletId : walletId}
          excludeId={pickWallet === 'to' ? walletId : undefined}
          onClose={() => setPickWallet(null)}
          onPick={(w) => {
            if (pickWallet === 'to') {
              setToWalletId(w.id);
            } else {
              setWalletId(w.id);
              setCurrency(w.currency || 'THB');
              setChannel(inferChannelFromWallet(w));
              if (toWalletId === w.id) {
                const alt = activeWallets.find((x) => x.id !== w.id);
                setToWalletId(alt?.id || null);
              }
            }
            setPickWallet(null);
          }}
          onAdd={onAddWallet ? () => { setPickWallet(null); onAddWallet(); } : undefined}
        />
      )}

      {catModal && (
        <CategoryForm
          type={type}
          onClose={() => setCatModal(false)}
          onSaved={(newId) => {
            if (newId) setCategoryId(newId);
          }}
        />
      )}

      {merchantSheet && (
        <MerchantPickerSheet
          categoryId={categoryId}
          value={effectiveMerchantCode}
          onClose={() => setMerchantSheet(false)}
          onSelect={(m) => {
            if (!m) {
              setMerchantCode('__NONE__');
            } else {
              setMerchantCode(m.code);
              if (!note.trim()) setNote(m.name);
            }
            setMerchantSheet(false);
          }}
        />
      )}
    </Sheet>
  );
}

function MerchantPickerSheet({ categoryId, value, onClose, onSelect }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const all = merchantsForCategory(categoryId);
    const s = q.trim().toLowerCase();
    if (!s) return all;
    return all.filter((m) => m.name.toLowerCase().includes(s) || m.code.toLowerCase().includes(s));
  }, [categoryId, q]);

  return (
    <Sheet title="เลือกร้านค้า / แบรนด์ของจริง" onClose={onClose}>
      <div className="stack">
        <div style={{ position: 'relative' }}>
          <PngIcon name="search" size={18} style={{ position: 'absolute', left: 14, top: 15, pointerEvents: 'none' }} />
          <input
            placeholder="ค้นหา เช่น 7-Eleven, Grab, PEA, Shopee, Meta..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ paddingLeft: 42 }}
          />
        </div>
        <div className="list">
          <button type="button" className="item" onClick={() => onSelect(null)}>
            <span className="logo-fallback" style={{ width: 38, height: 38 }}>—</span>
            <div className="col grow" style={{ gap: 0 }}>
              <span>ไม่ระบุแบรนด์ร้านค้า</span>
              <span className="label-xs">ใช้รูปสลิป/รูปถ่ายจริง หรือโลโก้บัญชีธนาคารแทน</span>
            </div>
            {!value && <PngIcon name="check" size={20} />}
          </button>
          {list.map((m) => (
            <button key={m.code} type="button" className="item" onClick={() => onSelect(m)}>
              <MerchantLogo code={m.code} size={38} rounded={10} />
              <div className="col grow" style={{ gap: 0 }}>
                <span style={{ fontWeight: 500 }}>{m.name}</span>
                <span className="label-xs num">{m.code}</span>
              </div>
              {value === m.code && <PngIcon name="check" size={20} />}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/* ======================= Transaction detail + Edit History ======================= */
export function TxDetail({ tx, onClose, onEdit }) {
  const { categories, wallets, settings, fxMap, deleteTransaction, getSlipUrl, fetchTxHistory } = useStore();
  const { confirm, toast, openSlip } = useUi();
  const [slip, setSlip] = useState(null);
  const [hist, setHist] = useState([]);
  const [showHist, setShowHist] = useState(false);

  const isTransfer = tx.type === 'transfer';
  const cat = categories.find((c) => c.id === tx.categoryId);
  const wallet = wallets.find((w) => w.id === tx.walletId);
  const toWallet = tx.toWalletId ? wallets.find((w) => w.id === tx.toWalletId) : null;
  const ch = channelInfo(tx.channel || inferChannelFromWallet(wallet));
  const merchant = resolveTxMerchant(tx);

  useEffect(() => {
    let url;
    getSlipUrl(tx.slipId).then((u) => setSlip((url = u)));
    fetchTxHistory(tx.id).then(setHist).catch(() => {});
    return () => url && URL.revokeObjectURL(url);
  }, [tx.id, tx.slipId, getSlipUrl, fetchTxHistory]);

  const del = async () => {
    const ok = await confirm({
      title: 'ยืนยันการลบรายการ?',
      message: `${isTransfer ? 'รายการโอน' : cat?.name || ''} ${fmtCurrency(tx.amount, tx.currency)} — ย้ายไปถังขยะ (กู้คืนได้ในหน้าบัญชี)`,
      okText: 'ลบรายการ',
      danger: true,
    });
    if (!ok) return;
    await deleteTransaction(tx.id);
    haptic('success');
    toast('ย้ายรายการไปถังขยะแล้ว');
    onClose();
  };

  const caption = `${isTransfer ? 'โอนเงิน' : tx.note || merchant?.name || cat?.name || ''} · ${fmtCurrency(tx.amount, tx.currency)}${tx.reference ? ` · #${tx.reference}` : ''}`;
  const actionLabel = { create: 'สร้างรายการ', update: 'แก้ไขข้อมูล', delete: 'ย้ายไปถังขยะ', restore: 'กู้คืนรายการ' };

  return (
    <Sheet title="รายละเอียดรายการ" onClose={onClose}>
      <div className="stack">
        <div className="col" style={{ alignItems: 'center', gap: 8, padding: '6px 0 4px' }}>
          <TxRealAvatar tx={tx} size={58} interactivePhoto />
          <span className="label">
            {isTransfer
              ? 'โอนระหว่างวอลเล็ท'
              : `${tx.type === 'income' ? 'รายรับ' : 'รายจ่าย'} · ${merchant ? `${merchant.name} · ` : ''}${cat?.name || ''}`}
          </span>
          <span className={`num-xl ${tx.type}`}>{fmtCurrency(tx.amount, tx.currency)}</span>
          {tx.currency && tx.currency !== 'THB' && (
            <span className="label-xs num">≈ {fmtTHB(txTHB(tx, fxMap))}{tx.fxRate && tx.fxRate !== 1 ? ` (เรท ${tx.fxRate})` : ''}</span>
          )}
        </div>

        <div className="card">
          {isTransfer ? (
            <>
              <Row label="โอนจาก">{wallet?.name || '—'}</Row>
              <Row label="ไปยัง">{toWallet?.name || '—'}</Row>
              {tx.toAmount != null && toWallet && toWallet.currency !== tx.currency && (
                <Row label="ปลายทางได้รับ"><span className="num">{fmtCurrency(tx.toAmount, toWallet.currency)}</span></Row>
              )}
              {tx.fee > 0 && <Row label="ค่าธรรมเนียม"><span className="num expense">{fmtCurrency(tx.fee, tx.currency)}</span></Row>}
            </>
          ) : (
            <>
              {merchant && (
                <Row label="ร้านค้า / แบรนด์">
                  <span className="row" style={{ gap: 8 }}>
                    <MerchantLogo code={merchant.code} size={24} rounded={6} />
                    <span>{merchant.name}</span>
                  </span>
                </Row>
              )}
              <Row label="ช่องทาง"><span className="ch-tag">{ch.label}</span></Row>
              <Row label="บัญชี / วอลเล็ท">
                <span className="row" style={{ gap: 8 }}>
                  {wallet && <WalletLogo code={wallet.providerCode} mini={false} />}
                  <span className="col" style={{ alignItems: 'flex-end' }}>
                    <span>{wallet?.name || '—'}</span>
                    {wallet?.last4 && <span className="label-xs num">{maskLast4(wallet.last4)}</span>}
                  </span>
                </span>
              </Row>
            </>
          )}
          <Row label="วันที่-เวลา">{dateTimeLabel(tx.date, settings.yearFormat)}</Row>
          <Row label="อ้างอิง">{tx.reference ? <span className="num">{tx.reference}</span> : <span className="label-xs">—</span>}</Row>
          <Row label="โน้ต">{tx.note || <span className="label-xs">—</span>}</Row>
          {tx.tags?.length > 0 && (
            <Row label="แท็ก">
              <div className="tag-list" style={{ justifyContent: 'flex-end' }}>
                {tx.tags.map((tg) => <span key={tg} className="tag-chip">#{tg}</span>)}
              </div>
            </Row>
          )}
        </div>

        {slip && (
          <div className="field">
            <div className="between">
              <span className="label">รูปจริงของรายการ / สลิปแนบ (ส่วนตัว)</span>
              <button type="button" id="btn-expand-slip" className="slip-pill" onClick={() => openSlip({ src: slip, caption })}>
                <PngIcon name="maximize" size={14} /> ดูรูปเต็มจอ
              </button>
            </div>
            <img className="slip-prev" src={slip} alt="รูปจริงของรายการ" style={{ cursor: 'zoom-in' }} onClick={() => openSlip({ src: slip, caption })} />
          </div>
        )}

        {/* Phase 3: Edit History */}
        {hist.length > 0 && (
          <div className="card" style={{ padding: '10px 14px' }}>
            <button type="button" className="between" style={{ width: '100%', minHeight: 36 }} onClick={() => setShowHist((s) => !s)}>
              <span className="row" style={{ gap: 8 }}>
                <PngIcon name="history" size={16} />
                <span className="label">ประวัติการแก้ไข ({hist.length})</span>
              </span>
              <span className="label-xs gold">{showHist ? 'ซ่อน' : 'ดูประวัติ'}</span>
            </button>
            {showHist && (
              <div className="list" style={{ marginTop: 8 }}>
                {hist.map((h) => (
                  <div key={h.id} className="col" style={{ padding: '6px 0', borderTop: '1px solid var(--line-2)', gap: 2 }}>
                    <div className="between">
                      <span style={{ fontSize: 14, fontWeight: 500 }}>{actionLabel[h.action] || h.action}</span>
                      <span className="label-xs">{dateTimeLabel(h.changedAt, settings.yearFormat)}</span>
                    </div>
                    {h.summary && <span className="label-xs">{h.summary}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="row">
          <button id="btn-tx-delete" className="btn-danger grow" onClick={del}><PngIcon name="trash" size={18} /> ลบ</button>
          <button id="btn-tx-edit" className="btn-gold grow" onClick={onEdit}><PngIcon name="pencil-dark" size={18} /> แก้ไข</button>
        </div>
      </div>
    </Sheet>
  );
}

function Row({ label, children }) {
  return (
    <div className="between" style={{ minHeight: 48, padding: '6px 0', borderBottom: '1px solid var(--line-2)' }}>
      <span className="label">{label}</span>
      <span style={{ textAlign: 'right' }}>{children}</span>
    </div>
  );
}

/* ======================= Wallet form (supports THB & USDT) ======================= */
/* ======================= Wallet form (Multi-Coin THB / USDT / USDC / USD / BTC / ETH / SOL / BNB + Read-Only On-Chain Sync) ======================= */
export function WalletForm({ initial, onClose }) {
  const { saveWallet, deleteWallet, transactions, fxMap } = useStore();
  const { confirm, toast } = useUi();
  const [code, setCode] = useState(initial?.providerCode || null);
  const [name, setName] = useState(initial?.name || '');
  const [currency, setCurrency] = useState(initial?.currency || 'THB');
  const [last4, setLast4] = useState(initial?.last4 || '');
  const [initBal, setInitBal] = useState(initial ? String(initial.initialBalance ?? 0) : '');
  const [pubAddr, setPubAddr] = useState('');
  const [syncingChain, setSyncingChain] = useState(false);
  const [picker, setPicker] = useState(!initial);
  const p = code ? findProvider(code) : null;

  const handleOnChainCheck = async () => {
    if (!pubAddr.trim() || syncingChain) return;
    setSyncingChain(true);
    try {
      const res = await fetchPublicAddressBalance(pubAddr, currency);
      setCurrency(res.currency);
      setInitBal(String(res.balance));
      sfx.scanSuccess();
      toast(`ดึงยอดจริง ${res.balance} ${res.currency} (${res.chain}) สำเร็จ!`);
    } catch (err) {
      toast(err.message || 'ดึงยอด On-Chain ไม่สำเร็จ');
    } finally {
      setSyncingChain(false);
    }
  };

  const save = async () => {
    if (!code) return;
    await saveWallet({
      id: initial?.id,
      providerCode: code,
      group: p?.group || 'cash',
      name: name.trim() || p?.th || code,
      currency,
      last4: last4 || null,
      initialBalance: parseFloat(String(initBal).replace(/,/g, '')) || 0,
    });
    haptic('success');
    sfx.cashIn();
    toast('บันทึกวอลเล็ทแล้ว');
    onClose();
  };
  const del = async () => {
    const ok = await confirm({ title: 'ลบวอลเล็ทนี้?', message: 'วอลเล็ทจะถูกย้ายไปถังขยะ (กู้คืนได้) ส่วนประวัติธุรกรรมเดิมยังเก็บไว้ครบ', okText: 'ลบ', danger: true });
    if (!ok) return;
    await deleteWallet(initial.id);
    toast('ย้ายวอลเล็ทไปถังขยะแล้ว');
    onClose();
  };

  const liveRate = currency !== 'THB' ? Number(fxMap?.[currency] || 0) : 1;
  const previewThb = currency !== 'THB' && liveRate > 0 ? (parseFloat(String(initBal).replace(/,/g, '')) || 0) * liveRate : null;
  const walletWizardStep = !code
    ? 0
    : parseFloat(String(initBal).replace(/,/g, '')) > 0 || Boolean(pubAddr.trim())
      ? 2
      : 1;

  return (
    <Sheet title={initial ? 'แก้ไขวอลเล็ท' : 'เพิ่มวอลเล็ท'} onClose={onClose}>
      <div className="stack">
        {!initial && (
          <Steps
            steps={['เลือกแอป', 'ตั้งค่าเหรียญ', 'บันทึก']}
            activeStep={walletWizardStep}
            onStepClick={(idx) => idx === 0 && setPicker(true)}
          />
        )}

        <button type="button" className="pick-btn" onClick={() => setPicker(true)}>
          {code ? <WalletLogo code={code} /> : <span className="logo-fallback">?</span>}
          <span className="col grow">
            <span>{p?.th || 'เลือกธนาคาร / แอปเหรียญ'}</span>
            {p && <span className="label-xs num">{p.code}</span>}
          </span>
          <PngIcon name="chevron-right" size={18} />
        </button>

        <div className="field">
          <span className="label">สกุลเงิน / เหรียญประจำกระเป๋า</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 2 }}>
            {WALLET_CURRENCIES.map((wc) => (
              <button
                key={wc.code}
                type="button"
                className={`chip num ${currency === wc.code ? 'on' : ''}`}
                onClick={() => {
                  sfx.tap();
                  setCurrency(wc.code);
                }}
              >
                {wc.code}
              </button>
            ))}
          </div>
          {currency !== 'THB' && liveRate > 0 && (
            <span className="label-xs num" style={{ color: 'var(--accent)' }}>
              เรทตลาดปัจจุบัน: 1 {currency} ≈ {fmtTHB(liveRate)}
            </span>
          )}
        </div>

        {p?.group === 'crypto' && (
          <div className="card stack" style={{ gap: 8, padding: '12px 14px', background: 'var(--bg-2)' }}>
            <div className="between">
              <span className="row" style={{ gap: 6, fontWeight: 600, fontSize: 13 }}>
                <PngIcon name="coins" size={15} /> ดึงยอดจริงจาก Public Address (ไม่บังคับ)
              </span>
              <span className="label-xs en" style={{ color: 'var(--income)', fontWeight: 700, flexShrink: 0 }}>READ-ONLY SAFE</span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <input
                id="w-pub-address"
                placeholder="วางที่อยู่ Solana (Phantom) / 0x... (ETH, BNB) / bc1... (BTC)"
                value={pubAddr}
                onChange={(e) => setPubAddr(e.target.value)}
                style={{ fontSize: 12.5, minHeight: 38 }}
              />
              <button
                id="btn-sync-onchain"
                type="button"
                className="btn-ghost"
                disabled={!pubAddr.trim() || syncingChain}
                style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5, flexShrink: 0 }}
                onClick={handleOnChainCheck}
              >
                {syncingChain ? 'กำลังอ่าน...' : 'ดึงยอด'}
              </button>
            </div>
            <span className="label-xs" style={{ fontSize: 11 }}>
              ปลอดภัย 100%: ใช้เฉพาะที่อยู่รับเหรียญสาธารณะ (Public Address) ห้ามใส่ Seed Phrase หรือ Private Key
            </span>
          </div>
        )}

        <div className="field">
          <label className="label" htmlFor="w-name">ชื่อที่แสดง</label>
          <input id="w-name" placeholder={p?.th || 'เช่น พอร์ตหลัก / ออมทรัพย์'} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {p?.group !== 'cash' && (
          <div className="field">
            <label className="label" htmlFor="w-last4">เลขท้าย 4 ตัว (ไม่บังคับ)</label>
            <input
              id="w-last4"
              inputMode="numeric"
              placeholder="เช่น 1234"
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(-4))}
              className="num"
            />
            <span className="label-xs">เก็บเพียง 4 ตัวท้ายเพื่อความปลอดภัย แสดงเป็น {maskLast4(last4 || '1234')}</span>
          </div>
        )}
        <div className="field">
          <label className="label" htmlFor="w-init">ยอดเริ่มต้น ({currency})</label>
          <input id="w-init" inputMode="decimal" className="num" placeholder="0.00" value={initBal} onChange={(e) => setInitBal(e.target.value.replace(/[^\d.,-]/g, ''))} />
          {previewThb != null && previewThb > 0 && (
            <span className="label-xs num" style={{ color: 'var(--income)', fontWeight: 600 }}>
              มูลค่าเทียบเท่า ≈ {fmtTHB(previewThb)}
            </span>
          )}
          {initial && <span className="label-xs">ยอดปัจจุบัน {fmtCurrency(walletBalance({ ...initial, currency, initialBalance: parseFloat(initBal) || 0 }, transactions, null, fxMap), currency)}</span>}
        </div>
        <button className="btn-gold" disabled={!code} onClick={save}>บันทึก</button>
        {initial && <button className="btn-danger" onClick={del}><PngIcon name="trash" size={18} /> ลบวอลเล็ท</button>}
      </div>
      {picker && (
        <ProviderPicker
          value={code}
          onClose={() => setPicker(false)}
          onPick={(prov) => {
            setCode(prov.code);
            if (!name || name === p?.th) setName(prov.th);
            if (prov.defaultCurrency) setCurrency(prov.defaultCurrency);
            else if (prov.group === 'crypto') setCurrency('USDT');
            else setCurrency('THB');
            setPicker(false);
          }}
        />
      )}
    </Sheet>
  );
}

/* ======================= Category form ======================= */
export function CategoryForm({ initial, type, onClose, onSaved }) {
  const { saveCategory, deleteCategory } = useStore();
  const { confirm, toast } = useUi();
  const [name, setName] = useState(initial?.name || '');
  const [icon, setIcon] = useState(initial?.icon || 'ellipsis');
  const [color, setColor] = useState(initial?.color || '#4C8DFF');
  const t = initial?.type || type;

  const save = async () => {
    if (!name.trim()) return;
    const id = await saveCategory({ id: initial?.id, type: t, name: name.trim(), icon, color });
    toast('บันทึกหมวดหมู่แล้ว');
    onSaved?.(id);
    onClose();
  };
  const del = async () => {
    const ok = await confirm({ title: 'ลบหมวดหมู่นี้?', message: 'หมวดหมู่จะย้ายไปถังขยะ (กู้คืนได้) รายการเดิมที่ใช้หมวดนี้ยังแสดงตามปกติ', okText: 'ลบ', danger: true });
    if (!ok) return;
    await deleteCategory(initial.id);
    toast('ย้ายหมวดหมู่ไปถังขยะแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial ? 'แก้ไขหมวดหมู่' : `เพิ่มหมวด${t === 'income' ? 'รายรับ' : 'รายจ่าย'}`} onClose={onClose}>
      <div className="stack">
        <div className="row" style={{ justifyContent: 'center', padding: '4px 0' }}>
          <CategoryIcon cat={{ icon, color }} size={64} />
        </div>
        <div className="field">
          <label className="label" htmlFor="c-name">ชื่อหมวดหมู่</label>
          <input id="c-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ค่าเซิร์ฟเวอร์" />
        </div>
        <div className="field">
          <span className="label">สี</span>
          <ColorPicker value={color} onPick={setColor} />
        </div>
        <div className="field">
          <span className="label">ไอคอน</span>
          <IconPicker value={icon} onPick={setIcon} />
        </div>
        <button className="btn-gold" disabled={!name.trim()} onClick={save}>บันทึก</button>
        {initial && <button className="btn-danger" onClick={del}><PngIcon name="trash" size={18} /> ลบหมวดหมู่</button>}
      </div>
    </Sheet>
  );
}

/* ======================= Budget form ======================= */
export function BudgetForm({ initial, onClose }) {
  const { categories, activeBudgets, saveBudget, deleteBudget } = useStore();
  const { confirm, toast } = useUi();
  const [categoryId, setCategoryId] = useState(initial?.categoryId || null);
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const used = new Set(activeBudgets.filter((b) => b.id !== initial?.id).map((b) => b.categoryId));
  const amt = parseFloat(String(amount).replace(/,/g, ''));
  const options = categories.filter((c) => c.type === 'expense' && !c.deletedAt && !used.has(c.id));

  const save = async () => {
    if (!(amt > 0) || !categoryId) return;
    await saveBudget({ id: initial?.id, categoryId, amount: amt });
    haptic('success');
    toast('บันทึกงบประมาณแล้ว');
    onClose();
  };
  const del = async () => {
    const ok = await confirm({ title: 'ลบงบประมาณนี้?', okText: 'ลบ', danger: true });
    if (!ok) return;
    await deleteBudget(initial.id);
    toast('ย้ายงบประมาณไปถังขยะแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial ? 'แก้ไขงบประมาณ' : 'เพิ่มงบประมาณ'} onClose={onClose}>
      <div className="stack">
        <div className="card stack" style={{ padding: '12px 16px', gap: 8 }}>
          <div className="between">
            <span className="label">งบต่อเดือน (บาท)</span>
            <NumericStepper
              value={amt > 0 ? amt : 0}
              onChange={(v) => setAmount(String(v))}
              min={0}
              max={1000000}
              step={500}
              unit="฿"
              ariaLabel="ปรับงบประมาณทีละ 500 บาท"
            />
          </div>
          <div className="row" style={{ gap: 6 }}>
            <span className="num-lg gold">฿</span>
            <input id="b-amount" className="amount-input" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} />
          </div>
        </div>
        <div className="field">
          <span className="label">หมวดรายจ่าย</span>
          {initial ? (
            <div className="pick-btn"><CategoryIcon cat={categories.find((c) => c.id === categoryId)} /><span>{categories.find((c) => c.id === categoryId)?.name}</span></div>
          ) : options.length ? (
            <div className="ce-cat-grid">
              {options.map((c) => (
                <button key={c.id} type="button" className={categoryId === c.id ? 'on' : ''} onClick={() => setCategoryId(c.id)}>
                  <CategoryIcon cat={c} />
                  <span className="ce-clamp-2">{c.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty">ทุกหมวดมีงบประมาณแล้ว</div>
          )}
        </div>
        <button className="btn-gold" disabled={!(amt > 0) || !categoryId} onClick={save}>บันทึก</button>
        {initial && <button className="btn-danger" onClick={del}><PngIcon name="trash" size={18} /> ลบงบประมาณ</button>}
      </div>
    </Sheet>
  );
}
