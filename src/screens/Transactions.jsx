import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import {
  inPeriod,
  stepAnchor,
  periodNavigatorLabel,
  signed,
  txTHB,
  collectAllTags,
  inMonth,
} from '../lib/calc';
import {
  fmtTHB,
  fmtCurrency,
  TH_DAYS,
  TH_DAYS_SHORT,
  TH_MONTHS,
  yearOf,
  dayKey,
  daysInMonth,
  timeLabel,
  fullDate,
  round2,
} from '../lib/format';
import { CHANNELS, channelInfo, inferChannelFromWallet } from '../lib/channels';
import { resolveTxMerchant, findMerchant } from '../lib/merchants';
import { CategoryIcon, WalletLogo, MerchantLogo, TxRealAvatar, EmptyVisual, Sheet, PngIcon, useUi } from '../components/ui';

export function TxRow({ tx, onClick, showDate }) {
  const { categories, wallets, settings } = useStore();
  const { openSlip } = useUi();
  const isTransfer = tx.type === 'transfer';
  const cat = categories.find((c) => c.id === tx.categoryId);
  const wallet = wallets.find((w) => w.id === tx.walletId);
  const toWallet = tx.toWalletId ? wallets.find((w) => w.id === tx.toWalletId) : null;
  const ch = channelInfo(tx.channel || inferChannelFromWallet(wallet));
  const merchant = resolveTxMerchant(tx);

  let titleText;
  if (isTransfer) {
    titleText = `${wallet?.name || 'ต้นทาง'} → ${toWallet?.name || 'ปลายทาง'}`;
  } else if (merchant && tx.note) {
    const noteLower = tx.note.toLowerCase();
    const mNameLower = merchant.name.toLowerCase();
    titleText = noteLower.includes(mNameLower) ? tx.note : `${merchant.name} · ${tx.note}`;
  } else if (tx.note) {
    titleText = tx.note;
  } else if (merchant) {
    titleText = merchant.name;
  } else {
    titleText = cat?.name || 'ไม่ระบุหมวด';
  }

  const showCatInSub = !isTransfer && (Boolean(tx.note) || Boolean(merchant)) && cat?.name;
  const detailText = [
    showCatInSub ? cat.name : null,
    !isTransfer ? wallet?.name || ch.label : 'โอนระหว่างวอลเล็ท',
    tx.reference ? `#${tx.reference}` : null,
    tx.tags?.length ? tx.tags.map((t) => `#${t}`).join(' ') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="item" style={{ gap: 10 }}>
      <TxRealAvatar tx={tx} size={44} interactivePhoto />
      <button type="button" className="row grow" style={{ textAlign: 'left', minWidth: 0, gap: 10 }} onClick={onClick}>
        <div className="col grow" style={{ gap: 1 }}>
          <span className="truncate" style={{ fontWeight: 500 }}>{titleText}</span>
          <span className="label-xs truncate">
            {showDate ? `${fullDate(tx.date, settings.yearFormat)} · ` : `${timeLabel(tx.date)} · `}
            {detailText}
          </span>
        </div>
      </button>
      {tx.slipId && (
        <button
          type="button"
          className="slip-pill"
          aria-label="ดูรูปจริงเต็มจอ"
          title="แตะดูรูปจริง / สลิปเต็มจอ"
          onClick={(e) => {
            e.stopPropagation();
            openSlip({
              slipId: tx.slipId,
              caption: `${titleText} · ${fmtCurrency(tx.amount, tx.currency)}${tx.reference ? ` · #${tx.reference}` : ''}`,
            });
          }}
        >
          <PngIcon name="image" size={15} />
          <span>รูปจริง</span>
        </button>
      )}
      <button type="button" onClick={onClick} className={`num-md ${tx.type}`} style={{ flexShrink: 0, textAlign: 'right' }}>
        {settings.hideBalance ? '••••' : fmtCurrency(tx.amount, tx.currency)}
      </button>
    </div>
  );
}

const PERIODS = [
  { id: 'day', label: 'วันนี้' },
  { id: 'week', label: 'สัปดาห์' },
  { id: 'month', label: 'เดือน' },
];

export default function Transactions({ openTx, openQuickAdd, openBatchSlips }) {
  const { activeWallets, activeTx, settings, categories, usdtRate } = useStore();
  const [period, setPeriod] = useState('month');
  const [anchor, setAnchor] = useState(() => new Date());
  const [scope, setScope] = useState('all');
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [chFilter, setChFilter] = useState('all');
  const [merchantFilter, setMerchantFilter] = useState('all');
  const [slipOnly, setSlipOnly] = useState(false);
  const [tagFilter, setTagFilter] = useState('all');
  const [dayFilter, setDayFilter] = useState('');

  const [pickCat, setPickCat] = useState(false);
  const [pickCh, setPickCh] = useState(false);
  const [pickMerch, setPickMerch] = useState(false);
  const [pickTag, setPickTag] = useState(false);
  const [showCal, setShowCal] = useState(false);

  const hide = settings.hideBalance;
  const yf = settings.yearFormat;

  const fxMap = useMemo(() => ({ USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) }), [usdtRate, settings]);
  const allTags = useMemo(() => collectAllTags(activeTx), [activeTx]);
  const scopeWallets = scope === 'all' ? activeWallets : activeWallets.filter((w) => w.id === scope);
  const scopeIds = new Set(scopeWallets.map((w) => w.id));
  const scoped = activeTx.filter((t) => scopeIds.has(t.walletId) || (t.toWalletId && scopeIds.has(t.toWalletId)));

  const usedMerchants = useMemo(() => {
    const map = new Map();
    for (const t of scoped) {
      const m = resolveTxMerchant(t);
      if (!m) continue;
      const cur = map.get(m.code) || { code: m.code, name: m.name, count: 0, total: 0 };
      cur.count += 1;
      cur.total = round2(cur.total + txTHB(t, fxMap));
      map.set(m.code, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [scoped, fxMap]);

  const filteredTx = useMemo(() => {
    const s = q.trim().toLowerCase();
    return scoped.filter((t) => {
      if (dayFilter) {
        if (dayKey(t.date) !== dayFilter) return false;
      } else if (period !== 'all' && !inPeriod(t, period, anchor)) {
        return false;
      }
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (catFilter !== 'all' && t.categoryId !== catFilter) return false;
      if (slipOnly && !t.slipId) return false;
      if (merchantFilter !== 'all') {
        const m = resolveTxMerchant(t);
        if (m?.code !== merchantFilter) return false;
      }
      if (tagFilter !== 'all' && !(t.tags || []).includes(tagFilter)) return false;
      const w = activeWallets.find((x) => x.id === t.walletId);
      const ch = t.channel || inferChannelFromWallet(w);
      if (chFilter !== 'all' && ch !== chFilter) return false;
      if (s) {
        const cat = categories.find((c) => c.id === t.categoryId);
        const toW = t.toWalletId ? activeWallets.find((x) => x.id === t.toWalletId) : null;
        const chLabel = channelInfo(ch).label;
        const merch = resolveTxMerchant(t);
        const hit = [
          t.reference,
          t.note,
          merch?.name,
          merch?.code,
          cat?.name,
          w?.name,
          toW?.name,
          chLabel,
          ...(t.tags || []),
          String(t.amount),
          fmtCurrency(t.amount, t.currency),
        ].some((x) => x?.toLowerCase().includes(s));
        if (!hit) return false;
      }
      return true;
    });
  }, [scoped, dayFilter, period, anchor, typeFilter, catFilter, slipOnly, merchantFilter, tagFilter, chFilter, q, activeWallets, categories]);

  const breakdown = useMemo(() => {
    const targetType = typeFilter === 'income' ? 'income' : 'expense';
    const map = new Map();
    for (const t of filteredTx) {
      if (t.type !== targetType) continue;
      const valThb = txTHB(t, fxMap);
      if (valThb <= 0) continue;
      map.set(t.categoryId, (map.get(t.categoryId) || 0) + valThb);
    }
    const sorted = [...map.entries()]
      .map(([id, val]) => ({
        id,
        cat: categories.find((c) => c.id === id),
        val: round2(val),
      }))
      .sort((a, b) => b.val - a.val);

    const total = round2(sorted.reduce((s, r) => s + r.val, 0));
    const catCount = sorted.length;

    let slices = sorted;
    if (sorted.length > 5) {
      const top5 = sorted.slice(0, 5);
      const restSum = round2(sorted.slice(5).reduce((s, r) => s + r.val, 0));
      slices = [
        ...top5,
        {
          id: '__others__',
          cat: { name: 'อื่นๆ', icon: 'ellipsis', color: '#7A8497' },
          val: restSum,
        },
      ];
    }
    return { targetType, slices, total, catCount };
  }, [filteredTx, typeFilter, categories, fxMap]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const t of filteredTx) {
      const k = dayKey(t.date);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(t);
    }
    return [...map.entries()].map(([k, list]) => ({
      k,
      date: new Date(list[0].date),
      list,
      net: round2(list.reduce((s, t) => s + signed(t, fxMap), 0)),
    }));
  }, [filteredTx, fxMap]);

  const [showFilters, setShowFilters] = useState(false);

  const activeFilterCount =
    (scope !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (catFilter !== 'all' ? 1 : 0) +
    (chFilter !== 'all' ? 1 : 0) +
    (merchantFilter !== 'all' ? 1 : 0) +
    (slipOnly ? 1 : 0) +
    (tagFilter !== 'all' ? 1 : 0) +
    (dayFilter ? 1 : 0);

  const clearFilters = () => {
    setQ('');
    setScope('all');
    setTypeFilter('all');
    setCatFilter('all');
    setChFilter('all');
    setMerchantFilter('all');
    setSlipOnly(false);
    setTagFilter('all');
    setDayFilter('');
  };

  const filteredTotals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const t of filteredTx) {
      const v = txTHB(t, fxMap);
      if (t.type === 'income') inc += v;
      else if (t.type === 'expense') exp += v;
    }
    return { income: round2(inc), expense: round2(exp), net: round2(inc - exp) };
  }, [filteredTx, fxMap]);

  const [showChart, setShowChart] = useState(false);
  const selectedCatObj = categories.find((c) => c.id === catFilter);
  const selectedMerchObj = merchantFilter !== 'all' ? findMerchant(merchantFilter) : null;
  const periodLabel = dayFilter
    ? dayFilter
    : period === 'all'
      ? 'ทุกช่วงเวลา'
      : periodNavigatorLabel(period, anchor, yf);

  let acc = 0;
  const R = 46;
  const C = 2 * Math.PI * R;

  return (
    <main className="screen stack" style={{ gap: 14 }}>
      {/* Clean Header */}
      <header className="between">
        <div className="col" style={{ gap: 1 }}>
          <h1 className="h1">รายการธุรกรรม</h1>
          <span className="label-xs">
            {filteredTx.length} รายการ · {periodLabel}
          </span>
        </div>
        <div className="row" style={{ gap: 7 }}>
          {openBatchSlips && (
            <button
              id="btn-tx-batch-slips"
              className="btn-ghost"
              style={{ minHeight: 38, padding: '0 11px', fontSize: 13 }}
              onClick={openBatchSlips}
              title="สแกนนำเข้าสลิปหลายใบพร้อมกัน"
            >
              <PngIcon name="images" size={16} />
              <span>หลายสลิป</span>
            </button>
          )}
          <button id="btn-calendar" className="icon-btn" onClick={() => setShowCal(true)} aria-label="ปฏิทิน">
            <PngIcon name="calendar" size={18} />
          </button>
          <button className="icon-btn" onClick={() => openQuickAdd('expense')} aria-label="เพิ่มรายการ">
            <PngIcon name="plus" size={18} />
          </button>
        </div>
      </header>

      {/* Row 1: Compact Inline Period + Stepper */}
      <div className="period-bar">
        <div className="period-seg" role="tablist" aria-label="เลือกช่วงเวลา" style={{ flex: 1 }}>
          {PERIODS.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={period === p.id && !dayFilter}
              className={period === p.id && !dayFilter ? 'on' : ''}
              onClick={() => {
                setPeriod(p.id);
                setDayFilter('');
              }}
            >
              {p.label}
            </button>
          ))}
          <button
            role="tab"
            aria-selected={period === 'all' && !dayFilter}
            className={period === 'all' && !dayFilter ? 'on' : ''}
            onClick={() => {
              setPeriod('all');
              setDayFilter('');
            }}
          >
            ทั้งหมด
          </button>
        </div>

        {period !== 'all' && !dayFilter && (
          <div className="period-stepper">
            <button className="icon-btn plain" style={{ width: 28, height: 28 }} onClick={() => setAnchor((a) => stepAnchor(period, a, -1))} aria-label="ก่อนหน้า">
              <PngIcon name="chevron-left" size={16} />
            </button>
            <span className="title" style={{ fontSize: 12.5 }}>{periodNavigatorLabel(period, anchor, yf)}</span>
            <button className="icon-btn plain" style={{ width: 28, height: 28 }} onClick={() => setAnchor((a) => stepAnchor(period, a, 1))} aria-label="ถัดไป">
              <PngIcon name="chevron-right" size={16} />
            </button>
          </div>
        )}
      </div>

      {/* Row 2: Single-Line Search + Smart Filter Drawer Button */}
      <div className="row" style={{ gap: 8 }}>
        <div className="grow" style={{ position: 'relative' }}>
          <PngIcon name="search" size={17} style={{ position: 'absolute', left: 13, top: 13, opacity: 0.72, pointerEvents: 'none' }} />
          <input
            id="tx-search-inline"
            placeholder="ค้นหาร้านค้า โน้ต อ้างอิง หรือยอดเงิน"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ minHeight: 42, paddingLeft: 38, paddingRight: q ? 36 : 12, borderRadius: 13, fontSize: 14.5 }}
          />
          {q && (
            <button type="button" className="icon-btn plain" style={{ position: 'absolute', right: 2, top: 1, width: 38, height: 38 }} onClick={() => setQ('')} aria-label="ล้างคำค้นหา">
              <PngIcon name="x" size={16} />
            </button>
          )}
        </div>

        <button
          id="btn-toggle-filters"
          type="button"
          className={`btn-ghost ${showFilters || activeFilterCount > 0 ? 'on' : ''}`}
          style={{
            minHeight: 42,
            padding: '0 12px',
            borderRadius: 13,
            flexShrink: 0,
            background: showFilters || activeFilterCount > 0 ? 'var(--accent-soft)' : 'var(--surface)',
            borderColor: showFilters || activeFilterCount > 0 ? 'var(--accent)' : 'var(--line)',
            color: showFilters || activeFilterCount > 0 ? 'var(--accent)' : 'var(--text)',
          }}
          onClick={() => setShowFilters((v) => !v)}
        >
          <PngIcon name="sliders" size={16} />
          <span>ตัวกรอง{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </div>

      {/* Collapsible Filter Drawer (Hidden until needed — Zero Clutter!) */}
      {(showFilters || activeFilterCount > 0) && (
        <section className="card stack" style={{ gap: 10, padding: '12px 14px' }}>
          <div className="wallet-pills" role="region" aria-label="กรองตามบัญชีหรือธนาคาร">
            <button className={`w-pill ${scope === 'all' ? 'on' : ''}`} onClick={() => setScope('all')}>
              ทุกบัญชี
            </button>
            {activeWallets.map((w) => (
              <button
                key={w.id}
                className={`w-pill ${scope === w.id ? 'on' : ''}`}
                onClick={() => setScope(scope === w.id ? 'all' : w.id)}
              >
                <WalletLogo code={w.providerCode} size={18} />
                <span>{w.name}</span>
              </button>
            ))}
          </div>

          <div className="filter-bar" role="region" aria-label="ตัวกรองเพิ่มเติม">
            <button className={`f-chip ${typeFilter === 'expense' ? 'on' : ''}`} onClick={() => setTypeFilter(typeFilter === 'expense' ? 'all' : 'expense')}>รายจ่าย</button>
            <button className={`f-chip ${typeFilter === 'income' ? 'on' : ''}`} onClick={() => setTypeFilter(typeFilter === 'income' ? 'all' : 'income')}>รายรับ</button>
            <button className={`f-chip ${typeFilter === 'transfer' ? 'on' : ''}`} onClick={() => setTypeFilter(typeFilter === 'transfer' ? 'all' : 'transfer')}>โอน</button>

            <button id="filter-cat" className={`f-chip ${catFilter !== 'all' ? 'on' : ''}`} onClick={() => setPickCat(true)}>
              <PngIcon name="filter" size={14} />
              <span>{selectedCatObj ? selectedCatObj.name : 'หมวดหมู่'}</span>
            </button>

            {(usedMerchants.length > 0 || merchantFilter !== 'all') && (
              <button id="filter-merch" className={`f-chip ${merchantFilter !== 'all' ? 'on' : ''}`} onClick={() => setPickMerch(true)}>
                {selectedMerchObj ? <MerchantLogo code={selectedMerchObj.code} size={18} rounded={5} /> : <PngIcon name="store" size={14} />}
                <span>{selectedMerchObj ? selectedMerchObj.name : 'ร้านค้า'}</span>
              </button>
            )}

            <button id="filter-slip" className={`f-chip ${slipOnly ? 'on' : ''}`} onClick={() => setSlipOnly((v) => !v)}>
              <PngIcon name="image" size={14} />
              <span>มีรูปจริง</span>
            </button>

            <button id="filter-ch" className={`f-chip ${chFilter !== 'all' ? 'on' : ''}`} onClick={() => setPickCh(true)}>
              <span>{chFilter !== 'all' ? channelInfo(chFilter).label : 'ช่องทาง'}</span>
            </button>

            {allTags.length > 0 && (
              <button id="filter-tag" className={`f-chip ${tagFilter !== 'all' ? 'on' : ''}`} onClick={() => setPickTag(true)}>
                <PngIcon name="tag" size={14} />
                <span>{tagFilter !== 'all' ? `#${tagFilter}` : 'แท็ก'}</span>
              </button>
            )}

            <label className={`f-chip ${dayFilter ? 'on' : ''}`} style={{ position: 'relative', cursor: 'pointer' }}>
              <PngIcon name="calendar" size={14} />
              <span>{dayFilter || 'เลือกวัน'}</span>
              <input
                id="filter-day"
                type="date"
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', minHeight: 0, padding: 0, cursor: 'pointer' }}
              />
            </label>

            {activeFilterCount > 0 && (
              <button className="f-chip" style={{ color: 'var(--expense)', borderColor: 'rgba(225,29,72,0.28)' }} onClick={clearFilters}>
                <PngIcon name="x" size={13} /> ล้าง
              </button>
            )}
          </div>
        </section>
      )}

      {/* Slim Summary Strip + Optional Category Donut Toggle */}
      {filteredTx.length > 0 && (
        <section className="card stack" style={{ gap: 12, padding: '12px 15px' }}>
          <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
              <span className="label-xs">
                รับ <b className="num income">+{hide ? '••••' : fmtTHB(filteredTotals.income)}</b>
              </span>
              <span className="label-xs">
                จ่าย <b className="num expense">-{hide ? '••••' : fmtTHB(filteredTotals.expense)}</b>
              </span>
              <span className="label-xs">
                สุทธิ <b className={`num ${filteredTotals.net >= 0 ? 'income' : 'expense'}`}>{hide ? '••••' : fmtTHB(filteredTotals.net)}</b>
              </span>
            </div>
            {breakdown.slices.length > 0 && (
              <button type="button" className="link" style={{ minHeight: 28, fontSize: 13 }} onClick={() => setShowChart((s) => !s)}>
                {showChart ? 'ซ่อนกราฟ' : 'ดูสัดส่วน'}
              </button>
            )}
          </div>

          {showChart && breakdown.slices.length > 0 && (
            <div className="stack" style={{ gap: 12, paddingTop: 8, borderTop: '1px solid var(--line-2)' }}>
              <div className="row" style={{ gap: 16 }}>
                <div style={{ position: 'relative', width: 120, height: 120, flexShrink: 0 }}>
                  <svg viewBox="0 0 124 124" width="120" height="120" style={{ transform: 'rotate(-90deg)' }} role="img" aria-label="สัดส่วนตามหมวดหมู่">
                    <circle cx="62" cy="62" r={R} fill="none" stroke="var(--bg-2)" strokeWidth="14" />
                    {breakdown.slices.map((s, i) => {
                      const len = breakdown.total > 0 ? (s.val / breakdown.total) * C : 0;
                      const el = (
                        <circle
                          key={i}
                          cx="62"
                          cy="62"
                          r={R}
                          fill="none"
                          stroke={s.cat?.color || '#64748B'}
                          strokeWidth="14"
                          strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`}
                          strokeDashoffset={-acc}
                        />
                      );
                      acc += len;
                      return el;
                    })}
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
                    <span className="label-xs">{breakdown.catCount} หมวด</span>
                  </div>
                </div>

                <div className="list grow">
                  {breakdown.slices.map((s) => {
                    const pct = breakdown.total > 0 ? Math.round((s.val / breakdown.total) * 100) : 0;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className="between"
                        style={{ minHeight: 30, padding: '2px 0' }}
                        onClick={() => s.id !== '__others__' && setCatFilter(catFilter === s.id ? 'all' : s.id)}
                      >
                        <span className="row truncate" style={{ gap: 6, fontSize: 13 }}>
                          <span style={{ width: 8, height: 8, borderRadius: 3, background: s.cat?.color || '#64748B', flexShrink: 0 }} />
                          <span className="truncate">{s.cat?.name || 'อื่นๆ'}</span>
                        </span>
                        <span className="num label-xs" style={{ fontWeight: 600 }}>{pct}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Grouped daily transaction list */}
      {groups.length === 0 ? (
        <EmptyVisual
          kind="ledger"
          title={activeFilterCount > 0 ? 'ไม่พบรายการที่ตรงกับตัวกรอง' : `ไม่มีรายการในช่วง ${periodLabel}`}
          subtitle="ธุรกรรมทุกรายการของคุณจะแสดงแยกตามวันพร้อมสัดส่วนอัตโนมัติ"
        >
          {activeFilterCount > 0 && (
            <button className="btn-ghost" style={{ marginTop: 6 }} onClick={clearFilters}>
              ล้างตัวกรองทั้งหมด
            </button>
          )}
        </EmptyVisual>
      ) : (
        groups.map((g) => (
          <section key={g.k} id={`day-${g.k}`} className="card" style={{ padding: '12px 14px', scrollMarginTop: 12 }}>
            <div className="day-head">
              <span className="day-num">{String(g.date.getDate()).padStart(2, '0')}</span>
              <div className="col grow" style={{ gap: 0 }}>
                <span style={{ fontWeight: 500 }}>{TH_DAYS[g.date.getDay()]}</span>
                <span className="label-xs">{TH_MONTHS[g.date.getMonth()]} {yearOf(g.date.getFullYear(), yf)}</span>
              </div>
              <span className={`num-md ${g.net >= 0 ? 'income' : 'expense'}`}>{hide ? '••••' : fmtTHB(g.net)}</span>
            </div>
            <div className="list">
              {g.list.map((t) => <TxRow key={t.id} tx={t} onClick={() => openTx(t)} />)}
            </div>
          </section>
        ))
      )}

      {pickCat && (
        <Sheet title="กรองตามหมวดหมู่" onClose={() => setPickCat(false)}>
          <div className="list">
            <button className="item" onClick={() => { setCatFilter('all'); setPickCat(false); }}>
              <span className="grow">ทุกหมวดหมู่</span>
              {catFilter === 'all' && <PngIcon name="check" size={20} />}
            </button>
            {categories.filter((c) => !c.deletedAt && (typeFilter === 'all' || typeFilter === 'transfer' || c.type === typeFilter)).map((c) => (
              <button key={c.id} className="item" onClick={() => { setCatFilter(c.id); setPickCat(false); }}>
                <CategoryIcon cat={c} />
                <div className="col grow" style={{ gap: 0 }}>
                  <span>{c.name}</span>
                  <span className="label-xs">{c.type === 'income' ? 'รายรับ' : 'รายจ่าย'}</span>
                </div>
                {catFilter === c.id && <PngIcon name="check" size={20} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {pickCh && (
        <Sheet title="กรองตามช่องทาง" onClose={() => setPickCh(false)}>
          <div className="list">
            <button className="item" onClick={() => { setChFilter('all'); setPickCh(false); }}>
              <span className="grow">ทุกช่องทาง</span>
              {chFilter === 'all' && <PngIcon name="check" size={20} />}
            </button>
            {CHANNELS.map((ch) => (
              <button key={ch.code} className="item" onClick={() => { setChFilter(ch.code); setPickCh(false); }}>
                <span className="grow">{ch.label}</span>
                {chFilter === ch.code && <PngIcon name="check" size={20} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {pickMerch && (
        <Sheet title="กรองตามร้านค้า / แบรนด์จริง" onClose={() => setPickMerch(false)}>
          <div className="list">
            <button className="item" onClick={() => { setMerchantFilter('all'); setPickMerch(false); }}>
              <span className="grow">ทุกร้านค้า / แบรนด์</span>
              {merchantFilter === 'all' && <PngIcon name="check" size={20} />}
            </button>
            {usedMerchants.map((m) => (
              <button key={m.code} className="item" onClick={() => { setMerchantFilter(m.code); setPickMerch(false); }}>
                <MerchantLogo code={m.code} size={38} rounded={10} />
                <div className="col grow" style={{ gap: 0 }}>
                  <span style={{ fontWeight: 500 }}>{m.name}</span>
                  <span className="label-xs">{m.count} รายการ · {hide ? '••••' : fmtTHB(m.total)}</span>
                </div>
                {merchantFilter === m.code && <PngIcon name="check" size={20} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {pickTag && (
        <Sheet title="กรองตามแท็ก" onClose={() => setPickTag(false)}>
          <div className="list">
            <button className="item" onClick={() => { setTagFilter('all'); setPickTag(false); }}>
              <span className="grow">ทุกแท็ก</span>
              {tagFilter === 'all' && <PngIcon name="check" size={20} />}
            </button>
            {allTags.map((tg) => (
              <button key={tg} className="item" onClick={() => { setTagFilter(tg); setPickTag(false); }}>
                <span className="grow">#{tg}</span>
                {tagFilter === tg && <PngIcon name="check" size={20} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {showCal && (
        <CalendarSheet
          y={anchor.getFullYear()}
          m={anchor.getMonth()}
          tx={scoped.filter((t) => inMonth(t, anchor.getFullYear(), anchor.getMonth()))}
          onClose={() => setShowCal(false)}
          onDay={(k) => { setShowCal(false); setDayFilter(k); }}
          hide={hide}
          yf={yf}
          usdtRate={usdtRate}
        />
      )}
    </main>
  );
}

function compact(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return (a / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return Math.round(a / 1e3) + 'k';
  if (a >= 1e3) return (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(a));
}

function CalendarSheet({ y, m, tx, onClose, onDay, hide, yf, usdtRate }) {
  const n = daysInMonth(y, m);
  const lead = new Date(y, m, 1).getDay();
  const net = {};
  for (const t of tx) {
    const k = dayKey(t.date);
    net[k] = (net[k] || 0) + signed(t, usdtRate);
  }
  const todayK = dayKey(new Date());
  return (
    <Sheet title={`${TH_MONTHS[m]} ${yearOf(y, yf)}`} onClose={onClose}>
      <div className="cal">
        {TH_DAYS_SHORT.map((d) => <div key={d} className="dh">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} />)}
        {Array.from({ length: n }, (_, i) => {
          const k = dayKey(new Date(y, m, i + 1));
          const v = net[k];
          return (
            <button key={k} className={`dc ${k === todayK ? 'today' : ''}`} onClick={() => v !== undefined && onDay(k)} disabled={v === undefined}>
              <span className="en" style={{ fontWeight: 600 }}>{i + 1}</span>
              {v !== undefined && !hide && <small className={v >= 0 ? 'income' : 'expense'}>{compact(v)}</small>}
            </button>
          );
        })}
      </div>
      <p className="label-xs" style={{ textAlign: 'center', marginTop: 12 }}>แตะวันที่เพื่อกรองเฉพาะรายการของวันนั้น</p>
    </Sheet>
  );
}
