import { useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { telegramUser } from '../lib/telegram';
import { sfx } from '../lib/soundFx';
import { Sheet, BrandMark, Switch, PngIcon, Menu26Icon, useUi } from './ui';

export const PROFILE_COVERS = [
  {
    id: 'sapphire',
    label: 'Sapphire',
    gradient: 'linear-gradient(135deg, rgba(37, 99, 235, 0.16) 0%, rgba(14, 165, 233, 0.08) 55%, transparent 100%)',
    accent: '#2563EB',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    gradient: 'linear-gradient(135deg, rgba(16, 185, 129, 0.17) 0%, rgba(20, 184, 166, 0.08) 55%, transparent 100%)',
    accent: '#10B981',
  },
  {
    id: 'indigo',
    label: 'Royal Indigo',
    gradient: 'linear-gradient(135deg, rgba(99, 102, 241, 0.18) 0%, rgba(139, 92, 246, 0.09) 55%, transparent 100%)',
    accent: '#6366F1',
  },
  {
    id: 'sunset',
    label: 'Warm Coral',
    gradient: 'linear-gradient(135deg, rgba(249, 115, 22, 0.16) 0%, rgba(244, 63, 94, 0.08) 55%, transparent 100%)',
    accent: '#F97316',
  },
  {
    id: 'amber',
    label: 'Champagne',
    gradient: 'linear-gradient(135deg, rgba(245, 158, 11, 0.17) 0%, rgba(217, 119, 6, 0.07) 55%, transparent 100%)',
    accent: '#D97706',
  },
  {
    id: 'minimal',
    label: 'Pure Minimal',
    gradient: 'none',
    accent: '#64748B',
  },
];

export const PROFILE_RINGS = [
  { id: 'sapphire', label: 'น้ำเงินคราม', css: 'linear-gradient(135deg, #60A5FA, #2563EB)' },
  { id: 'emerald', label: 'เขียวมรกต', css: 'linear-gradient(135deg, #34D399, #059669)' },
  { id: 'indigo', label: 'ม่วงอินดิโก', css: 'linear-gradient(135deg, #A5B4FC, #6366F1)' },
  { id: 'amber', label: 'ทองแชมเปญ', css: 'linear-gradient(135deg, #FCD34D, #D97706)' },
  { id: 'none', label: 'ไร้กรอบ', css: 'transparent' },
];

export const AVATAR_PRESETS = [
  { id: 'default', label: 'เริ่มต้น', menu26: null },
  { id: 'monogram', label: 'ตัวอักษรย่อ', menu26: null },
  { id: 'menu-profile', label: 'Executive', menu26: 'menu-profile' },
  { id: 'menu-wallets', label: 'Vault', menu26: 'menu-wallets' },
  { id: 'menu-ai', label: 'Vision AI', menu26: 'menu-ai' },
  { id: 'menu-life', label: 'Life OS', menu26: 'menu-life' },
];

export function resolveUserProfile(settings, serverUser) {
  const tg = telegramUser();
  const p = settings?.profile || {};
  const fallbackName =
    [serverUser?.firstName, serverUser?.lastName].filter(Boolean).join(' ') ||
    tg?.name ||
    'ผู้บริหารส่วนตัว';
  const displayName = (p.displayName || '').trim() || fallbackName;
  const roleTitle =
    (p.roleTitle || '').trim() ||
    (serverUser?.username ? `@${serverUser.username}` : 'Executive Finance & Life OS');
  const bioMantra = (p.bioMantra || '').trim();
  const badgeLabel = (p.badgeLabel || '').trim() || 'PRIVATE VAULT';
  const coverId = PROFILE_COVERS.some((c) => c.id === p.coverId) ? p.coverId : 'sapphire';
  const ringId = PROFILE_RINGS.some((r) => r.id === p.ringId) ? p.ringId : 'sapphire';
  const avatarMode = p.avatarMode || 'default';
  const avatarDataUrl = p.avatarDataUrl || '';
  const monogram =
    (p.monogram || '').trim().slice(0, 3).toUpperCase() ||
    displayName.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() ||
    'CE';
  const tgPhoto = serverUser?.photoUrl || tg?.photo || '';
  const isTelegramVerified = serverUser?.authMode === 'telegram' || serverUser?.authMode === 'telegram_local';

  return {
    displayName,
    roleTitle,
    bioMantra,
    badgeLabel,
    coverId,
    ringId,
    avatarMode,
    avatarDataUrl,
    monogram,
    tgPhoto,
    isTelegramVerified,
  };
}

export function getThaiTimeGreeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'อรุณสวัสดิ์';
  if (h >= 12 && h < 17) return 'สวัสดีตอนบ่าย';
  if (h >= 17 && h < 21) return 'สวัสดีตอนเย็น';
  return 'สวัสดีตอนค่ำ';
}

export function ProfileAvatar({ profile, size = 54, onClick }) {
  const ringObj = PROFILE_RINGS.find((r) => r.id === profile?.ringId) || PROFILE_RINGS[0];
  const hasRing = ringObj.id !== 'none';
  const innerSize = hasRing ? size - 6 : size;
  const radius = Math.round(size * 0.32);
  const innerRadius = Math.round(innerSize * 0.3);

  let inner = null;
  if (profile?.avatarMode === 'upload' && profile?.avatarDataUrl) {
    inner = (
      <img
        src={profile.avatarDataUrl}
        alt={profile.displayName || 'โปรไฟล์'}
        width={innerSize}
        height={innerSize}
        style={{ width: innerSize, height: innerSize, borderRadius: innerRadius, objectFit: 'cover', display: 'block' }}
      />
    );
  } else if (profile?.avatarMode === 'monogram') {
    const cover = PROFILE_COVERS.find((c) => c.id === profile?.coverId) || PROFILE_COVERS[0];
    inner = (
      <div
        className="en"
        style={{
          width: innerSize,
          height: innerSize,
          borderRadius: innerRadius,
          background: cover.accent || 'var(--accent)',
          color: '#FFFFFF',
          display: 'grid',
          placeItems: 'center',
          fontWeight: 800,
          fontSize: Math.max(13, Math.round(innerSize * 0.38)),
          letterSpacing: '-0.02em',
        }}
      >
        {profile.monogram || 'CE'}
      </div>
    );
  } else if (profile?.avatarMode?.startsWith('menu-')) {
    inner = <Menu26Icon name={profile.avatarMode} size={innerSize} />;
  } else if (profile?.tgPhoto) {
    inner = (
      <img
        src={profile.tgPhoto}
        alt={profile.displayName || 'โปรไฟล์'}
        width={innerSize}
        height={innerSize}
        style={{ width: innerSize, height: innerSize, borderRadius: innerRadius, objectFit: 'cover', display: 'block' }}
      />
    );
  } else {
    inner = <BrandMark size={innerSize} rounded={innerRadius} />;
  }

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={onClick ? 'profile-avatar-btn' : undefined}
      aria-label={onClick ? 'แก้ไขและตกแต่งโปรไฟล์' : undefined}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        padding: hasRing ? 2.5 : 0,
        background: hasRing ? ringObj.css : 'transparent',
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        border: 'none',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <span
        style={{
          width: innerSize,
          height: innerSize,
          borderRadius: innerRadius,
          background: 'var(--bg-card)',
          display: 'grid',
          placeItems: 'center',
          overflow: 'hidden',
        }}
      >
        {inner}
      </span>
    </Tag>
  );
}

/** Resize & center-square-crop an uploaded image to <= 192x192 JPEG/WebP (~20-40KB) */
async function compressAvatarFile(file) {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
      el.src = bitmapUrl;
    });
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, Math.round(((img.naturalWidth || img.width) - side) / 2));
    const sy = Math.max(0, Math.round(((img.naturalHeight || img.height) - side) / 2));
    const target = 180;
    const canvas = document.createElement('canvas');
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
    let out = canvas.toDataURL('image/webp', 0.84);
    if (!out.startsWith('data:image/webp') || out.length > 65000) {
      out = canvas.toDataURL('image/jpeg', 0.82);
    }
    return out;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function ExecutiveProfileCard({ profile, onEditProfile, onOpenSound, soundEnabled, canInstall, onInstall }) {
  const cover = PROFILE_COVERS.find((c) => c.id === profile?.coverId) || PROFILE_COVERS[0];

  return (
    <section
      className="card profile-hero-card stack"
      style={{
        gap: 12,
        backgroundImage: cover.gradient !== 'none' ? cover.gradient : undefined,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div className="between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="row" style={{ gap: 14, minWidth: 0, flex: 1 }}>
          <ProfileAvatar profile={profile} size={60} onClick={onEditProfile} />
          <div className="col" style={{ gap: 3, minWidth: 0, flex: 1 }}>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <span
                className="en"
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                {profile.badgeLabel}
              </span>
              {profile.isTelegramVerified && <PngIcon name="check-circle" size={15} />}
            </div>
            <div style={{ fontWeight: 700, fontSize: 17.5, letterSpacing: '-0.01em' }} className="truncate">
              {profile.displayName}
            </div>
            <div className="label-xs truncate" style={{ fontSize: 12.5 }}>
              {profile.roleTitle}
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          {onOpenSound && (
            <button
              id="btn-open-sound-studio"
              type="button"
              className="icon-btn"
              style={{ width: 36, height: 36 }}
              onClick={() => {
                sfx.sheetOpen({ force: true });
                onOpenSound();
              }}
              title="ตั้งค่าเอฟเฟคเสียง"
              aria-label="ตั้งค่าเอฟเฟคเสียง"
            >
              <Menu26Icon name={soundEnabled ? 'menu-sound' : 'menu-sound-off'} size={22} />
            </button>
          )}
          <button
            id="btn-edit-profile"
            type="button"
            className="btn-ghost"
            style={{ minHeight: 36, padding: '0 12px', fontSize: 13, fontWeight: 600 }}
            onClick={() => {
              sfx.sheetOpen();
              onEditProfile();
            }}
          >
            <PngIcon name="pencil" size={14} /> ตกแต่ง
          </button>
        </div>
      </div>

      {profile.bioMantra ? (
        <div className="profile-mantra-box">
          <PngIcon name="sparkles" size={14} />
          <span>“{profile.bioMantra}”</span>
        </div>
      ) : (
        <button
          type="button"
          className="profile-mantra-empty"
          onClick={() => {
            sfx.sheetOpen();
            onEditProfile();
          }}
        >
          <PngIcon name="sparkles" size={14} />
          <span>แตะเพื่อเพิ่มคำคมโฟกัสการเงิน · เปลี่ยนรูปโปรไฟล์ · เลือกธีมปกของคุณ</span>
        </button>
      )}

      {canInstall && (
        <button type="button" className="btn-gold" onClick={onInstall} style={{ minHeight: 42 }}>
          <PngIcon name="smartphone" size={17} /> ติดตั้งแอปลงหน้าจอหลัก
        </button>
      )}
    </section>
  );
}

export function ProfileStudioSheet({ onClose }) {
  const { settings, serverUser, updateSettings } = useStore();
  const { toast } = useUi();
  const current = resolveUserProfile(settings, serverUser);

  const [displayName, setDisplayName] = useState(settings?.profile?.displayName ?? current.displayName);
  const [roleTitle, setRoleTitle] = useState(settings?.profile?.roleTitle ?? current.roleTitle);
  const [bioMantra, setBioMantra] = useState(settings?.profile?.bioMantra ?? '');
  const [badgeLabel, setBadgeLabel] = useState(settings?.profile?.badgeLabel ?? current.badgeLabel);
  const [coverId, setCoverId] = useState(current.coverId);
  const [ringId, setRingId] = useState(current.ringId);
  const [avatarMode, setAvatarMode] = useState(current.avatarMode);
  const [avatarDataUrl, setAvatarDataUrl] = useState(current.avatarDataUrl);
  const [monogram, setMonogram] = useState(current.monogram);
  const [monthlyTarget, setMonthlyTarget] = useState(
    settings?.monthlySpendTarget > 0 ? String(settings.monthlySpendTarget) : '',
  );
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef();

  const livePreviewProfile = {
    ...current,
    displayName: displayName.trim() || current.displayName,
    roleTitle: roleTitle.trim() || current.roleTitle,
    bioMantra: bioMantra.trim(),
    badgeLabel: badgeLabel.trim() || 'PRIVATE VAULT',
    coverId,
    ringId,
    avatarMode,
    avatarDataUrl,
    monogram: (monogram || 'CE').trim().slice(0, 3).toUpperCase(),
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('กรุณาเลือกไฟล์รูปภาพ');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      setAvatarDataUrl(dataUrl);
      setAvatarMode('upload');
      sfx.tap();
      toast('อัปโหลดรูปโปรไฟล์เรียบร้อย');
    } catch (err) {
      toast(err.message || 'อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    const parsedTarget = parseFloat(String(monthlyTarget).replace(/,/g, '')) || 0;
    await updateSettings({
      profile: {
        displayName: displayName.trim().slice(0, 60),
        roleTitle: roleTitle.trim().slice(0, 80),
        bioMantra: bioMantra.trim().slice(0, 140),
        badgeLabel: (badgeLabel.trim() || 'PRIVATE VAULT').slice(0, 28),
        coverId,
        ringId,
        avatarMode,
        avatarDataUrl: avatarMode === 'upload' ? avatarDataUrl : avatarDataUrl || '',
        monogram: (monogram || 'CE').trim().slice(0, 3).toUpperCase(),
      },
      monthlySpendTarget: parsedTarget > 0 ? Math.round(parsedTarget) : 0,
    });
    sfx.profileSave();
    toast('บันทึกการตกแต่งโปรไฟล์แล้ว');
    onClose();
  };

  const previewCover = PROFILE_COVERS.find((c) => c.id === coverId) || PROFILE_COVERS[0];

  return (
    <Sheet title="ตกแต่งโปรไฟล์ส่วนตัว (Profile Studio)" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        {/* Live Preview Card */}
        <div
          className="card stack"
          style={{
            gap: 10,
            backgroundImage: previewCover.gradient !== 'none' ? previewCover.gradient : undefined,
          }}
        >
          <div className="between">
            <span className="label-xs" style={{ fontWeight: 600 }}>ตัวอย่างแสดงผลจริง (Live Preview)</span>
            <span
              className="en"
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              {livePreviewProfile.badgeLabel}
            </span>
          </div>
          <div className="row" style={{ gap: 12 }}>
            <ProfileAvatar profile={livePreviewProfile} size={56} />
            <div className="col" style={{ gap: 2, minWidth: 0 }}>
              <span style={{ fontWeight: 700, fontSize: 16.5 }} className="truncate">
                {livePreviewProfile.displayName}
              </span>
              <span className="label-xs truncate">{livePreviewProfile.roleTitle}</span>
            </div>
          </div>
          {livePreviewProfile.bioMantra && (
            <div className="profile-mantra-box">
              <PngIcon name="sparkles" size={14} />
              <span>“{livePreviewProfile.bioMantra}”</span>
            </div>
          )}
        </div>

        {/* 1. Avatar Upload & Preset Picker */}
        <section className="card stack" style={{ gap: 10 }}>
          <div className="between">
            <span style={{ fontWeight: 600, fontSize: 14 }}>1. รูปโปรไฟล์ & ไอคอนประจำตัว</span>
            <input ref={uploadRef} type="file" accept="image/*" hidden onChange={handleAvatarUpload} />
            <button
              id="btn-upload-avatar"
              type="button"
              className="btn-ghost"
              style={{ minHeight: 34, padding: '0 12px', fontSize: 12.5 }}
              disabled={uploading}
              onClick={() => uploadRef.current?.click()}
            >
              <PngIcon name="camera" size={14} /> {uploading ? 'กำลังย่อรูป...' : 'อัปโหลดรูปตัวเอง'}
            </button>
          </div>

          <div className="avatar-preset-grid">
            {avatarDataUrl && (
              <button
                type="button"
                className={`avatar-preset-chip ${avatarMode === 'upload' ? 'on' : ''}`}
                onClick={() => {
                  sfx.tap();
                  setAvatarMode('upload');
                }}
              >
                <img src={avatarDataUrl} alt="" width={32} height={32} style={{ borderRadius: 10, objectFit: 'cover' }} />
                <span>รูปของฉัน</span>
              </button>
            )}
            {AVATAR_PRESETS.map((ap) => (
              <button
                key={ap.id}
                type="button"
                className={`avatar-preset-chip ${avatarMode === ap.id ? 'on' : ''}`}
                onClick={() => {
                  sfx.tap();
                  setAvatarMode(ap.id);
                }}
              >
                {ap.menu26 ? (
                  <Menu26Icon name={ap.menu26} size={32} />
                ) : ap.id === 'monogram' ? (
                  <span
                    className="en"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      background: 'var(--accent)',
                      color: '#fff',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 800,
                      fontSize: 12,
                    }}
                  >
                    {(monogram || 'CE').slice(0, 2)}
                  </span>
                ) : (
                  <BrandMark size={32} rounded={10} />
                )}
                <span>{ap.label}</span>
              </button>
            ))}
          </div>

          {avatarMode === 'monogram' && (
            <div className="field" style={{ marginTop: 4 }}>
              <label className="label-xs" htmlFor="profile-monogram">ตัวอักษรย่อ (1–3 ตัวอักษร)</label>
              <input
                id="profile-monogram"
                className="en"
                maxLength={3}
                value={monogram}
                onChange={(e) => setMonogram(e.target.value.toUpperCase())}
                placeholder="CE"
              />
            </div>
          )}
        </section>

        {/* 2. Cover Theme & Ring Style */}
        <section className="card stack" style={{ gap: 10 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>2. โทนสีปกการ์ด & วงแหวนรอบรูป</span>
          <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
            {PROFILE_COVERS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip ${coverId === c.id ? 'on' : ''}`}
                onClick={() => {
                  sfx.tap();
                  setCoverId(c.id);
                }}
              >
                <span style={{ width: 10, height: 10, borderRadius: 99, background: c.accent, flexShrink: 0 }} />
                {c.label}
              </button>
            ))}
          </div>
          <span className="label-xs">กรอบวงแหวนโปรไฟล์</span>
          <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
            {PROFILE_RINGS.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`chip ${ringId === r.id ? 'on' : ''}`}
                onClick={() => {
                  sfx.tap();
                  setRingId(r.id);
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        </section>

        {/* 3. Personal Info, Badge & Mantra */}
        <section className="card stack" style={{ gap: 10 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>3. ข้อมูลโปรไฟล์ & เป้าหมายรายเดือน</span>
          <div className="field">
            <label className="label-xs" htmlFor="profile-name">ชื่อที่ใช้แสดง (แสดงบนการ์ดโปรไฟล์และคำทักทายหน้าแรก)</label>
            <input
              id="profile-name"
              placeholder="เช่น คุณบอส / CEO"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label-xs" htmlFor="profile-role">ตำแหน่ง / สเตตัส</label>
            <input
              id="profile-role"
              placeholder="เช่น Founder · Executive Finance"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label-xs" htmlFor="profile-badge">ป้ายกำกับพิเศษ (Badge)</label>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
              {['PRIVATE VAULT', 'VIP EXECUTIVE', 'WEALTH BUILDER', 'FOCUS 2026'].map((b) => (
                <button
                  key={b}
                  type="button"
                  className={`chip en ${badgeLabel === b ? 'on' : ''}`}
                  style={{ minHeight: 28, fontSize: 11 }}
                  onClick={() => {
                    sfx.tap();
                    setBadgeLabel(b);
                  }}
                >
                  {b}
                </button>
              ))}
            </div>
            <input
              id="profile-badge"
              className="en"
              placeholder="PRIVATE VAULT"
              value={badgeLabel}
              onChange={(e) => setBadgeLabel(e.target.value.toUpperCase())}
            />
          </div>
          <div className="field">
            <label className="label-xs" htmlFor="profile-mantra">คำคมโฟกัสการเงิน / ชีวิต (แสดงใต้โปรไฟล์)</label>
            <input
              id="profile-mantra"
              placeholder="เช่น ออมก่อนใช้ สร้างอิสรภาพระยะยาว"
              value={bioMantra}
              onChange={(e) => setBioMantra(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label-xs" htmlFor="profile-spend-target">
              เพดานรายจ่ายต่อเดือน ฿ (ใช้คำนวณ “งบใช้ได้จริงต่อวัน Safe-to-Spend” บนหน้าแรก)
            </label>
            <input
              id="profile-spend-target"
              inputMode="numeric"
              className="num"
              placeholder="เช่น 30000 (เว้นว่างเพื่อคำนวณจากงบหมวดหมู่อัตโนมัติ)"
              value={monthlyTarget}
              onChange={(e) => setMonthlyTarget(e.target.value.replace(/[^\d]/g, ''))}
            />
          </div>
        </section>

        <button id="btn-save-profile" type="button" className="btn-gold" onClick={handleSave}>
          <PngIcon name="check" size={17} className="keep-tone" /> บันทึกโปรไฟล์ของฉัน
        </button>
      </div>
    </Sheet>
  );
}

export function SoundStudioSheet({ onClose }) {
  const { settings, updateSettings } = useStore();
  const { toast } = useUi();
  const sp = settings?.soundPrefs || {};
  const enabled = sp.enabled !== false;
  const pack = sp.pack || 'crystal';
  const volume = typeof sp.volume === 'number' ? sp.volume : 0.65;
  const haptics = sp.haptics !== false;

  const patchSound = async (delta) => {
    const next = { enabled, pack, volume, haptics, ...delta };
    await updateSettings({ soundPrefs: next });
  };

  return (
    <Sheet title="สตูดิโอเอฟเฟคเสียง & การสั่นสัมผัส" onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="card between">
          <div className="row" style={{ gap: 12 }}>
            <Menu26Icon name={enabled ? 'menu-sound' : 'menu-sound-off'} size={40} />
            <div className="col" style={{ gap: 1 }}>
              <span style={{ fontWeight: 600 }}>เปิดเอฟเฟคเสียงโต้ตอบ (UI Sound FX)</span>
              <span className="label-xs">สังเคราะห์เสียงความหน่วงศูนย์ (Web Audio 2026) ใช้งานออฟไลน์ได้ 100%</span>
            </div>
          </div>
          <Switch
            on={enabled}
            onChange={async (v) => {
              await patchSound({ enabled: v });
              if (v) sfx.cashIn({ force: true });
              toast(v ? 'เปิดเอฟเฟคเสียงแล้ว' : 'ปิดเสียงชั่วคราว');
            }}
            label="เปิดเอฟเฟคเสียง"
          />
        </div>

        <div className="card stack" style={{ gap: 10 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>สไตล์ชุดเสียง (Acoustic Pack)</span>
          <div className="seg">
            {[
              { id: 'crystal', label: 'Crystal 2026' },
              { id: 'minimal', label: 'Soft Minimal' },
              { id: 'vault', label: 'Vault Click' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                className={pack === p.id ? 'on' : ''}
                onClick={async () => {
                  await patchSound({ pack: p.id });
                  setTimeout(() => sfx.tap({ force: true }), 20);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="between" style={{ marginTop: 4 }}>
            <span className="label-xs">ระดับความดังเสียง</span>
            <span className="num label-xs" style={{ fontWeight: 700 }}>{Math.round(volume * 100)}%</span>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            step="5"
            value={Math.round(volume * 100)}
            onChange={(e) => patchSound({ volume: Number(e.target.value) / 100 })}
            onMouseUp={() => sfx.tap({ force: true })}
            onTouchEnd={() => sfx.tap({ force: true })}
            style={{ accentColor: 'var(--accent)', padding: 0, minHeight: 28, border: 'none', background: 'transparent' }}
          />
        </div>

        <div className="card between">
          <div className="col" style={{ gap: 1 }}>
            <span style={{ fontWeight: 500 }}>สั่นตอบสนองเบาๆ (Haptic Feedback)</span>
            <span className="label-xs">ซิงก์การสั่นกับ Telegram Mini App และสมาร์ตโฟน</span>
          </div>
          <Switch on={haptics} onChange={(v) => patchSound({ haptics: v })} label="สั่นตอบสนอง" />
        </div>

        <div className="card stack" style={{ gap: 10 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>กดทดลองฟังเสียงแต่ละเหตุการณ์</span>
          <div className="bento-menu-grid">
            <button type="button" className="btn-ghost" onClick={() => sfx.cashIn({ force: true })}>
              <Menu26Icon name="act-income" size={24} /> เสียงเงินเข้า
            </button>
            <button type="button" className="btn-ghost" onClick={() => sfx.cashOut({ force: true })}>
              <Menu26Icon name="act-expense" size={24} /> เสียงจ่าย/โอน
            </button>
            <button type="button" className="btn-ghost" onClick={() => sfx.scanSuccess({ force: true })}>
              <Menu26Icon name="act-scan" size={24} /> สแกนสลิปติด
            </button>
            <button type="button" className="btn-ghost" onClick={() => sfx.taskDone({ force: true })}>
              <Menu26Icon name="menu-life" size={24} /> งาน/โฟกัสสำเร็จ
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
