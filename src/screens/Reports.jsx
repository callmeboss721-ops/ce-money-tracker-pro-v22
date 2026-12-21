import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { PngIcon, useUi } from '../components/ui';
import { buildWeeklyReport, reportToText } from '../lib/weeklyReport';
import { fmtTHB } from '../lib/format';
import { apiJson } from '../lib/api';

export default function Reports() {
  const { activeTx, categories, settings, updateSettings, fxMap, botConfigured } = useStore();
  const { toast } = useUi();
  const [offset, setOffset] = useState(0);

  const report = useMemo(
    () => buildWeeklyReport({ transactions: activeTx, categories, offset, fxMap, yearFormat: settings?.yearFormat }),
    [activeTx, categories, offset, fxMap, settings?.yearFormat],
  );
  const text = useMemo(() => reportToText(report), [report]);

  const markSent = () => updateSettings({ lastWeeklyReportSent: report.key });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      await markSent();
      toast('คัดลอกสรุปแล้ว');
    } catch {
      toast('คัดลอกไม่สำเร็จ');
    }
  };

  const shareTelegram = () => {
    markSent();
    window.open(
      `https://t.me/share/url?url=${encodeURIComponent('https://ce-money-tracker-pro.vercel.app')}&text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener',
    );
  };

  const shareLine = () => {
    markSent();
    window.open(`https://social-plugins.line.me/lineit/share?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const sendToBot = async () => {
    try {
      const res = await apiJson('/api/reports/send', { method: 'POST', body: { text } });
      if (res?.ok) {
        await markSent();
        toast('ส่งเข้า Telegram แล้ว');
      } else {
        toast(res?.error || 'ส่งไม่สำเร็จ');
      }
    } catch (err) {
      toast(err?.message || 'ส่งไม่สำเร็จ');
    }
  };

  return (
    <main className="c-screen">
      <header className="c-top">
        <div className="col" style={{ gap: 2 }}>
          <h1 className="c-title">รายงาน</h1>
          <p className="c-sub">สรุปอัตโนมัติทุกสัปดาห์</p>
        </div>
      </header>

      <div className="between" style={{ gap: 8 }}>
        <button type="button" className="c-icon-btn" onClick={() => setOffset(offset - 1)} aria-label="สัปดาห์ก่อน">
          <PngIcon name="chevron-left" size={17} />
        </button>
        <div className="col" style={{ gap: 0, alignItems: 'center' }}>
          <span className="c-row-title">{report.label}</span>
          <span className="c-row-sub">{offset === 0 ? 'สัปดาห์นี้' : offset === -1 ? 'สัปดาห์ที่แล้ว' : 'ย้อนหลัง'}</span>
        </div>
        <button
          type="button"
          className="c-icon-btn"
          onClick={() => setOffset(offset + 1)}
          disabled={offset >= 0}
          style={offset >= 0 ? { opacity: 0.4 } : undefined}
          aria-label="สัปดาห์ถัดไป"
        >
          <PngIcon name="chevron-right" size={17} />
        </button>
      </div>

      <section className="c-card">
        <div className="c-split" style={{ gap: 14 }}>
          <div className="col" style={{ gap: 2 }}>
            <span className="c-label">รายรับ</span>
            <span className="c-amount-sm" style={{ color: 'var(--income)' }}>{fmtTHB(report.income)}</span>
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="c-label">รายจ่าย</span>
            <span className="c-amount-sm" style={{ color: 'var(--expense)' }}>{fmtTHB(report.expense)}</span>
          </div>
        </div>
        <div className="between" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line-2)' }}>
          <span className="c-label">คงเหลือ</span>
          <span className="c-amount-sm">{report.net >= 0 ? '+' : '−'}{fmtTHB(report.net)}</span>
        </div>
      </section>

      {report.topCategories.length > 0 && (
        <section className="c-section">
          <div className="c-section-head">
            <h2>ใช้จ่ายมากสุด</h2>
            <span className="c-pill">{report.count} รายการ</span>
          </div>
          <div className="c-group" style={{ paddingTop: 12, paddingBottom: 12 }}>
            {report.topCategories.slice(0, 5).map((c) => (
              <div key={c.id} style={{ padding: '9px 0' }}>
                <div className="between" style={{ marginBottom: 6 }}>
                  <span className="c-row-title">{c.name}</span>
                  <span className="c-num">{fmtTHB(c.value)}</span>
                </div>
                <div className="c-progress">
                  <i style={{ width: `${Math.max(4, c.pct)}%`, background: c.color }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="c-section">
        <div className="c-section-head">
          <h2>ข้อความสรุป</h2>
        </div>
        <pre className="c-report">{text}</pre>
      </section>

      <section className="c-section">
        <div className="c-split">
          <button type="button" className="c-btn c-btn-primary" onClick={shareLine}>
            ส่งเข้า LINE
          </button>
          <button type="button" className="c-btn c-btn-soft" onClick={shareTelegram}>
            ส่งเข้า Telegram
          </button>
        </div>
        <div className="c-split">
          <button type="button" className="c-btn c-btn-line c-btn-sm" style={{ width: '100%' }} onClick={copy}>
            คัดลอก
          </button>
          {botConfigured ? (
            <button type="button" className="c-btn c-btn-line c-btn-sm" style={{ width: '100%' }} onClick={sendToBot}>
              ส่งเข้า Telegram ทันที
            </button>
          ) : (
            <span className="c-sub" style={{ alignSelf: 'center', textAlign: 'center' }}>ผูกบอทเพื่อส่งอัตโนมัติ</span>
          )}
        </div>
      </section>
    </main>
  );
}
