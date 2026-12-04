import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { findSlipDuplicate } from '../lib/slipIntelligence';
import { fmtTHB, round2 } from '../lib/format';
import { findMerchant } from '../lib/merchants';
import { inferChannelFromWallet } from '../lib/channels';
import { haptic } from '../lib/telegram';
import { Sheet, WalletLogo, MerchantLogo, CategoryIcon, PngBadge, PngIcon, Steps, useUi } from './ui';

const MAX_SLIP = 5 * 1024 * 1024;

export default function BatchSlipSheet({ onClose }) {
  const {
    activeWallets,
    categories,
    activeTx,
    settings,
    usdtRate,
    analyzeSlipFile,
    saveBatchTransactions,
  } = useStore();
  const { toast, openSlip } = useUi();

  const [rows, setRows] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  const fxMap = useMemo(() => ({ USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) }), [usdtRate, settings]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      rows.forEach((r) => r.previewUrl && URL.revokeObjectURL(r.previewUrl));
    };
  }, []); // eslint-disable-line

  const handleFiles = async (e) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (!fileList.length) return;

    const validFiles = fileList.filter((f) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return false;
      if (f.size > MAX_SLIP) return false;
      return true;
    });

    if (!validFiles.length) {
      toast('กรุณาเลือกไฟล์รูปภาพ JPG, PNG หรือ WEBP ขนาดไม่เกิน 5MB');
      return;
    }

    setScanning(true);
    setProgress({ done: 0, total: validFiles.length });

    // Track intra-batch duplicates (e.g., selecting the exact same screenshot twice in one batch)
    const seenHashes = new Set(rows.map((r) => r.slipHash).filter(Boolean));
    const seenRefs = new Set(rows.map((r) => (r.reference || '').trim().toLowerCase()).filter((x) => x.length >= 6));

    const scannedRows = [];
    let completed = 0;

    // Scan in controlled concurrency of 3 for fast parallel throughput without freezing mobile UI
    const queue = [...validFiles];
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length > 0) {
        const file = queue.shift();
        if (!file) break;
        const previewUrl = URL.createObjectURL(file);
        try {
          const res = await analyzeSlipFile(file);
          const dupCheck = findSlipDuplicate(res, activeTx, seenRefs, seenHashes);
          const isDup = Boolean(res.duplicate || dupCheck.duplicate);
          const dupReason = res.duplicateReason || dupCheck.reason || null;

          if (res.slipHash) seenHashes.add(res.slipHash);
          if (res.reference && res.reference.trim().length >= 6) {
            seenRefs.add(res.reference.trim().toLowerCase());
          }

          const hasAmt = Number(res.amount) > 0;
          scannedRows.push({
            uid: 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
            file,
            previewUrl,
            selected: !isDup && hasAmt,
            duplicate: isDup,
            duplicateReason: dupReason,
            type: res.type || 'expense',
            amount: hasAmt ? String(res.amount) : '',
            currency: res.currency || 'THB',
            fee: res.fee || 0,
            categoryId: res.categoryId || (res.type === 'income' ? 'inc-sales' : 'exp-other'),
            merchantCode: res.merchantCode || null,
            walletId: res.walletId || activeWallets[0]?.id || null,
            toWalletId: res.toWalletId || activeWallets.find((w) => w.id !== res.walletId)?.id || null,
            date: res.date || new Date().toISOString(),
            reference: res.reference || '',
            note: res.note || '',
            tags: res.tags || [],
            counterpartyName: res.counterpartyName || null,
            matchedMemory: Boolean(res.matchedMemory),
            qrDetected: Boolean(res.qrDetected),
            slipHash: res.slipHash || null,
          });
        } catch {
          scannedRows.push({
            uid: 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
            file,
            previewUrl,
            selected: false,
            duplicate: false,
            duplicateReason: null,
            type: 'expense',
            amount: '',
            currency: 'THB',
            fee: 0,
            categoryId: 'exp-other',
            merchantCode: null,
            walletId: activeWallets[0]?.id || null,
            toWalletId: activeWallets[1]?.id || null,
            date: new Date().toISOString(),
            reference: '',
            note: '',
            tags: [],
            counterpartyName: null,
            matchedMemory: false,
            qrDetected: false,
            slipHash: null,
          });
        } finally {
          completed += 1;
          setProgress({ done: completed, total: validFiles.length });
        }
      }
    });

    await Promise.all(workers);
    setRows((prev) => [...prev, ...scannedRows]);
    setScanning(false);
    haptic('success');
  };

  const updateRow = (uid, patch) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.uid !== uid) return r;
        const next = { ...r, ...patch };
        if (patch.amount !== undefined) {
          const num = parseFloat(String(patch.amount).replace(/,/g, '')) || 0;
          if (num > 0 && !r.duplicate && !r.selected) next.selected = true;
        }
        if (patch.type && patch.type !== r.type && patch.type !== 'transfer') {
          const curCat = categories.find((c) => c.id === next.categoryId);
          if (!curCat || curCat.type !== patch.type) {
            next.categoryId = patch.type === 'income' ? 'inc-sales' : 'exp-other';
          }
        }
        return next;
      }),
    );
  };

  const removeRow = (uid) => {
    setRows((prev) => {
      const target = prev.find((r) => r.uid === uid);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((r) => r.uid !== uid);
    });
  };

  const readyItems = useMemo(
    () =>
      rows.filter((r) => {
        const num = parseFloat(String(r.amount).replace(/,/g, '')) || 0;
        return r.selected && num > 0 && r.walletId;
      }),
    [rows],
  );

  const dupCount = rows.filter((r) => r.duplicate).length;
  const missingAmtCount = rows.filter((r) => !r.duplicate && !(parseFloat(String(r.amount).replace(/,/g, '')) > 0)).length;

  const readyTotalThb = useMemo(() => {
    return readyItems.reduce((sum, r) => {
      const amt = parseFloat(String(r.amount).replace(/,/g, '')) || 0;
      const rate = r.currency === 'THB' ? 1 : Number(fxMap[r.currency] || 34.5);
      return sum + round2(amt * rate);
    }, 0);
  }, [readyItems, fxMap]);

  const handleSaveAll = async () => {
    if (!readyItems.length || saving) return;
    setSaving(true);
    try {
      const batchPayload = readyItems.map((r) => {
        const amt = parseFloat(String(r.amount).replace(/,/g, '')) || 0;
        const cur = r.currency || 'THB';
        const fx = cur === 'THB' ? 1 : Number(fxMap[cur] || 34.5);
        const w = activeWallets.find((x) => x.id === r.walletId);
        return {
          file: r.file,
          draft: {
            type: r.type,
            amount: amt,
            currency: cur,
            fxRate: fx,
            amountTHB: cur === 'THB' ? round2(amt) : round2(amt * fx),
            categoryId: r.type === 'transfer' ? 'transfer' : r.categoryId || 'exp-other',
            walletId: r.walletId,
            toWalletId: r.type === 'transfer' ? r.toWalletId : null,
            toAmount: r.type === 'transfer' ? amt : null,
            fee: r.type === 'transfer' ? Number(r.fee || 0) : 0,
            channel: inferChannelFromWallet(w),
            merchantCode: r.type === 'transfer' ? null : r.merchantCode,
            date: r.date,
            reference: r.reference.trim(),
            note: r.note.trim(),
            tags: r.tags || [],
            slipHash: r.slipHash,
            counterpartyName: r.counterpartyName,
          },
        };
      });

      const saved = await saveBatchTransactions(batchPayload);
      haptic('success');
      toast(
        dupCount > 0
          ? `บันทึกสำเร็จ ${saved} รายการ (ข้ามสลิปซ้ำอัตโนมัติ ${dupCount} ใบ)`
          : `บันทึกสลิปทั้งหมด ${saved} รายการเรียบร้อยแล้ว`,
      );
      onClose();
    } catch (err) {
      toast(err.message || 'บันทึกแบบกลุ่มไม่สำเร็จ');
      setSaving(false);
    }
  };

  const activeWizardStep = saving ? 2 : rows.length > 0 ? 1 : 0;

  return (
    <Sheet title="สแกนนำเข้าสลิปหลายใบพร้อมกัน" onClose={onClose} full>
      <div className="stack" style={{ gap: 14 }}>
        <Steps
          steps={['เลือกรูปสลิป', 'ตรวจสอบรายการ', 'บันทึกเข้าบัญชี']}
          activeStep={activeWizardStep}
        />

        {/* Multi-file Picker Banner */}
        <section
          className="card stack"
          style={{
            gap: 10,
            padding: '16px',
            background: 'linear-gradient(145deg, rgba(228,201,139,0.11), rgba(14,17,24,0.92))',
            border: '1px solid var(--line)',
          }}
        >
          <div className="row" style={{ gap: 11 }}>
            <PngBadge name="act-ai-scan" size={44} />
            <div className="col grow" style={{ gap: 2 }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>อ่านยอด · แยกประเภท · กันสลิปซ้ำอัตโนมัติ</span>
              <span className="label-xs" style={{ lineHeight: 1.45 }}>
                เลือกรูปสลิปธนาคาร ใบเสร็จ หรือสลิปโอนเงินพร้อมกันหลายใบ ระบบจะถอดรหัส Mini-QR + อ่านยอด แยก รายจ่าย/รายรับ/โอนย้ายบัญชีตัวเอง และบล็อกสลิปที่เคยบันทึกไปแล้วให้อัตโนมัติ
              </span>
            </div>
          </div>

          <input
            ref={inputRef}
            id="batch-slip-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={handleFiles}
          />
          <button
            type="button"
            id="btn-pick-batch-files"
            className="btn-gold"
            disabled={scanning || saving}
            onClick={() => inputRef.current?.click()}
          >
            {scanning ? (
              <>
                <PngIcon name="loader-dark" size={18} className="spin" />
                กำลังสแกนอ่านสลิป {progress.done}/{progress.total} ใบ…
              </>
            ) : (
              <>
                <PngIcon name="images-dark" size={19} />
                {rows.length > 0 ? 'เลือกรูปสลิปเพิ่มจากคลังภาพ' : 'เลือกรูปสลิปหลายใบจากคลังภาพ'}
              </>
            )}
          </button>

          {scanning && progress.total > 0 && (
            <div className="progress" style={{ height: 6 }}>
              <i
                style={{
                  width: `${Math.round((progress.done / progress.total) * 100)}%`,
                  background: 'var(--gold)',
                  transition: 'width 180ms ease',
                }}
              />
            </div>
          )}
        </section>

        {/* Summary Status Pills */}
        {rows.length > 0 && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span
              className="pct-badge"
              style={{
                padding: '4px 11px',
                background: 'rgba(39,209,142,0.12)',
                borderColor: 'rgba(39,209,142,0.35)',
                color: 'var(--ok)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <PngIcon name="check-circle" size={14} /> พร้อมบันทึก {readyItems.length} ใบ
            </span>
            {dupCount > 0 && (
              <span
                id="batch-dup-badge"
                className="pct-badge"
                style={{
                  padding: '4px 11px',
                  background: 'rgba(255,176,32,0.13)',
                  borderColor: 'rgba(255,176,32,0.4)',
                  color: 'var(--warn)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <PngIcon name="alert" size={14} /> ข้ามสลิปซ้ำอัตโนมัติ {dupCount} ใบ
              </span>
            )}
            {missingAmtCount > 0 && (
              <span className="pct-badge" style={{ padding: '4px 11px', color: '#ff8a95' }}>
                ระบุยอดเพิ่ม {missingAmtCount} ใบ
              </span>
            )}
          </div>
        )}

        {/* Scanned Slip Cards */}
        <div className="stack" style={{ gap: 10 }}>
          {rows.map((r, idx) => {
            const w = activeWallets.find((x) => x.id === r.walletId);
            const toW = activeWallets.find((x) => x.id === r.toWalletId);
            const cat = categories.find((c) => c.id === r.categoryId);
            const merch = r.merchantCode ? findMerchant(r.merchantCode) : null;
            const expCats = categories.filter((c) => !c.deletedAt && c.type === (r.type === 'income' ? 'income' : 'expense'));

            return (
              <div
                key={r.uid}
                className="card stack"
                data-testid={`batch-row-${idx}`}
                style={{
                  gap: 10,
                  padding: '12px',
                  opacity: r.duplicate && !r.selected ? 0.62 : 1,
                  borderColor: r.duplicate
                    ? 'rgba(255,176,32,0.4)'
                    : r.selected
                      ? 'var(--line)'
                      : 'rgba(255,255,255,0.06)',
                }}
              >
                <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                  {/* Select Checkbox */}
                  <button
                    type="button"
                    aria-label={r.selected ? 'ยกเลิกเลือกรายการนี้' : 'เลือกรายการนี้'}
                    onClick={() => updateRow(r.uid, { selected: !r.selected })}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 8,
                      marginTop: 4,
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                      background: r.selected ? 'var(--gold)' : 'rgba(255,255,255,0.05)',
                      border: `1px solid ${r.selected ? 'var(--gold)' : 'var(--line)'}`,
                      color: r.selected ? '#090B10' : 'transparent',
                    }}
                  >
                    {r.selected && <PngIcon name="check-dark" size={16} />}
                  </button>

                  {/* Real Slip Thumbnail (click to inspect full screen) */}
                  <button
                    type="button"
                    onClick={() => openSlip({ src: r.previewUrl, caption: r.note || r.file.name })}
                    title="แตะขยายดูรูปสลิปจริง"
                    style={{
                      position: 'relative',
                      width: 56,
                      height: 70,
                      borderRadius: 10,
                      overflow: 'hidden',
                      border: '1px solid var(--line)',
                      flexShrink: 0,
                      padding: 0,
                    }}
                  >
                    <img
                      src={r.previewUrl}
                      alt="สลิปจริง"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    <span
                      style={{
                        position: 'absolute',
                        right: 3,
                        bottom: 3,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        background: 'rgba(8,9,13,0.78)',
                        display: 'grid',
                        placeItems: 'center',
                        color: '#fff',
                      }}
                    >
                      <PngIcon name="maximize" size={11} />
                    </span>
                  </button>

                  {/* Editable Fields */}
                  <div className="col grow" style={{ gap: 7, minWidth: 0 }}>
                    {r.duplicate && (
                      <div
                        className="row"
                        style={{
                          gap: 5,
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--warn)',
                          background: 'rgba(255,176,32,0.12)',
                          padding: '3px 8px',
                          borderRadius: 7,
                        }}
                      >
                        <PngIcon name="alert" size={13} />
                        <span>ข้ามอัตโนมัติ: {r.duplicateReason || 'สลิปซ้ำในระบบ'}</span>
                      </div>
                    )}

                    {/* Type switcher + Delete row */}
                    <div className="between" style={{ gap: 6 }}>
                      <div className="seg" style={{ padding: 2, minHeight: 30, flex: 1 }}>
                        <button
                          type="button"
                          style={{ minHeight: 26, fontSize: 12.5, padding: '0 6px' }}
                          className={r.type === 'expense' ? 'on t-expense' : ''}
                          onClick={() => updateRow(r.uid, { type: 'expense' })}
                        >
                          รายจ่าย
                        </button>
                        <button
                          type="button"
                          style={{ minHeight: 26, fontSize: 12.5, padding: '0 6px' }}
                          className={r.type === 'income' ? 'on t-income' : ''}
                          onClick={() => updateRow(r.uid, { type: 'income' })}
                        >
                          รายรับ
                        </button>
                        <button
                          type="button"
                          style={{ minHeight: 26, fontSize: 12.5, padding: '0 6px' }}
                          className={r.type === 'transfer' ? 'on t-transfer' : ''}
                          onClick={() => updateRow(r.uid, { type: 'transfer' })}
                        >
                          โอนเอง
                        </button>
                      </div>
                      <button
                        type="button"
                        className="icon-btn plain"
                        style={{ width: 30, height: 30, color: 'var(--text-3)' }}
                        onClick={() => removeRow(r.uid)}
                        aria-label="เอาออกจากรายการนำเข้า"
                      >
                        <PngIcon name="trash" size={15} />
                      </button>
                    </div>

                    {/* Amount + Note */}
                    <div className="row" style={{ gap: 6 }}>
                      <input
                        inputMode="decimal"
                        className={`num ${r.type}`}
                        placeholder="ยอดเงิน"
                        value={r.amount}
                        onChange={(e) => updateRow(r.uid, { amount: e.target.value.replace(/[^\d.,]/g, '') })}
                        style={{ width: 112, minHeight: 38, padding: '0 10px', fontWeight: 700 }}
                      />
                      <input
                        placeholder="ชื่อรายการ / ผู้รับโอน"
                        value={r.note}
                        onChange={(e) => updateRow(r.uid, { note: e.target.value })}
                        style={{ flex: 1, minHeight: 38, padding: '0 10px', fontSize: 14 }}
                      />
                    </div>

                    {/* Wallet + Category / Destination Wallet */}
                    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <div className="row" style={{ gap: 5, flex: 1, minWidth: 125 }}>
                        {w && <WalletLogo code={w.providerCode} size={22} />}
                        <select
                          aria-label="เลือกวอลเล็ท"
                          value={r.walletId || ''}
                          onChange={(e) => updateRow(r.uid, { walletId: e.target.value })}
                          style={{
                            flex: 1,
                            minHeight: 34,
                            borderRadius: 9,
                            background: 'var(--bg-2)',
                            color: 'var(--text)',
                            border: '1px solid var(--line-2)',
                            padding: '0 6px',
                            fontSize: 12.5,
                          }}
                        >
                          {activeWallets.map((aw) => (
                            <option key={aw.id} value={aw.id}>
                              {aw.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {r.type === 'transfer' ? (
                        <div className="row" style={{ gap: 5, flex: 1, minWidth: 125 }}>
                          <PngIcon name="arrow-right-gold" size={13} />
                          {toW && <WalletLogo code={toW.providerCode} size={22} />}
                          <select
                            aria-label="วอลเล็ทปลายทาง"
                            value={r.toWalletId || ''}
                            onChange={(e) => updateRow(r.uid, { toWalletId: e.target.value })}
                            style={{
                              flex: 1,
                              minHeight: 34,
                              borderRadius: 9,
                              background: 'var(--bg-2)',
                              color: 'var(--text)',
                              border: '1px solid var(--line-2)',
                              padding: '0 6px',
                              fontSize: 12.5,
                            }}
                          >
                            {activeWallets
                              .filter((aw) => aw.id !== r.walletId)
                              .map((aw) => (
                                <option key={aw.id} value={aw.id}>
                                  {aw.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      ) : (
                        <div className="row" style={{ gap: 5, flex: 1, minWidth: 135 }}>
                          {merch ? (
                            <MerchantLogo code={merch.code} size={22} rounded={6} />
                          ) : (
                            cat && <CategoryIcon cat={cat} size={22} />
                          )}
                          <select
                            aria-label="เลือกหมวดหมู่"
                            value={r.categoryId || ''}
                            onChange={(e) => updateRow(r.uid, { categoryId: e.target.value })}
                            style={{
                              flex: 1,
                              minHeight: 34,
                              borderRadius: 9,
                              background: 'var(--bg-2)',
                              color: 'var(--text)',
                              border: '1px solid var(--line-2)',
                              padding: '0 6px',
                              fontSize: 12.5,
                            }}
                          >
                            {expCats.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Metadata badges: QR Reference & Counterparty Memory */}
                    {(r.reference || r.matchedMemory) && (
                      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                        {r.reference && (
                          <span className="label-xs num row" style={{ fontSize: 11, gap: 4 }}>
                            {r.qrDetected && <PngIcon name="check" size={12} />}
                            {r.qrDetected ? 'Mini-QR ' : ''}#{r.reference.slice(0, 22)}
                          </span>
                        )}
                        {r.matchedMemory && (
                          <span
                            className="label-xs"
                            style={{
                              fontSize: 11,
                              color: 'var(--gold)',
                              background: 'rgba(228,201,139,0.1)',
                              padding: '1px 6px',
                              borderRadius: 5,
                            }}
                          >
                            จำหมวดผู้รับประจำอัตโนมัติ
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Sticky Confirm Save All Button */}
        {rows.length > 0 && (
          <div style={{ position: 'sticky', bottom: 0, paddingTop: 8, background: 'linear-gradient(180deg, transparent, var(--bg-1) 24%)' }}>
            <button
              type="button"
              id="btn-save-batch"
              className="btn-gold"
              disabled={readyItems.length === 0 || saving || scanning}
              onClick={handleSaveAll}
            >
              <PngIcon name="plus-dark" size={19} />
              {saving
                ? `กำลังบันทึก ${readyItems.length} รายการ…`
                : `บันทึกทั้งหมด ${readyItems.length} รายการ (${fmtTHB(readyTotalThb)})`}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
