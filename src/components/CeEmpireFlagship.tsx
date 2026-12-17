import { useMemo, useState } from 'react';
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
  { id: 'visa', label: 'VISA', token: 'visa' },
  { id: 'mastercard', label: 'Mastercard', token: 'mastercard' },
  { id: 'kbank', label: 'KBank', token: 'กสิกร' },
  { id: 'cash', label: 'Cash', token: 'cash' },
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
  { text: 'เติมน้ำมัน 1200 visa', icon: 'cat-fuel-pump' },
  { text: 'ค่าไฟเดือนนี้ 2450 กสิกร', icon: 'cat-bills-utility' },
  { text: 'รับงาน CE Vault 45000 กสิกร', icon: 'act-income-in' },
];
const detectMethod = (t: string): PaymentMethodId | null =>
  (METHODS.find((m) => METHOD_RX[m.id].test(t))?.id ?? null);
const iconFor = (note: string, type: string): CeLiteralIconName =>
  type === 'income' ? 'act-income-in'
  : /กาแฟ|coffee/i.test(note) ? 'cat-coffee-cup'
  : /ข้าว|อาหาร|food/i.test(note) ? 'cat-food-meal'
  : /น้ำมัน/.test(note) ? 'cat-fuel-pump'
  : /ค่าไฟ|ค่าน้ำ|ค่าเน็ต|บิล/.test(note) ? 'cat-bills-utility'
  : 'cat-misc-box';

export default function CeEmpireFlagship({
  openQuickAdd, openBatchSlips,
}: { openQuickAdd: (t: string) => void; openBatchSlips: () => void }) {
  const { activeWallets, activeTx, transactions, categories, usdtRate, settings, saveTransaction } = useStore();
  const { toast } = useUi();
  const [line, setLine] = useState('');
  const [method, setMethod] = useState<PaymentMethodId | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [listening, setListening] = useState(false);

  const fxMap = useMemo(() => ({ USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) }), [usdtRate, settings?.fxRates]);
  const liquid: number = scopeBalance(activeWallets, transactions, null, fxMap);
  const burn: number = periodTotals(activeTx, 'month', new Date(), fxMap).expense;
  const runwayMonths = burn > 0 ? Math.max(0, liquid) / burn : 12;
  const safePerDay = Math.max(0, liquid) / Math.max(30, Math.min(365, runwayMonths * 30));
  const pct = Math.max(0, Math.min(100, (runwayMonths / 12) * 100));

  const effective = line.trim() && method && !detectMethod(line) ? `${line} ${METHODS.find((m) => m.id === method)!.token}` : line;
  const parsed = useMemo(() => parseQuickCommandLine(effective, { wallets: activeWallets, categories }), [effective, activeWallets, categories]);
  const parsedMethod = detectMethod(effective) ?? method;

  const pick = (id: PaymentMethodId) => setMethod((cur) => (cur === id ? null : id));

  const save = async () => {
    if (!parsed || busy) return;
    setBusy(true);
    try {
      const wal = activeWallets.find((w: any) => w.id === parsed.walletId) || activeWallets[0];
      const fx = parsed.currency === 'THB' ? 1 : Number(fxMap[parsed.currency as 'USDT'] || 34.5);
      await saveTransaction({
        type: parsed.type, amount: parsed.amount, currency: parsed.currency, fxRate: fx,
        amountTHB: Math.round(parsed.amount * fx * 100) / 100,
        categoryId: parsed.categoryId, walletId: wal?.id, channel: inferChannelFromWallet(wal),
        merchantCode: parsed.merchantCode || null, date: new Date().toISOString(), reference: '',
        note: parsed.note, tags: ['สั่งด่วน', ...(parsedMethod ? [parsedMethod] : [])],
      });
      setLine(''); setMethod(null);
      toast(`บันทึก ${parsed.note} ${fmtTHB(parsed.amount)} แล้ว`);
    } catch (e: any) {
      toast(e?.message || 'บันทึกไม่สำเร็จ');
    } finally { setBusy(false); }
  };

  const scan = () => {
    setScanning(true);
    window.setTimeout(() => { setScanning(false); openBatchSlips(); }, 1400);
  };

  const voice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast('เบราว์เซอร์นี้ยังไม่รองรับเสียง'); return; }
    const r = new SR(); r.lang = 'th-TH';
    r.onstart = () => setListening(true);
    r.onend = () => setListening(false);
    r.onresult = (e: any) => setLine(e.results[0][0].transcript);
    r.start();
  };

  const quick: { icon: CeLiteralIconName; label: string; run: () => void }[] = [
    { icon: 'act-income-in', label: '+ รายรับ', run: () => openQuickAdd('income') },
    { icon: 'act-expense-out', label: '- รายจ่าย', run: () => openQuickAdd('expense') },
    { icon: 'act-scan-slip', label: 'สแกนสลิป', run: scan },
    { icon: 'wallet-promptpay-qr', label: 'จ่าย QR', run: () => { setMethod('promptpay'); setLine((l) => l || 'จ่าย 0 promptpay'); toast('เลือก PromptPay แล้ว — ใส่ยอดแล้วกดบันทึก'); setLine(''); } },
  ];

  return (
    <>
      <section data-layer="section/quick-actions" aria-label="ทางลัด" className="grid grid-cols-4 gap-2 px-4">
        {quick.map((q) => (
          <button key={q.label} type="button" onClick={q.run}
            className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-[var(--radius-card)] bg-card/70 py-2 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-accent">
            <CeIcon3D name={q.icon} slot="quick" />
            <span className="text-[11px] font-semibold leading-[1.45] text-foreground">{q.label}</span>
          </button>
        ))}
      </section>

      <section data-layer="card/safe-to-spend-runway" aria-label="Safe to spend" className="mx-4 mt-4 flex items-center gap-4 rounded-[var(--radius-card)] border border-border bg-card p-4">
        <div role="img" aria-label={`Runway ${runwayMonths.toFixed(1)} เดือน`}
          className="grid size-24 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(#d4af37 ${pct}%, rgba(255,255,255,0.08) 0)` }}>
          <div className="grid size-[4.9rem] place-items-center rounded-full bg-card text-center">
            <div><b className="block text-xl leading-[1.45] text-foreground">{runwayMonths >= 12 ? '12+' : runwayMonths.toFixed(1)}</b>
            <span className="text-[10px] leading-[1.45] text-foreground/60">เดือน</span></div>
          </div>
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs leading-[1.45] text-foreground/60">ใช้ได้ปลอดภัยวันนี้</p>
          <p className="truncate text-2xl font-extrabold leading-[1.45] text-success">{fmtTHB(Math.round(safePerDay))}</p>
          <p className="truncate text-xs leading-[1.45] text-foreground/60">เงินสดสภาพคล่อง {fmtTHB(Math.round(liquid))}</p>
        </div>
      </section>

      <section data-layer="section/payment-methods" aria-label="ช่องทางชำระเงิน" className="mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {METHODS.map((m) => (
          <button key={m.id} type="button" aria-pressed={method === m.id} onClick={() => pick(m.id)}
            className={`inline-flex h-12 shrink-0 items-center rounded-full border px-4 ${method === m.id ? 'border-primary bg-primary/15' : 'border-border bg-secondary'}`}>
            <CePaymentBadge method={m.id} />
          </button>
        ))}
      </section>

      <section data-layer="section/ai-command-bar" aria-label="คำสั่ง AI" className="mx-4 mt-4 flex flex-col gap-2">
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input value={line} onChange={(e) => setLine(e.target.value)} aria-label="พิมพ์รายการ เช่น กาแฟ 65 kbank"
            placeholder="พิมพ์หรือพูด: กาแฟ 65 ทรูมันนี่"
            className="h-12 min-w-0 flex-1 truncate rounded-[var(--radius-btn)] border border-border bg-secondary px-4 text-sm leading-[1.45] text-foreground placeholder:text-foreground/40 focus-visible:outline-2 focus-visible:outline-ring" />
          <Button type="button" variant="secondary" size="icon" onClick={voice} aria-label="สั่งเสียง" aria-pressed={listening}>
            <CeIcon3D name="act-voice-mic" slot="chip" />
          </Button>
        </form>
        {parsed ? (
          <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-3" role="status">
            <CeIcon3D name={iconFor(parsed.note, parsed.type)} slot="row" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-[1.45] text-foreground">{parsed.note || 'รายการ'}</p>
              <p className={`truncate text-sm leading-[1.45] ${parsed.type === 'income' ? 'text-success' : 'text-destructive'}`}>
                {parsed.type === 'income' ? '+' : '-'}{fmtTHB(parsed.amount)}
              </p>
            </div>
            {parsedMethod && <CePaymentBadge method={parsedMethod} />}
            <Button size="sm" onClick={save} disabled={busy}>บันทึก</Button>
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {SAMPLES.map((s) => (
              <button key={s.text} type="button" onClick={() => setLine(s.text)}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border bg-secondary px-3 text-xs leading-[1.45] text-foreground">
                <CeIcon3D name={s.icon} slot="chip" /><span className="truncate">{s.text}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {scanning && (
        <div data-layer="overlay/system-layers" role="status" aria-live="polite"
          className="fixed inset-0 z-[80] grid place-items-center bg-background/80 backdrop-blur-sm">
          <CeLoadingCircle tier="hard" size={72} label="AI กำลังอ่านสลิป…" />
        </div>
      )}
    </>
  );
}
