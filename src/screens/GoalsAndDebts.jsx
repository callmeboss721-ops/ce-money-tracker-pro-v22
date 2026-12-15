import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { fmtTHB, round2 } from '../lib/format';
import { Sheet, EmptyVisual, PngIcon, Menu26Icon, useUi } from '../components/ui';

const GOAL_TEMPLATES = [
  { title: 'เงินสำรองฉุกเฉิน 6 เดือน', targetValue: 300000, color: '#0D9488' },
  { title: 'พอร์ตลงทุนระยะยาว / ทองคำ', targetValue: 500000, color: '#2563EB' },
  { title: 'กองทุนท่องเที่ยวต่างประเทศ', targetValue: 80000, color: '#D97706' },
];

export default function GoalsAndDebts() {
  const {
    activeLifeGoals,
    saveLifeGoal,
    deleteLifeGoal,
    activeWallets,
    categories,
    settings,
    updateSettings,
    saveTransaction,
  } = useStore();
  const { toast, confirm } = useUi();

  const [mode, setMode] = useState('goals'); // 'goals' | 'debts'
  const [goalModal, setGoalModal] = useState(null);
  const [debtModal, setDebtModal] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const hide = settings.hideBalance;

  // Financial Savings Goals (filter goals denominated in THB / บาท or area === 'finance')
  const financeGoals = useMemo(
    () =>
      activeLifeGoals.filter(
        (g) =>
          g.area === 'finance' ||
          !g.unit ||
          ['บาท', 'THB', '฿'].includes(String(g.unit).trim()),
      ),
    [activeLifeGoals],
  );

  const goalTotals = useMemo(() => {
    const saved = financeGoals.reduce((s, g) => s + (Number(g.currentValue) || 0), 0);
    const target = financeGoals.reduce((s, g) => s + (Number(g.targetValue) || 0), 0);
    const pct = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
    return { saved: round2(saved), target: round2(target), pct };
  }, [financeGoals]);

  const debtList = useMemo(
    () => (Array.isArray(settings?.debtTrackers) ? settings.debtTrackers : []),
    [settings?.debtTrackers],
  );

  const debtTotals = useMemo(() => {
    let payableLeft = 0;
    let receivableLeft = 0;
    let monthlyDue = 0;
    for (const d of debtList) {
      const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
      const perInst =
        Number(d.totalInstallments) > 0
          ? (Number(d.totalAmount) || 0) / Number(d.totalInstallments)
          : rem;
      if (d.kind === 'receivable') {
        receivableLeft += rem;
      } else {
        payableLeft += rem;
        if (rem > 0) monthlyDue += Math.min(rem, perInst);
      }
    }
    return {
      payableLeft: round2(payableLeft),
      receivableLeft: round2(receivableLeft),
      monthlyDue: round2(monthlyDue),
    };
  }, [debtList]);

  const handleQuickDepositGoal = async (goal, addAmt) => {
    if (busyId) return;
    setBusyId(goal.id);
    try {
      const nextVal = round2((Number(goal.currentValue) || 0) + addAmt);
      await saveLifeGoal({
        ...goal,
        currentValue: nextVal,
      });
      toast(`เติมเงินออม "${goal.title}" +${fmtTHB(addAmt)} แล้ว`);
    } catch (err) {
      toast(err?.message || 'อัปเดตเป้าหมายไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickSeedGoal = async (tpl) => {
    const deadline = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
    await saveLifeGoal({
      title: tpl.title,
      area: 'finance',
      targetValue: tpl.targetValue,
      currentValue: 0,
      unit: 'บาท',
      deadline,
      color: tpl.color,
    });
    toast(`สร้างเป้าหมาย "${tpl.title}" เรียบร้อย`);
  };

  const handleSettleInstallment = async (debt) => {
    if (busyId) return;
    const rem = Math.max(0, (Number(debt.totalAmount) || 0) - (Number(debt.paidAmount) || 0));
    if (rem <= 0) return;

    const totalInst = Math.max(1, Number(debt.totalInstallments) || 1);
    const stepAmt = round2(Math.min(rem, (Number(debt.totalAmount) || 0) / totalInst));
    const targetWallet =
      activeWallets.find((w) => w.id === debt.walletId) ||
      activeWallets.find((w) => (w.currency || 'THB') === 'THB') ||
      activeWallets[0];

    setBusyId(debt.id);
    try {
      const nextPaid = round2((Number(debt.paidAmount) || 0) + stepAmt);
      const nextInst = Math.min(totalInst, (Number(debt.paidInstallments) || 0) + 1);

      if (targetWallet) {
        const isReceivable = debt.kind === 'receivable';
        const fallbackCat = isReceivable
          ? categories.find((c) => c.type === 'income' && !c.deletedAt)?.id || 'inc-other'
          : categories.find((c) => c.type === 'expense' && !c.deletedAt)?.id || 'exp-other';
        await saveTransaction({
          type: isReceivable ? 'income' : 'expense',
          amount: stepAmt,
          currency: 'THB',
          fxRate: 1,
          amountTHB: stepAmt,
          categoryId: fallbackCat,
          walletId: targetWallet.id,
          channel: 'TRANSFER',
          date: new Date().toISOString(),
          note: `${isReceivable ? '[รับคืนหนี้]' : '[ชำระงวดผ่อน]'} ${debt.title} (งวด ${nextInst}/${totalInst})`,
          tags: [isReceivable ? 'รับคืนหนี้' : 'ผ่อนชำระ'],
        });
      }

      const nextList = debtList.map((d) =>
        d.id === debt.id ? { ...d, paidAmount: nextPaid, paidInstallments: nextInst } : d,
      );
      await updateSettings({ debtTrackers: nextList });
      toast(
        `${debt.kind === 'receivable' ? 'บันทึกรับเงินคืน' : 'บันทึกชำระงวด'} ${fmtTHB(stepAmt)} เข้าสมุดบัญชีแล้ว`,
      );
    } catch (err) {
      toast(err?.message || 'บันทึกงวดไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDebt = async (debt) => {
    const ok = await confirm({
      title: `ลบรายการ "${debt.title}"?`,
      message: 'ธุรกรรมที่เคยบันทึกเข้าสมุดบัญชีไปแล้วจะยังคงอยู่ตามปกติ',
      okText: 'ลบรายการ',
      danger: true,
    });
    if (!ok) return;
    await updateSettings({ debtTrackers: debtList.filter((d) => d.id !== debt.id) });
    toast('ลบรายการผ่อนชำระแล้ว');
  };

  const ringR = 25;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc - (goalTotals.pct / 100) * ringCirc;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="seg" style={{ width: 236, minHeight: 36 }}>
          <button
            type="button"
            id="btn-sub-goals"
            className={mode === 'goals' ? 'on' : ''}
            onClick={() => setMode('goals')}
          >
            เป้าหมายเงินออม ({financeGoals.length})
          </button>
          <button
            type="button"
            id="btn-sub-debts"
            className={mode === 'debts' ? 'on' : ''}
            onClick={() => setMode('debts')}
          >
            ผ่อน &amp; หนี้สิน ({debtList.length})
          </button>
        </div>

        <button
          id="btn-add-goal-or-debt"
          type="button"
          className="btn-ghost"
          style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5, borderRadius: 999 }}
          onClick={() => (mode === 'goals' ? setGoalModal({}) : setDebtModal({}))}
        >
          <PngIcon name="plus" size={15} />
          <span>{mode === 'goals' ? 'ตั้งเป้าออม' : 'เพิ่มรายการผ่อน'}</span>
        </button>
      </div>

      {mode === 'goals' ? (
        <>
          {financeGoals.length > 0 && (
            <section
              className="card between"
              style={{
                gap: 12,
                background: 'var(--pastel-sky)',
                borderColor: 'var(--pastel-sky-bd)',
              }}
            >
              <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
                <span className="label-xs" style={{ fontWeight: 700, letterSpacing: '0.05em', color: 'var(--accent)' }}>
                  SAVINGS &amp; SINKING FUNDS
                </span>
                <div className="row" style={{ alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                  <span className="num-lg" style={{ color: 'var(--text)' }}>
                    {hide ? '••••' : fmtTHB(goalTotals.saved)}
                  </span>
                  <span className="label-xs num">/ {hide ? '••••' : fmtTHB(goalTotals.target)}</span>
                </div>
                <span className="label-xs">
                  อีก <strong className="num">{hide ? '••••' : fmtTHB(Math.max(0, goalTotals.target - goalTotals.saved))}</strong> จะบรรลุเป้าหมายทั้งหมด ({financeGoals.length} กองทุน)
                </span>
              </div>

              <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                <svg width="64" height="64" viewBox="0 0 64 64" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="32" cy="32" r={ringR} fill="none" stroke="var(--line)" strokeWidth="6" />
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <div
                  className="num"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: 'var(--accent)',
                  }}
                >
                  {goalTotals.pct}%
                </div>
              </div>
            </section>
          )}

          {financeGoals.length === 0 ? (
            <EmptyVisual
              kind="budget"
              title="ยังไม่มีเป้าหมายเงินออม (Sinking Funds)"
              subtitle="แยกกองทุนเงินสำรองฉุกเฉิน เงินดาวน์ หรือเป้าหมายลงทุน พร้อมคำนวณยอดที่ต้องออมต่อเดือนอัตโนมัติ"
            >
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
                {GOAL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.title}
                    type="button"
                    className="f-chip"
                    onClick={() => handleQuickSeedGoal(tpl)}
                  >
                    <span>+ {tpl.title}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn-gold"
                style={{ width: 'auto', padding: '0 20px', marginTop: 8 }}
                onClick={() => setGoalModal({})}
              >
                <Menu26Icon name="act-income" size={20} />
                <span>สร้างเป้าหมายเงินออม</span>
              </button>
            </EmptyVisual>
          ) : (
            financeGoals.map((g) => {
              const cur = Number(g.currentValue) || 0;
              const tgt = Math.max(1, Number(g.targetValue) || 1);
              const pct = Math.min(100, Math.round((cur / tgt) * 100));
              const left = Math.max(0, tgt - cur);
              const monthsLeft = g.deadline
                ? Math.max(1, Math.ceil((new Date(`${g.deadline}T23:59:59`).getTime() - Date.now()) / (30 * 86400000)))
                : 6;
              const monthlyNeeded = left > 0 ? Math.ceil(left / monthsLeft) : 0;

              return (
                <section key={g.id} className="card stack" style={{ gap: 10 }}>
                  <div className="between">
                    <button
                      type="button"
                      className="row grow"
                      style={{ gap: 10, textAlign: 'left', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', minWidth: 0 }}
                      onClick={() => setGoalModal(g)}
                    >
                      <Menu26Icon name="act-income" size={38} />
                      <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                        <span className="truncate" style={{ fontWeight: 700, fontSize: 14.5 }}>{g.title}</span>
                        <span className="label-xs">
                          {left > 0
                            ? `ต้องออมเฉลี่ย ${hide ? '••••' : fmtTHB(monthlyNeeded)}/เดือน${g.deadline ? ` · เป้า ${g.deadline}` : ''}`
                            : '🎉 บรรลุเป้าหมายครบ 100% แล้ว!'}
                        </span>
                      </div>
                    </button>
                    <span className="menu-hint-pill" style={{ color: pct >= 100 ? 'var(--ok)' : 'var(--accent)' }}>
                      {pct}%
                    </span>
                  </div>

                  <div className="progress">
                    <i style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--ok)' : g.color || 'var(--accent)' }} />
                  </div>

                  <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <span className="label-xs num">
                      สะสม <strong style={{ color: 'var(--text)' }}>{hide ? '••••' : fmtTHB(cur)}</strong> / {hide ? '••••' : fmtTHB(tgt)}
                    </span>
                    {left > 0 && (
                      <div className="row" style={{ gap: 5 }}>
                        {[500, 1000, 5000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            className="f-chip"
                            style={{ minHeight: 28, padding: '0 9px', fontSize: 11.5 }}
                            disabled={busyId === g.id}
                            onClick={() => handleQuickDepositGoal(g, amt)}
                          >
                            +{amt.toLocaleString('en-US')}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              );
            })
          )}
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <div className="col" style={{ padding: '10px 11px', borderRadius: 18, background: 'var(--pastel-rose)', border: '1px solid var(--pastel-rose-bd)', gap: 2 }}>
              <span className="label-xs">หนี้/ผ่อนคงเหลือ</span>
              <b className="num expense" style={{ fontSize: 13 }}>{hide ? '••••' : fmtTHB(debtTotals.payableLeft)}</b>
            </div>
            <div className="col" style={{ padding: '10px 11px', borderRadius: 18, background: 'var(--pastel-peach)', border: '1px solid var(--pastel-peach-bd)', gap: 2 }}>
              <span className="label-xs">ยอดผ่อนต่อเดือน</span>
              <b className="num" style={{ fontSize: 13 }}>{hide ? '••••' : fmtTHB(debtTotals.monthlyDue)}</b>
            </div>
            <div className="col" style={{ padding: '10px 11px', borderRadius: 18, background: 'var(--pastel-mint)', border: '1px solid var(--pastel-mint-bd)', gap: 2 }}>
              <span className="label-xs">ลูกหนี้รอรับคืน</span>
              <b className="num income" style={{ fontSize: 13 }}>{hide ? '••••' : fmtTHB(debtTotals.receivableLeft)}</b>
            </div>
          </div>

          {debtList.length === 0 ? (
            <EmptyVisual
              kind="ledger"
              title="ยังไม่มีรายการผ่อนชำระหรือลูกหนี้/เจ้าหนี้"
              subtitle="ติดตามผ่อนบัตร 0% สินเชื่อ หรือเงินให้ยืม พร้อมกดตัดงวดเข้าสมุดบัญชีจริงในแตะเดียว"
            >
              <button
                type="button"
                className="btn-gold"
                style={{ width: 'auto', padding: '0 20px', marginTop: 8 }}
                onClick={() => setDebtModal({})}
              >
                <Menu26Icon name="menu-wallets" size={20} />
                <span>เพิ่มรายการผ่อน / ลูกหนี้</span>
              </button>
            </EmptyVisual>
          ) : (
            debtList.map((d) => {
              const total = Math.max(1, Number(d.totalAmount) || 1);
              const paid = Math.min(total, Number(d.paidAmount) || 0);
              const rem = Math.max(0, round2(total - paid));
              const pct = Math.min(100, Math.round((paid / total) * 100));
              const totalInst = Math.max(1, Number(d.totalInstallments) || 1);
              const perInst = round2(Math.min(rem || total / totalInst, total / totalInst));
              const isRec = d.kind === 'receivable';

              return (
                <section key={d.id} className="card stack" style={{ gap: 10 }}>
                  <div className="between">
                    <div className="row grow" style={{ gap: 10, minWidth: 0 }}>
                      <Menu26Icon name={isRec ? 'act-income' : 'act-expense'} size={38} />
                      <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                        <span className="truncate" style={{ fontWeight: 700, fontSize: 14.5 }}>{d.title}</span>
                        <span className="label-xs">
                          {isRec ? 'ลูกหนี้รอรับคืน' : 'เจ้าหนี้ / ผ่อนชำระ'} · งวด {d.paidInstallments || 0}/{totalInst} · ทุกวันที่ {d.dueDay || 1}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn plain"
                      style={{ width: 30, height: 30 }}
                      onClick={() => handleDeleteDebt(d)}
                      aria-label="ลบรายการ"
                    >
                      <PngIcon name="trash" size={15} />
                    </button>
                  </div>

                  <div className="progress">
                    <i style={{ width: `${pct}%`, background: isRec ? 'var(--income)' : 'var(--accent)' }} />
                  </div>

                  <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <span className="label-xs num">
                      คงเหลือ <strong style={{ color: 'var(--text)' }}>{hide ? '••••' : fmtTHB(rem)}</strong> (จาก {hide ? '••••' : fmtTHB(total)})
                    </span>
                    {rem > 0 ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ minHeight: 32, padding: '0 12px', fontSize: 12, borderRadius: 999 }}
                        disabled={busyId === d.id}
                        onClick={() => handleSettleInstallment(d)}
                      >
                        <span>
                          {isRec ? 'รับคืนงวดนี้' : 'จ่ายงวดนี้'} {hide ? '' : fmtTHB(perInst)}
                        </span>
                      </button>
                    ) : (
                      <span className="menu-hint-pill" style={{ color: 'var(--ok)' }}>✓ ปิดยอดครบแล้ว</span>
                    )}
                  </div>
                </section>
              );
            })
          )}
        </>
      )}

      {goalModal && (
        <FinanceGoalModal
          initial={goalModal.id ? goalModal : null}
          onClose={() => setGoalModal(null)}
          onSave={async (draft) => {
            await saveLifeGoal(draft);
            toast('บันทึกเป้าหมายเงินออมแล้ว');
            setGoalModal(null);
          }}
          onDelete={async (id) => {
            await deleteLifeGoal(id);
            toast('ลบเป้าหมายแล้ว');
            setGoalModal(null);
          }}
        />
      )}

      {debtModal && (
        <DebtTrackerModal
          wallets={activeWallets}
          onClose={() => setDebtModal(null)}
          onSave={async (item) => {
            await updateSettings({ debtTrackers: [item, ...debtList] });
            toast('บันทึกรายการผ่อนชำระแล้ว');
            setDebtModal(null);
          }}
        />
      )}
    </div>
  );
}

function FinanceGoalModal({ initial, onClose, onSave, onDelete }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [targetValue, setTargetValue] = useState(initial?.targetValue ? String(initial.targetValue) : '');
  const [currentValue, setCurrentValue] = useState(initial?.currentValue ? String(initial.currentValue) : '0');
  const [deadline, setDeadline] = useState(initial?.deadline || '');

  const tgt = parseFloat(targetValue.replace(/,/g, '')) || 0;
  const cur = parseFloat(currentValue.replace(/,/g, '')) || 0;

  return (
    <Sheet title={initial ? 'แก้ไขเป้าหมายเงินออม' : 'สร้างเป้าหมายเงินออม'} onClose={onClose}>
      <div className="stack">
        <div className="field">
          <label className="label" htmlFor="fg-title">ชื่อกองทุน / เป้าหมาย</label>
          <input id="fg-title" placeholder="เช่น เงินสำรองฉุกเฉิน, ดาวน์บ้าน, พอร์ต BTC" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label" htmlFor="fg-target">ยอดเป้าหมาย (บาท)</label>
            <input id="fg-target" inputMode="decimal" className="num" placeholder="100000" value={targetValue} onChange={(e) => setTargetValue(e.target.value.replace(/[^\d.,]/g, ''))} />
          </div>
          <div className="field grow">
            <label className="label" htmlFor="fg-current">ออมไว้แล้ว (บาท)</label>
            <input id="fg-current" inputMode="decimal" className="num" placeholder="0" value={currentValue} onChange={(e) => setCurrentValue(e.target.value.replace(/[^\d.,]/g, ''))} />
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="fg-deadline">วันเป้าหมาย (ไม่บังคับ)</label>
          <input id="fg-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </div>
        <button
          id="fg-save"
          type="button"
          className="btn-gold"
          disabled={!title.trim() || !(tgt > 0)}
          onClick={() =>
            onSave({
              id: initial?.id,
              title: title.trim(),
              area: 'finance',
              targetValue: tgt,
              currentValue: cur,
              unit: 'บาท',
              deadline: deadline || null,
              color: initial?.color || '#2563EB',
            })
          }
        >
          บันทึกเป้าหมาย
        </button>
        {initial?.id && (
          <button type="button" className="btn-danger" onClick={() => onDelete(initial.id)}>
            <PngIcon name="trash" size={17} /> ลบเป้าหมาย
          </button>
        )}
      </div>
    </Sheet>
  );
}

function DebtTrackerModal({ wallets, onClose, onSave }) {
  const [kind, setKind] = useState('payable');
  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [totalInstallments, setTotalInstallments] = useState('10');
  const [dueDay, setDueDay] = useState('25');
  const [walletId, setWalletId] = useState(wallets[0]?.id || '');

  const amt = parseFloat(totalAmount.replace(/,/g, '')) || 0;
  const inst = Math.max(1, parseInt(totalInstallments, 10) || 1);

  return (
    <Sheet title="เพิ่มรายการผ่อนชำระ / ลูกหนี้" onClose={onClose}>
      <div className="stack">
        <div className="seg">
          <button type="button" className={kind === 'payable' ? 'on t-expense' : ''} onClick={() => setKind('payable')}>
            เจ้าหนี้ / ผ่อนชำระ
          </button>
          <button type="button" className={kind === 'receivable' ? 'on t-income' : ''} onClick={() => setKind('receivable')}>
            ลูกหนี้ / รอรับคืน
          </button>
        </div>
        <div className="field">
          <label className="label" htmlFor="dt-title">ชื่อรายการ</label>
          <input
            id="dt-title"
            placeholder={kind === 'payable' ? 'เช่น ผ่อน MacBook 0% 10 เดือน, บัตร KTC' : 'เช่น สำรองจ่ายทริปเพื่อน, เงินมัดจำรอคืน'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label" htmlFor="dt-total">ยอดรวมทั้งหมด (บาท)</label>
            <input id="dt-total" inputMode="decimal" className="num" placeholder="30000" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value.replace(/[^\d.,]/g, ''))} />
          </div>
          <div className="field" style={{ width: 112 }}>
            <label className="label" htmlFor="dt-inst">จำนวนงวด</label>
            <input id="dt-inst" inputMode="numeric" className="num" value={totalInstallments} onChange={(e) => setTotalInstallments(e.target.value.replace(/\D/g, ''))} />
          </div>
        </div>
        {amt > 0 && (
          <span className="label-xs">
            เฉลี่ยงวดละ <strong className="num">{fmtTHB(round2(amt / inst))}</strong> ({inst} งวด)
          </span>
        )}
        <div className="row" style={{ gap: 10 }}>
          <div className="field" style={{ width: 125 }}>
            <label className="label" htmlFor="dt-day">ครบกำหนดวันที่</label>
            <input id="dt-day" inputMode="numeric" className="num" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, ''))} />
          </div>
          <div className="field grow">
            <label className="label" htmlFor="dt-wallet">บัญชีตัดจ่าย/รับเงิน</label>
            <select id="dt-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          id="dt-save"
          type="button"
          className="btn-gold"
          disabled={!title.trim() || !(amt > 0)}
          onClick={() =>
            onSave({
              id: `debt_${Date.now()}`,
              kind,
              title: title.trim(),
              totalAmount: amt,
              paidAmount: 0,
              totalInstallments: inst,
              paidInstallments: 0,
              dueDay: Math.max(1, Math.min(31, parseInt(dueDay, 10) || 1)),
              walletId,
            })
          }
        >
          บันทึกรายการ
        </button>
      </div>
    </Sheet>
  );
}
