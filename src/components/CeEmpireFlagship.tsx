import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CeIcon3D, type CeLiteralIconName } from '@/components/ui/icon-3d';
import { Button } from '@/components/ui/button';
import { CePaymentBadge, type PaymentMethodId } from '@/components/CePaymentMethodBadges';
import { CeLoadingCircle } from '@/components/CeLoadingCircles';
// @ts-ignore legacy JS modules
import { useStore } from '../lib/store';
// @ts-ignore
import { scopeBalance, periodTotals } from '../lib/calc';
// @ts-ignore
import { parseQuickCommandLine } from '../lib/quickCommand';
// @ts-ignore
import { inferChannelFromWallet } from '../lib/channels';
// @ts-ignore
import { fmtTHB } from '../lib/format';
// @ts-ignore
import { useUi } from './ui';

const METHODS: { id: PaymentMethodId; label: string; token: string }[] = [
  { id: 'truemoney', label: 'TrueMoney', token: 'ทรูมันนี่' },
  { id: 'promptpay', label: 'PromptPay', token: 'promptpay' },
  { id: 'visa', label: 'บัตร VISA', token: 'visa' },
  { id: 'mastercard', label: 'Mastercard', token: 'mastercard' },
  { id: 'kbank', label: 'กสิกรไทย', token: 'กสิกร' },
  { id: 'cash', label: 'เงินสด', token: 'cash' },
];

const METHOD_RX: Record<PaymentMethodId, RegExp> = {
  truemoney: /truemoney|tmn|ทรูมันนี่/i,
  promptpay: /promptpay|พร้อมเพย์|qr/i,
  visa: /visa|วีซ่า/i,
  mastercard: /master/i,
  kbank: /kbank|กสิกร/i,
  cash: /cash|เงินสด/i,
};

const SAMPLES: { text: string; icon: CeLiteralIconName }[] = [
  { text: 'กาแฟอเมริกาโน่ 120 ทรูมันนี่', icon: 'cat-coffee-cup' },
  { text: 'ข้าวเที่ยง 185 promptpay', icon: 'cat-food-meal' },
  { text: 'เติมน้ำมัน 1200 visa', icon: 'cat-fuel-pump' },
  { text: 'ค่าไฟเดือนนี้ 2450 กสิกร', icon: 'cat-bills-utility' },
  { text: 'รับงาน CE Vault 45000 กสิกร', icon: 'act-income-in' },
];

const detectMethod = (t: string): PaymentMethodId | null =>
  METHODS.find((m) => METHOD_RX[m.id].test(t))?.id ?? null;

const iconFor = (note: string, type: string): CeLiteralIconName =>
  type === 'income'
    ? 'act-income-in'
    : /กาแฟ|ชา|มัทฉะ|ลาเต้|coffee/i.test(note)
    ? 'cat-coffee-cup'
    : /ข้าว|อาหาร|ก๋วยเตี๋ยว|มื้อ|food/i.test(note)
    ? 'cat-food-meal'
    : /น้ำมัน|ปั๊ม|fuel/i.test(note)
    ? 'cat-fuel-pump'
    : /ทางด่วน|รถ|แท็กซี่|bts|mrt|แกร็บ/i.test(note)
    ? 'cat-transport-cyan'
    : /ค่าไฟ|ค่าน้ำ|ค่าเน็ต|บิล/i.test(note)
    ? 'cat-bills-utility'
    : /รายเดือน|netflix|icloud|chatgpt|youtube/i.test(note)
    ? 'cat-subscription-repeat'
    : /ช้อป|เสื้อ|รองเท้า/i.test(note)
    ? 'cat-shopping-magenta'
    : 'cat-misc-box';

export default function CeEmpireFlagship({
  openQuickAdd,
  openBatchSlips,
  onOpenAi,
}: {
  openQuickAdd: (t: string) => void;
  openBatchSlips: () => void;
  onOpenAi?: () => void;
}) {
  const { activeWallets, activeTx, transactions, categories, usdtRate, settings, saveTransaction } = useStore();
  const { toast } = useUi();
  const inputRef = useRef<HTMLInputElement>(null);

  const [line, setLine] = useState('');
  const [method, setMethod] = useState<PaymentMethodId | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [listening, setListening] = useState(false);

  const fxMap = useMemo(
    () => ({ USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) }),
    [usdtRate, settings?.fxRates]
  );

  const liquid: number = Math.max(0, Number(scopeBalance(activeWallets, transactions, null, fxMap) || 0));
  const monthExpense: number = Math.max(0, Number(periodTotals(activeTx, 'month', new Date(), fxMap)?.expense || 0));

  // True CFO Runway & Daily Safe-to-Spend Guardrail:
  // Spending money today strictly REDUCES Safe-to-Spend; earning income strictly INCREASES it.
  const { runwayMonths, safePerDay, ringDeg } = useMemo(() => {
    const todayStr = new Date().toDateString();
    const spentToday = (activeTx || []).reduce((acc: number, tx: any) => {
      if (!tx || tx.type !== 'expense' || !tx.date) return acc;
      if (new Date(tx.date).toDateString() !== todayStr) return acc;
      const amt = Number(tx.amountTHB ?? tx.amount ?? 0);
      return acc + (Number.isFinite(amt) ? amt : 0);
    }, 0);

    const configuredBudget = Number(settings?.monthlyBudget || 0);
    // Avoid dividing by near-zero burn on the 1st of the month
    const baselineMonthlyBurn =
      configuredBudget > 0
        ? Math.max(configuredBudget, monthExpense)
        : Math.max(monthExpense, Math.min(90000, Math.max(15000, liquid / 14.5)));

    const rMonths = baselineMonthlyBurn > 0 ? liquid / baselineMonthlyBurn : 12;
    const dailyAllowance = baselineMonthlyBurn / 30;
    const safeToday = Math.max(0, Math.round(dailyAllowance - spentToday));
    const deg = Math.round(Math.max(18, Math.min(360, (Math.min(rMonths, 18) / 18) * 360)));

    return { runwayMonths: rMonths, safePerDay: safeToday, ringDeg: deg };
  }, [activeTx, liquid, monthExpense, settings?.monthlyBudget]);

  const effective =
    line.trim() && method && !detectMethod(line)
      ? `${line} ${METHODS.find((m) => m.id === method)!.token}`
      : line;

  const parsed = useMemo(
    () => parseQuickCommandLine(effective, { wallets: activeWallets, categories }),
    [effective, activeWallets, categories]
  );
  const parsedMethod = detectMethod(effective) ?? method;

  const pick = (id: PaymentMethodId) => {
    setMethod((cur) => (cur === id ? null : id));
    inputRef.current?.focus();
  };

  const save = async () => {
    if (!parsed || busy) return;
    setBusy(true);
    try {
      const wal = activeWallets.find((w: any) => w.id === parsed.walletId) || activeWallets[0];
      const fx = parsed.currency === 'THB' ? 1 : Number(fxMap[parsed.currency as 'USDT'] || 34.5);
      await saveTransaction({
        type: parsed.type,
        amount: parsed.amount,
        currency: parsed.currency,
        fxRate: fx,
        amountTHB: Math.round(parsed.amount * fx * 100) / 100,
        categoryId: parsed.categoryId,
        walletId: wal?.id,
        channel: inferChannelFromWallet(wal),
        merchantCode: parsed.merchantCode || null,
        date: new Date().toISOString(),
        reference: '',
        note: parsed.note,
        tags: ['สั่งด่วน', ...(parsedMethod ? [parsedMethod] : [])],
      });
      setLine('');
      setMethod(null);
      toast(`บันทึก ${parsed.note} ${fmtTHB(parsed.amount)} แล้ว`);
    } catch (e: any) {
      toast(e?.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const scan = () => {
    setScanning(true);
    window.setTimeout(() => {
      setScanning(false);
      openBatchSlips();
    }, 900);
  };

  const voice = useCallback(() => {
    inputRef.current?.focus();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast('โฟกัสช่องคำสั่งด่วนแล้ว — พิมพ์หรือใช้ปุ่มไมค์คีย์บอร์ดมือถือได้เลย');
      return;
    }
    try {
      const r = new SR();
      r.lang = 'th-TH';
      r.onstart = () => setListening(true);
      r.onend = () => setListening(false);
      r.onerror = () => setListening(false);
      r.onresult = (e: any) => {
        const transcript = e?.results?.[0]?.[0]?.transcript;
        if (transcript) setLine(transcript);
      };
      r.start();
    } catch {
      setListening(false);
    }
  }, [toast]);

  // Listen to Radial FAB "สั่งเสียง" global event across screens
  useEffect(() => {
    const onVoiceTrigger = () => voice();
    window.addEventListener('ce:voice-command', onVoiceTrigger);
    return () => window.removeEventListener('ce:voice-command', onVoiceTrigger);
  }, [voice]);

  const quick: { icon: CeLiteralIconName; label: string; colorClass: string; run: () => void }[] = [
    { icon: 'act-income-in', label: '+ รายรับ', colorClass: 'text-[#44d895]', run: () => openQuickAdd('income') },
    { icon: 'act-expense-out', label: '- รายจ่าย', colorClass: 'text-[#f06e86]', run: () => openQuickAdd('expense') },
    { icon: 'act-scan-slip', label: 'สแกนสลิป', colorClass: 'text-foreground', run: scan },
    {
      icon: 'wallet-promptpay-qr',
      label: 'จ่าย QR',
      colorClass: 'text-[#3fe0ff]',
      run: () => {
        setMethod('promptpay');
        toast('เลือก QR PromptPay แล้ว — พิมพ์รายการและยอดเงินได้เลย');
        window.setTimeout(() => inputRef.current?.focus(), 40);
      },
    },
  ];

  return (
    <>
      <section data-layer="section/quick-actions" aria-label="ทางลัดด่วน" className="grid grid-cols-4 gap-2 px-4">
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={q.run}
            className="flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-[var(--radius-card)] border border-border bg-secondary/80 py-2.5 transition-transform active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-accent"
          >
            <CeIcon3D name={q.icon} slot="quick" />
            <span className={`text-[11px] font-bold leading-[1.35] ${q.colorClass}`}>{q.label}</span>
          </button>
        ))}
      </section>

      <section
        data-layer="card/safe-to-spend-runway"
        aria-label="Safe to spend and Runway"
        className="mx-4 mt-4 flex items-center gap-4 rounded-[var(--radius-card)] border border-primary/35 bg-card p-4 shadow-[0_12px_32px_rgba(0,0,0,0.38)]"
      >
        <div
          role="img"
          aria-label={`Runway ${runwayMonths.toFixed(1)} เดือน`}
          className="grid size-24 shrink-0 place-items-center rounded-full shadow-[0_0_24px_rgba(68,216,149,0.2)]"
          style={{
            background: `conic-gradient(from 215deg, #3fe0ff 0deg, #44d895 ${Math.round(
              ringDeg * 0.65
            )}deg, #d4af37 ${ringDeg}deg, rgba(255,255,255,0.08) ${ringDeg}deg)`,
          }}
        >
          <div className="grid size-[4.65rem] place-items-center rounded-full bg-background text-center">
            <div>
              <b className="block text-lg font-extrabold leading-tight text-[#44d895]">
                {runwayMonths >= 24 ? '24+' : runwayMonths.toFixed(1)}
              </b>
              <span className="text-[9.5px] font-semibold uppercase tracking-wide text-foreground/55">
                เดือน RUNWAY
              </span>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs leading-[1.45] text-foreground/70">ใช้ได้อย่างปลอดภัยวันนี้ (Safe-to-Spend)</p>
          <p className="truncate text-2xl font-extrabold leading-[1.35] text-[#d9ffec]">{fmtTHB(safePerDay)}</p>
          <p className="truncate text-xs font-medium leading-[1.45] text-[#3fe0ff]">
            สภาพคล่องพร้อมใช้: {fmtTHB(Math.round(liquid))}
          </p>
        </div>
      </section>

      <section
        data-layer="section/payment-methods"
        aria-label="ช่องทางชำระเงิน"
        className="mt-3.5 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {METHODS.map((m) => {
          const active = method === m.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              onClick={() => pick(m.id)}
              className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors ${
                active
                  ? 'border-primary bg-primary/18 text-foreground shadow-[0_0_16px_rgba(212,175,55,0.2)]'
                  : 'border-border bg-secondary/85 text-foreground/75'
              }`}
            >
              <CePaymentBadge method={m.id} />
              <span>{m.label}</span>
            </button>
          );
        })}
      </section>

      <section
        data-layer="section/ai-command-bar"
        aria-label="คำสั่ง AI บรรทัดเดียว"
        className="mx-4 mt-3.5 flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-border bg-card/90 p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CeIcon3D name="act-bolt-fast" slot="chip" />
            <strong className="text-xs font-bold leading-[1.4] text-foreground">
              พิมพ์บรรทัดเดียว ระบบจับหมวด &amp; บัตรทันที
            </strong>
          </div>
          {onOpenAi && (
            <button
              type="button"
              onClick={onOpenAi}
              className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/10 px-2.5 py-1 text-[11px] font-bold text-accent"
            >
              <CeIcon3D name="nav-ai-robot" slot="chip" />
              <span>AI CFO</span>
            </button>
          )}
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            ref={inputRef}
            value={line}
            onChange={(e) => setLine(e.target.value)}
            aria-label="พิมพ์รายการ เช่น กาแฟ 120 ทรูมันนี่"
            placeholder="เช่น กาแฟ 120 ทรูมันนี่, เติมน้ำมัน 1200 visa"
            className="h-12 min-w-0 flex-1 rounded-[var(--radius-btn)] border border-accent/30 bg-background/85 px-3.5 text-sm leading-[1.45] text-foreground placeholder:text-foreground/40 focus-visible:outline-2 focus-visible:outline-ring"
          />
          <Button
            type="button"
            variant="cyan"
            size="icon"
            onClick={voice}
            aria-label="สั่งด้วยเสียง"
            aria-pressed={listening}
          >
            <CeIcon3D name="act-voice-mic" slot="chip" />
          </Button>
        </form>

        {parsed ? (
          <div
            className="flex items-center gap-3 rounded-2xl border border-primary/35 bg-background/75 p-3"
            role="status"
          >
            <CeIcon3D name={iconFor(parsed.note, parsed.type)} slot="row" />
            <div className="min-w-0 flex-1">
              <p className="truncate pt-0.5 text-sm font-bold leading-[1.45] text-foreground">
                {parsed.note || 'รายการใหม่'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs leading-[1.4]">
                {parsedMethod && <CePaymentBadge method={parsedMethod} />}
                <b className={parsed.type === 'income' ? 'text-[#44d895]' : 'text-[#f06e86]'}>
                  {parsed.type === 'income' ? '+' : '-'}
                  {fmtTHB(parsed.amount)}
                </b>
              </div>
            </div>
            <Button size="sm" onClick={save} disabled={busy}>
              {busy ? 'กำลังบันทึก…' : 'บันทึก'}
            </Button>
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {SAMPLES.map((s) => (
              <button
                key={s.text}
                type="button"
                onClick={() => setLine(s.text)}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary/90 px-3 text-xs font-semibold leading-[1.45] text-foreground/85"
              >
                <CeIcon3D name={s.icon} slot="chip" />
                <span className="truncate">{s.text}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {scanning && (
        <div
          data-layer="overlay/system-layers"
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[80] grid place-items-center bg-background/80 backdrop-blur-sm"
        >
          <CeLoadingCircle tier="hard" size={68} label="AI กำลังอ่านสลิป…" />
        </div>
      )}
    </>
  );
}
