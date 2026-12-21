import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { Sheet, PngIcon, useUi } from './ui';
import { makeAutoRule } from '../lib/autoRules';

/** Keyword → category rules applied while typing a note. */
export default function AutoRulesSheet({ onClose }) {
  const { settings, updateSettings, categories } = useStore();
  const { toast } = useUi();
  const rules = Array.isArray(settings?.autoRules) ? settings.autoRules : [];
  const cats = useMemo(() => (categories || []).filter((c) => !c.deletedAt), [categories]);
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState(cats[0]?.id || '');
  const [type, setType] = useState('expense');

  const add = async () => {
    const kw = keyword.trim();
    if (!kw) {
      toast('พิมพ์คำที่ต้องการจับก่อน');
      return;
    }
    if (!categoryId) {
      toast('เลือกหมวดหมู่ก่อน');
      return;
    }
    await updateSettings({ autoRules: [...rules, makeAutoRule({ keyword: kw, categoryId, type })] });
    setKeyword('');
    toast(`เพิ่มกฎ "${kw}" แล้ว`);
  };

  const remove = async (id) => {
    await updateSettings({ autoRules: rules.filter((r) => r.id !== id) });
  };

  const typeCats = cats.filter((c) => type === 'any' || c.type === type);

  return (
    <Sheet title="กฎอัตโนมัติ" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <p className="c-sub" style={{ margin: 0 }}>
          พิมพ์คำในช่องโน้ต แล้วหมวดจะถูกเลือกให้เอง
        </p>

        <div className="stack" style={{ gap: 8 }}>
          <div className="c-split">
            {[
              { id: 'expense', label: 'รายจ่าย' },
              { id: 'income', label: 'รายรับ' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`c-btn c-btn-sm ${type === t.id ? 'c-btn-primary' : 'c-btn-soft'}`}
                onClick={() => {
                  setType(t.id);
                  setCategoryId('');
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            id="rule-keyword"
            className="c-input"
            placeholder="คำที่จับ เช่น กาแฟ"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            aria-label="คำที่จับ"
          />
          <select className="c-input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="หมวดหมู่">
            <option value="">เลือกหมวดหมู่</option>
            {typeCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" className="c-btn c-btn-primary" onClick={add}>
            เพิ่มกฎ
          </button>
        </div>

        <div className="c-section">
          <div className="c-section-head">
            <h2>กฎที่ใช้อยู่</h2>
            <span className="c-pill">{rules.length}</span>
          </div>
          {rules.length === 0 ? (
            <div className="c-empty">ยังไม่มีกฎ — ใช้การเดาจากคำพื้นฐานให้อยู่แล้ว</div>
          ) : (
            <div className="c-group">
              {rules.map((r) => {
                const cat = cats.find((c) => c.id === r.categoryId);
                return (
                  <div key={r.id} className="c-row">
                    <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                      <span className="truncate c-row-title">{r.keyword}</span>
                      <span className="c-row-sub">{cat?.name || 'หมวดที่ถูกลบ'} · {r.type === 'income' ? 'รายรับ' : r.type === 'expense' ? 'รายจ่าย' : 'ทั้งสอง'}</span>
                    </div>
                    <button type="button" className="c-icon-btn" onClick={() => remove(r.id)} aria-label={`ลบกฎ ${r.keyword}`}>
                      <PngIcon name="trash" size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
