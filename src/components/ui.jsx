import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { logoUrl, ceBrandUrl, findProvider } from '../lib/logos';
import { findMerchant, resolveTxMerchant } from '../lib/merchants';
import { uiAssetUrl, pngBadgeUrl, pngGlyphUrl, UI_ASSETS } from '../lib/uiAssets';
import { fmtCurrency, fmtTHB, maskLast4, HIDDEN } from '../lib/format';
import { ICON_MAP } from '../lib/iconSet';
import { useStore } from '../lib/store';

export const ICON_SIZE = 20;
export const STROKE = 1.75;

/** 3D Sculpted Metallic & Pearl-Chrome PNG Glyph (`public/assets/ui/png/glyph/*.png`). */
export function PngIcon({ name, size = ICON_SIZE, className = '', style, alt = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [name]);
  const src = pngGlyphUrl(name || 'ellipsis');
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        width={size}
        height={size}
        aria-hidden={alt ? undefined : 'true'}
        draggable={false}
        onError={() => setFailed(true)}
        className={`png-ic ${className}`.trim()}
        style={{ width: size, height: size, ...style }}
      />
    );
  }
  const FallbackCmp = ICON_MAP[name] || ICON_MAP.ellipsis;
  return <FallbackCmp size={size} strokeWidth={STROKE} aria-hidden="true" className={className} style={style} />;
}

/** 3D Frosted Obsidian-Glass & Titanium Squircle PNG Medallion (`public/assets/ui/png/badge/*.png`). */
export function PngBadge({ name, size = 42, className = '', style, alt = '' }) {
  const src = pngBadgeUrl(name);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      aria-hidden={alt ? undefined : 'true'}
      draggable={false}
      className={`png-badge ${className}`.trim()}
      style={{ width: size, height: size, ...style }}
    />
  );
}

/** Category / Habit / Picker Icon — renders 3D sculpted PNG glyph by kebab-case name. */
export function Icon({ name, size = ICON_SIZE, className = '', style }) {
  return <PngIcon name={name} size={size} className={className} style={style} />;
}

export function BrandMark({ size = 44, rounded = 14 }) {
  const [failed, setFailed] = useState(false);
  const src = ceBrandUrl();
  if (!src || failed) {
    return (
      <span
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          display: 'grid',
          placeItems: 'center',
          background: 'linear-gradient(135deg, rgba(242,213,122,0.22), rgba(212,175,55,0.08))',
          border: '1px solid var(--line)',
          color: 'var(--gold)',
          fontWeight: 800,
          fontSize: Math.round(size * 0.36),
          flexShrink: 0,
        }}
      >
        CE
      </span>
    );
  }
  return (
    <img
      src={src}
      alt="CE"
      width={size}
      height={size}
      draggable={false}
      onError={() => setFailed(true)}
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        objectFit: 'cover',
        flexShrink: 0,
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
      }}
    />
  );
}

/** Pure optical specular rim beam & volumetric caustics for Hero card. */
export function HeroCaustics() {
  const spec = uiAssetUrl(UI_ASSETS.specularArc);
  return (
    <div className="hero-caustics" aria-hidden="true">
      {spec && <img className="spec-rim" src={spec} alt="" />}
    </div>
  );
}

/** Futuristic 3D PNG Medallion Empty State — zero fake/random stock photos. */
export function EmptyVisual({ kind = 'ledger', title, subtitle, compact = false, children }) {
  const badgeName =
    kind === 'budget'
      ? 'menu-reports'
      : kind === 'shield'
        ? 'menu-security'
        : 'act-life';
  return (
    <div className={`empty-3d ${compact ? 'compact' : ''}`}>
      <PngBadge name={badgeName} size={compact ? 48 : 58} className="empty-float-badge" />
      {title && <span style={{ fontWeight: 600, fontSize: 15, color: 'var(--text)' }}>{title}</span>}
      {subtitle && <span className="label-xs" style={{ maxWidth: 280, lineHeight: 1.48 }}>{subtitle}</span>}
      {children}
    </div>
  );
}

/** 2026 Executive Metallic Wallet Card (Apple Card × Mercury × Revolut Ultra). */
export function ExecutiveWalletCard({ wallet, balance, balanceThb, hide, onClick }) {
  const chipSrc = uiAssetUrl(UI_ASSETS.emvChip);
  const nfcSrc = uiAssetUrl(UI_ASSETS.contactless);
  const guilSrc = uiAssetUrl(UI_ASSETS.guilloche);
  const cur = wallet.currency || 'THB';
  return (
    <button type="button" className="exec-card" onClick={onClick}>
      {guilSrc && <img className="guilloche" src={guilSrc} alt="" aria-hidden="true" />}
      <div className="between" style={{ width: '100%', alignItems: 'center' }}>
        <div className="row" style={{ gap: 9, minWidth: 0 }}>
          <WalletLogo code={wallet.providerCode} size={34} />
          <div className="col" style={{ gap: 0, minWidth: 0 }}>
            <span className="truncate" style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>{wallet.name}</span>
            <span className="label-xs num" style={{ fontSize: 11.5 }}>
              {cur}{wallet.last4 ? ` · ${maskLast4(wallet.last4)}` : ' · ACTIVE'}
            </span>
          </div>
        </div>
        {chipSrc && <img className="exec-chip" src={chipSrc} alt="" aria-hidden="true" />}
      </div>

      <div className="between" style={{ width: '100%', alignItems: 'flex-end', marginTop: 14 }}>
        <div className="col" style={{ gap: 1 }}>
          <span className="label-xs" style={{ fontSize: 11 }}>ยอดคงเหลือ</span>
          <span className="num-md" style={{ fontSize: 17.5, fontWeight: 800, color: balance < 0 ? 'var(--expense)' : 'var(--text)' }}>
            {hide ? HIDDEN : fmtCurrency(balance, cur)}
          </span>
          {cur === 'USDT' && !hide && (
            <span className="label-xs num" style={{ fontSize: 11 }}>≈ {fmtTHB(balanceThb)}</span>
          )}
        </div>
        {nfcSrc && <img className="exec-nfc" src={nfcSrc} alt="" aria-hidden="true" />}
      </div>
    </button>
  );
}

export function TitaniumCrest({ size = 24 }) {
  const src = uiAssetUrl(UI_ASSETS.titaniumBadge);
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }}
    />
  );
}

const GROUP_GLYPH = { bank: 'landmark', ewallet: 'smartphone', crypto: 'coins', cash: 'wallet' };
const PAD_MARK_BG = { BITKUB: '#ffffff', BITTAZA: '#0c121b' };

export function WalletLogo({ code, mini = false, size }) {
  const p = findProvider(code);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [code]);
  const url = p?.file ? logoUrl(p.file) : null;
  const dimStyle = size ? { width: size, height: size } : undefined;
  const padBg = PAD_MARK_BG[code];

  let inner;
  if (url && !failed) {
    inner = (
      <div
        className={`logo-box ${padBg ? 'pad-mark' : ''}`}
        style={dimStyle || padBg ? { ...dimStyle, ...(padBg ? { background: padBg } : null) } : undefined}
      >
        <img src={url} alt={p.en} loading="lazy" onError={() => setFailed(true)} />
      </div>
    );
  } else if (mini || size || (p && !p.file)) {
    const icName = p?.icon || GROUP_GLYPH[p?.group] || 'wallet';
    const icSz = mini ? 12 : size ? Math.round(size * 0.58) : 22;
    inner = (
      <div className="logo-fallback" aria-label={p?.th || code} style={dimStyle}>
        <PngIcon name={icName} size={icSz} />
      </div>
    );
  } else {
    inner = (
      <div className="logo-fallback" aria-label={p?.th || code} style={{ ...dimStyle, fontSize: (code || '').length > 6 ? 8.5 : 10.5 }}>
        {code}
      </div>
    );
  }
  return mini ? <span className="mini-logo">{inner}</span> : inner;
}

/** 100% Genuine Official Merchant / Brand Logo (`public/assets/logos/merchants/*` or provider). */
export function MerchantLogo({ code, size = 42, rounded = 12 }) {
  const m = findMerchant(code);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [code]);
  if (!m?.url || failed) return null;
  const padBg = PAD_MARK_BG[m.code];
  return (
    <span
      className={`merchant-box ${padBg ? 'pad-mark' : ''}`}
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        ...(padBg ? { background: padBg } : null),
      }}
    >
      <img src={m.url} alt={m.name} loading="lazy" onError={() => setFailed(true)} />
    </span>
  );
}

export function CategoryIcon({ cat, transfer, walletCode, size = 40 }) {
  const style = { width: size, height: size, background: transfer ? undefined : cat?.color || '#7A8497' };
  const icSz = Math.round(size * 0.56);
  return (
    <span className={`cat-ic ${transfer ? 'repeat' : ''}`} style={style}>
      {transfer ? <PngIcon name="repeat" size={icSz} /> : <PngIcon name={cat?.icon || 'ellipsis'} size={icSz} />}
      {walletCode && <WalletLogo code={walletCode} mini />}
    </span>
  );
}

// Persistent session cache for real transaction photos/slips so scrolling never flickers
const slipThumbCache = new Map();

export function invalidateSlipThumb(slipId) {
  if (slipId) slipThumbCache.delete(slipId);
}

/**
 * Real Transaction Visual (`TxRealAvatar`) — STRICT "ภาพของจริงของรายการนั้น ห้ามใช้ภาพมั่ว"
 */
export function TxRealAvatar({ tx, size = 44, interactivePhoto = false }) {
  const { categories, wallets, getSlipUrl } = useStore();
  const { openSlip } = useUi();
  const [photoUrl, setPhotoUrl] = useState(() => (tx?.slipId ? slipThumbCache.get(tx.slipId) || null : null));
  const [mFailed, setMFailed] = useState(false);

  useEffect(() => {
    setMFailed(false);
  }, [tx?.merchantCode, tx?.note]);

  useEffect(() => {
    let alive = true;
    if (!tx?.slipId) {
      setPhotoUrl(null);
      return;
    }
    if (slipThumbCache.has(tx.slipId)) {
      setPhotoUrl(slipThumbCache.get(tx.slipId));
      return;
    }
    getSlipUrl(tx.slipId)
      .then((u) => {
        if (!alive || !u) return;
        slipThumbCache.set(tx.slipId, u);
        setPhotoUrl(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tx?.slipId, getSlipUrl]);

  if (!tx) return null;
  const isTransfer = tx.type === 'transfer';
  const cat = categories.find((c) => c.id === tx.categoryId);
  const wallet = wallets.find((w) => w.id === tx.walletId);
  const toWallet = tx.toWalletId ? wallets.find((w) => w.id === tx.toWalletId) : null;

  // 1. Real attached photo / slip of THIS transaction
  if (tx.slipId && photoUrl) {
    const rounded = Math.round(size * 0.28);
    const inner = (
      <span className="tx-real-wrap" style={{ width: size, height: size }}>
        <img
          src={photoUrl}
          alt={tx.note || cat?.name || 'รูปจริงของรายการ'}
          className="tx-real-photo"
          style={{ width: size, height: size, borderRadius: rounded }}
        />
        {wallet?.providerCode && <WalletLogo code={wallet.providerCode} mini />}
      </span>
    );
    if (interactivePhoto) {
      return (
        <button
          type="button"
          style={{ padding: 0, flexShrink: 0 }}
          onClick={(e) => {
            e.stopPropagation();
            openSlip({
              src: photoUrl,
              slipId: tx.slipId,
              caption: `${tx.note || cat?.name || 'รายการ'} · ${fmtCurrency(tx.amount, tx.currency)}`,
            });
          }}
          aria-label="แตะดูรูปจริงเต็มจอ"
        >
          {inner}
        </button>
      );
    }
    return inner;
  }

  // 2. Real Transfer Pair: From Official Wallet Logo -> To Official Wallet Logo
  if (isTransfer) {
    const subSz = Math.round(size * 0.66);
    return (
      <span className="tx-transfer-pair" style={{ width: size, height: size }} aria-label="โอนระหว่างวอลเล็ท">
        <span className="from-w">
          <WalletLogo code={wallet?.providerCode || 'CASH'} size={subSz} />
        </span>
        <span className="to-w">
          <WalletLogo code={toWallet?.providerCode || 'CASH'} size={subSz} />
        </span>
        <span className="arr-w" aria-hidden="true">
          <PngIcon name="arrow-right" size={10} />
        </span>
      </span>
    );
  }

  // 3. Real Official Merchant / Brand / Biller Logo
  const merchant = resolveTxMerchant(tx);
  if (merchant?.url && !mFailed) {
    const rounded = Math.round(size * 0.28);
    const padBg = PAD_MARK_BG[merchant.code];
    return (
      <span className="tx-real-wrap" style={{ width: size, height: size }}>
        <span
          className={`merchant-box ${padBg ? 'pad-mark' : ''}`}
          style={{ width: size, height: size, borderRadius: rounded, ...(padBg ? { background: padBg } : null) }}
        >
          <img src={merchant.url} alt={merchant.name} loading="lazy" onError={() => setMFailed(true)} />
        </span>
        {wallet?.providerCode && <WalletLogo code={wallet.providerCode} mini />}
      </span>
    );
  }

  // 4. Real Paying Bank / E-Wallet / Crypto Official Logo (with mini category indicator), or CategoryIcon for plain cash
  const prov = findProvider(wallet?.providerCode);
  if (prov?.file) {
    const miniSz = Math.max(17, Math.round(size * 0.41));
    return (
      <span className="tx-real-wrap" style={{ width: size, height: size }}>
        <WalletLogo code={wallet.providerCode} size={size} />
        <span
          className="mini-cat-dot"
          style={{ width: miniSz, height: miniSz, background: cat?.color || '#7A8497' }}
          title={cat?.name || ''}
        >
          <PngIcon name={cat?.icon || 'ellipsis'} size={Math.round(miniSz * 0.62)} />
        </span>
      </span>
    );
  }

  return <CategoryIcon cat={cat} transfer={false} size={size} />;
}

let sheetSeq = 60;

export function Sheet({ title, onClose, children, full = false, left, right }) {
  const [zBase] = useState(() => {
    sheetSeq += 2;
    return sheetSeq;
  });
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    const tg = window.Telegram?.WebApp;
    const bb = tg?.BackButton;
    if (bb && tg.initData) {
      bb.show();
      bb.onClick(onClose);
      return () => {
        window.removeEventListener('keydown', onKey);
        bb.offClick(onClose);
        bb.hide();
      };
    }
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <>
      <div className="backdrop" style={{ zIndex: zBase }} onClick={onClose} />
      <section className={`sheet ${full ? 'full' : ''}`} style={{ zIndex: zBase + 1 }} role="dialog" aria-modal="true" aria-label={title}>
        {!full && <div className="sheet-grip" />}
        <header className="sheet-head" style={full ? { paddingTop: 12 } : undefined}>
          {left || (
            <button className="icon-btn plain" onClick={onClose} aria-label="ปิด">
              <PngIcon name={full ? 'chevron-left' : 'x'} size={22} />
            </button>
          )}
          <h2 className="h1">{title}</h2>
          {right || <span style={{ width: 44 }} />}
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </>,
    document.body,
  );
}

// ---------- confirm dialog, toast & full-screen slip viewer ----------
const UiCtx = createContext(null);
export const useUi = () => useContext(UiCtx);

export function UiProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const [slipModal, setSlipModal] = useState(null);

  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setDialog({ ...opts, resolve });
      }),
    [],
  );
  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(window.__toastT);
    window.__toastT = setTimeout(() => setToast(null), 2200);
  }, []);

  const openSlip = useCallback((opts) => {
    setSlipModal(opts);
  }, []);

  const close = (v) => {
    dialog?.resolve(v);
    setDialog(null);
  };

  return (
    <UiCtx.Provider value={{ confirm, toast: showToast, openSlip }}>
      {children}
      {dialog &&
        createPortal(
          <>
            <div className="backdrop dialog-backdrop" onClick={() => close(false)} />
            <div className="dialog" role="alertdialog" aria-modal="true">
              <h3 className="h1" style={{ marginBottom: 8 }}>{dialog.title}</h3>
              {dialog.message && <p className="muted" style={{ margin: '0 0 18px', fontWeight: 300 }}>{dialog.message}</p>}
              <div className="row" style={{ gap: 10 }}>
                <button className="btn-ghost grow" style={{ color: 'var(--text-2)', borderColor: 'var(--line-2)', background: 'transparent' }} onClick={() => close(false)}>
                  {dialog.cancelText || 'ยกเลิก'}
                </button>
                {dialog.danger ? (
                  <button className="btn-danger grow" style={{ minHeight: 44 }} onClick={() => close(true)}>
                    {dialog.okText || 'ยืนยัน'}
                  </button>
                ) : (
                  <button className="btn-gold grow" style={{ minHeight: 44 }} onClick={() => close(true)}>
                    {dialog.okText || 'ยืนยัน'}
                  </button>
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
      {slipModal && <SlipLightbox {...slipModal} onClose={() => setSlipModal(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </UiCtx.Provider>
  );
}

function SlipLightbox({ src: initialSrc, slipId, caption, onClose }) {
  const { getSlipUrl } = useStore();
  const [src, setSrc] = useState(initialSrc || null);
  const [loading, setLoading] = useState(!initialSrc && Boolean(slipId));
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let revoked = null;
    if (!initialSrc && slipId) {
      setLoading(true);
      getSlipUrl(slipId)
        .then((u) => {
          revoked = u;
          setSrc(u);
        })
        .finally(() => setLoading(false));
    }
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [initialSrc, slipId, getSlipUrl, onClose]);

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="ดูสลิปขยายเต็มจอ">
      <div className="lightbox-bar">
        <div className="col grow" style={{ gap: 0 }}>
          <span style={{ fontWeight: 600 }}>รูปสลิป</span>
          {caption && <span className="label-xs truncate">{caption}</span>}
        </div>
        <div className="row" style={{ gap: 8 }}>
          {src && (
            <>
              <button className="icon-btn" onClick={() => setZoomed((z) => !z)} aria-label={zoomed ? 'ย่อ' : 'ขยาย'}>
                <PngIcon name={zoomed ? 'zoom-out' : 'zoom-in'} size={20} />
              </button>
              <a className="icon-btn" href={src} download="slip.png" aria-label="ดาวน์โหลดสลิป">
                <PngIcon name="download" size={20} />
              </a>
            </>
          )}
          <button id="btn-close-lightbox" className="icon-btn" onClick={onClose} aria-label="ปิดรูปสลิป">
            <PngIcon name="x" size={22} />
          </button>
        </div>
      </div>
      <div className="lightbox-stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {loading ? (
          <span className="label">กำลังโหลดสลิปแบบส่วนตัว…</span>
        ) : src ? (
          <img
            src={src}
            alt="สลิปเต็มจอ"
            className={zoomed ? 'zoomed' : ''}
            onClick={() => setZoomed((z) => !z)}
          />
        ) : (
          <span className="label">ไม่พบไฟล์สลิปหรือไม่มีสิทธิ์เข้าถึง</span>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Switch({ on, onChange, label }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}
