import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { txTHB } from '../lib/calc';
import { fmtCurrency, fmtTHB, shortDate, yearOf } from '../lib/format';
import { resolveTxMerchant } from '../lib/merchants';
import { sfx } from '../lib/soundFx';
import { CategoryIcon, Sheet, PngIcon, useUi } from './ui';

/**
 * NameThatUI Sortable Data Table (https://namethatui.com/web/data-table)
 * - Semantic HTML <table> with <thead>, <th scope="col" aria-sort="...">, <tbody>
 * - Sorts the ENTIRE filtered dataset numerically/chronologically (never string-sorting numbers)
 * - Select-all checkbox with true JS `HTMLInputElement.indeterminate` state
 * - Selected rows carry `aria-selected="true"` + pale accent tint
 * - CSS Zebra stripes via `tbody tr:nth-child(even)`
 * - Right-aligned `tabular-nums` amount column + draggable column resize handles
 * - Bulk Action Bar (Bulk Re-categorize, Export Selected CSV, Bulk Move to Trash)
 */
export default function DataTableView({ rows = [], fxMap, hide = false, yearFormat = 'BE', onOpenTx }) {
  const { categories, wallets, saveTransaction, deleteTransaction } = useStore();
  const { confirm, toast } = useUi();

  const [sortCol, setSortCol] = useState('date'); // 'date' | 'title' | 'category' | 'amount'
  const [sortDir, setSortDir] = useState('descending'); // 'ascending' | 'descending'
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkCatSheet, setBulkCatSheet] = useState(false);
  const [colWidths, setColWidths] = useState({
    date: 52,
    title: 108,
    category: 68,
    amount: 110,
  });

  const selectAllRef = useRef(null);

  // Prune selection if filtered dataset changes
  useEffect(() => {
    const validSet = new Set(rows.map((r) => r.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set();
      for (const id of prev) {
        if (validSet.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [rows]);

  const enriched = useMemo(() => {
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const wMap = new Map(wallets.map((w) => [w.id, w]));

    return rows.map((tx) => {
      const isTransfer = tx.type === 'transfer';
      const cat = catMap.get(tx.categoryId);
      const wallet = wMap.get(tx.walletId);
      const toWallet = tx.toWalletId ? wMap.get(tx.toWalletId) : null;
      const merchant = resolveTxMerchant(tx);
      const title = isTransfer
        ? `${wallet?.name || 'ต้นทาง'} → ${toWallet?.name || 'ปลายทาง'}`
        : tx.note || merchant?.name || cat?.name || 'ไม่ระบุ';
      const catLabel = isTransfer ? 'โอนเงิน' : cat?.name || 'ไม่ระบุ';
      const walletLabel = wallet?.name || '—';
      const signedThb =
        tx.type === 'income' ? txTHB(tx, fxMap) : tx.type === 'expense' ? -txTHB(tx, fxMap) : txTHB(tx, fxMap);
      const ts = new Date(tx.date).getTime() || 0;

      return {
        tx,
        id: tx.id,
        ts,
        title,
        catLabel,
        walletLabel,
        signedThb,
        absThb: Math.abs(signedThb),
      };
    });
  }, [rows, categories, wallets, fxMap]);

  const sortedRows = useMemo(() => {
    const dir = sortDir === 'ascending' ? 1 : -1;
    return [...enriched].sort((a, b) => {
      if (sortCol === 'date') {
        if (a.ts !== b.ts) return (a.ts - b.ts) * dir;
        return String(a.id).localeCompare(String(b.id));
      }
      if (sortCol === 'amount') {
        if (a.signedThb !== b.signedThb) return (a.signedThb - b.signedThb) * dir;
        return (b.ts - a.ts);
      }
      if (sortCol === 'title') {
        return a.title.localeCompare(b.title, 'th') * dir;
      }
      if (sortCol === 'category') {
        return a.catLabel.localeCompare(b.catLabel, 'th') * dir;
      }
      return 0;
    });
  }, [enriched, sortCol, sortDir]);

  const allSelected = sortedRows.length > 0 && selectedIds.size === sortedRows.length;
  const someSelected = selectedIds.size > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected, allSelected]);

  const toggleSort = (col) => {
    sfx.tap();
    if (sortCol === col) {
      setSortDir((d) => (d === 'descending' ? 'ascending' : 'descending'));
    } else {
      setSortCol(col);
      setSortDir(col === 'title' || col === 'category' ? 'ascending' : 'descending');
    }
  };

  const toggleAll = () => {
    sfx.tap();
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(sortedRows.map((r) => r.id)));
  };

  const toggleOne = (id) => {
    sfx.tap();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startResize = (colKey, e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colWidths[colKey];
    const onMove = (ev) => {
      const delta = ev.clientX - startX;
      setColWidths((prev) => ({
        ...prev,
        [colKey]: Math.max(64, Math.min(280, startW + delta)),
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const exportSelectedCsv = () => {
    const picked = sortedRows.filter((r) => selectedIds.has(r.id));
    if (!picked.length) return;
    const header = ['วันที่', 'ประเภท', 'รายการ', 'หมวดหมู่', 'บัญชี', 'จำนวนเงิน', 'สกุลเงิน', 'เทียบเท่าบาท (THB)'];
    const lines = [
      header.join(','),
      ...picked.map((r) =>
        [
          `"${r.tx.date}"`,
          `"${r.tx.type}"`,
          `"${String(r.title).replace(/"/g, '""')}"`,
          `"${String(r.catLabel).replace(/"/g, '""')}"`,
          `"${String(r.walletLabel).replace(/"/g, '""')}"`,
          r.tx.amount,
          r.tx.currency || 'THB',
          r.absThb.toFixed(2),
        ].join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ce-selected-${picked.length}-tx.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`ส่งออก CSV เฉพาะที่เลือก (${picked.length} รายการ) แล้ว`);
  };

  const handleBulkDelete = async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    const ok = await confirm({
      title: `ย้าย ${ids.length} รายการไปถังขยะ?`,
      message: 'รายการที่เลือกทั้งหมดจะย้ายไปถังขยะ สามารถกู้คืนได้ทุกเมื่อในหน้าเมนู',
      okText: `ลบ ${ids.length} รายการ`,
      danger: true,
    });
    if (!ok) return;
    for (const id of ids) {
      await deleteTransaction(id);
    }
    setSelectedIds(new Set());
    toast(`ย้าย ${ids.length} รายการไปถังขยะแล้ว`);
  };

  const handleBulkCategory = async (catId) => {
    const picked = sortedRows.filter((r) => selectedIds.has(r.id) && r.tx.type !== 'transfer');
    for (const r of picked) {
      await saveTransaction({ ...r.tx, categoryId: catId });
    }
    setBulkCatSheet(false);
    setSelectedIds(new Set());
    toast(`อัปเดตหมวดหมู่ ${picked.length} รายการแล้ว`);
  };

  const selectedSumThb = useMemo(() => {
    let s = 0;
    for (const r of sortedRows) {
      if (selectedIds.has(r.id)) s += r.signedThb;
    }
    return s;
  }, [sortedRows, selectedIds]);

  const ariaSortFor = (col) => (sortCol === col ? sortDir : undefined);
  const arrowFor = (col) => {
    if (sortCol !== col) return '↕';
    return sortDir === 'ascending' ? '↑' : '↓';
  };

  return (
    <section className="nt-table-card">
      {selectedIds.size > 0 && (
        <div className="nt-bulk-bar" role="region" aria-label="คำสั่งจัดการรายการที่เลือก">
          <div className="col" style={{ gap: 0 }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--accent)' }}>
              เลือกแล้ว {selectedIds.size} รายการ
            </span>
            <span className="label-xs num">
              ยอดสุทธิที่เลือก: {hide ? '••••' : `${selectedSumThb >= 0 ? '+' : '-'}${fmtTHB(Math.abs(selectedSumThb))}`}
            </span>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-bulk-cat"
              className="btn-ghost"
              style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
              onClick={() => setBulkCatSheet(true)}
            >
              เปลี่ยนหมวด
            </button>
            <button
              type="button"
              id="btn-bulk-csv"
              className="btn-ghost"
              style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
              onClick={exportSelectedCsv}
            >
              CSV
            </button>
            <button
              type="button"
              id="btn-bulk-del"
              className="btn-ghost"
              style={{ minHeight: 32, padding: '0 10px', fontSize: 12, color: 'var(--expense)' }}
              onClick={handleBulkDelete}
            >
              ลบ ({selectedIds.size})
            </button>
          </div>
        </div>
      )}

      <div className="nt-table-scroll">
        <table className="nt-table" aria-label="ตารางรายการธุรกรรมจัดเรียงได้">
          <thead>
            <tr>
              <th scope="col" className="col-check">
                <input
                  ref={selectAllRef}
                  id="nt-table-select-all"
                  type="checkbox"
                  className="nt-check"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="เลือกทุกรายการ"
                />
              </th>
              <th scope="col" aria-sort={ariaSortFor('date')} style={{ width: colWidths.date }}>
                <button type="button" id="th-sort-date" className="nt-th-sort" onClick={() => toggleSort('date')}>
                  <span>วันที่</span>
                  <span className="nt-sort-arrow" aria-hidden="true">{arrowFor('date')}</span>
                </button>
                <span className="nt-col-resizer" onPointerDown={(e) => startResize('date', e)} aria-hidden="true" />
              </th>
              <th scope="col" aria-sort={ariaSortFor('title')} style={{ width: colWidths.title }}>
                <button type="button" id="th-sort-title" className="nt-th-sort" onClick={() => toggleSort('title')}>
                  <span>รายการ</span>
                  <span className="nt-sort-arrow" aria-hidden="true">{arrowFor('title')}</span>
                </button>
                <span className="nt-col-resizer" onPointerDown={(e) => startResize('title', e)} aria-hidden="true" />
              </th>
              <th scope="col" aria-sort={ariaSortFor('category')} style={{ width: colWidths.category }}>
                <button type="button" id="th-sort-category" className="nt-th-sort" onClick={() => toggleSort('category')}>
                  <span>หมวด/บัญชี</span>
                  <span className="nt-sort-arrow" aria-hidden="true">{arrowFor('category')}</span>
                </button>
                <span className="nt-col-resizer" onPointerDown={(e) => startResize('category', e)} aria-hidden="true" />
              </th>
              <th scope="col" aria-sort={ariaSortFor('amount')} style={{ width: colWidths.amount }}>
                <button type="button" id="th-sort-amount" className="nt-th-sort right" onClick={() => toggleSort('amount')}>
                  <span>ยอดเงิน</span>
                  <span className="nt-sort-arrow" aria-hidden="true">{arrowFor('amount')}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((r) => {
              const isSelected = selectedIds.has(r.id);
              const dt = new Date(r.tx.date);
              const dateText = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
              const signPrefix = r.tx.type === 'income' ? '+' : r.tx.type === 'expense' ? '-' : '';
              return (
                <tr key={r.id} aria-selected={isSelected ? 'true' : 'false'}>
                  <td className="col-check">
                    <input
                      type="checkbox"
                      className="nt-check"
                      checked={isSelected}
                      onChange={() => toggleOne(r.id)}
                      aria-label={`เลือกรายการ ${r.title}`}
                    />
                  </td>
                  <td
                    className="num label-xs"
                    style={{ cursor: 'pointer', fontSize: 12 }}
                    onClick={() => onOpenTx?.(r.tx)}
                    title={shortDate(r.tx.date, yearFormat)}
                  >
                    {dateText}
                  </td>
                  <td
                    style={{ cursor: 'pointer', fontWeight: 500 }}
                    onClick={() => onOpenTx?.(r.tx)}
                    title={r.title}
                  >
                    {r.title}
                  </td>
                  <td
                    className="label-xs"
                    style={{ cursor: 'pointer', fontSize: 12 }}
                    onClick={() => onOpenTx?.(r.tx)}
                    title={`${r.catLabel} · ${r.walletLabel}`}
                  >
                    {r.catLabel}
                  </td>
                  <td
                    className={`col-num ${r.tx.type}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onOpenTx?.(r.tx)}
                  >
                    {hide ? '••••' : `${signPrefix}${fmtCurrency(r.tx.amount, r.tx.currency)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {bulkCatSheet && (
        <Sheet title="เปลี่ยนหมวดหมู่รายการที่เลือก" onClose={() => setBulkCatSheet(false)}>
          <div className="list">
            {categories
              .filter((c) => !c.deletedAt)
              .map((c) => (
                <button key={c.id} type="button" className="item" onClick={() => handleBulkCategory(c.id)}>
                  <CategoryIcon cat={c} />
                  <div className="col grow" style={{ gap: 0 }}>
                    <span>{c.name}</span>
                    <span className="label-xs">{c.type === 'income' ? 'รายรับ' : 'รายจ่าย'}</span>
                  </div>
                  <PngIcon name="chevron-right" size={18} />
                </button>
              ))}
          </div>
        </Sheet>
      )}
    </section>
  );
}
