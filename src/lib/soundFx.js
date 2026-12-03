/**
 * 2026 Tactile Web Audio Synthesizer & Haptic Feedback Engine
 * Zero external audio dependencies — works 100% offline, in PWA, Telegram Mini App, and Standalone HTML.
 * Supports 3 selectable sound packs ('crystal', 'minimal', 'vault'), adjustable volume, and haptic sync.
 */
import { haptic } from './telegram';

let audioCtx = null;
let lastTapAt = 0;

const soundState = {
  enabled: true,
  pack: 'crystal', // 'crystal' | 'minimal' | 'vault'
  volume: 0.65,    // 0.0 .. 1.0
  haptics: true,
};

export function configureSoundFx(prefs = {}) {
  if (typeof prefs.enabled === 'boolean') soundState.enabled = prefs.enabled;
  if (['crystal', 'minimal', 'vault'].includes(prefs.pack)) soundState.pack = prefs.pack;
  if (typeof prefs.volume === 'number' && !Number.isNaN(prefs.volume)) {
    soundState.volume = Math.max(0.05, Math.min(1, prefs.volume));
  }
  if (typeof prefs.haptics === 'boolean') soundState.haptics = prefs.haptics;
}

export function getSoundFxState() {
  return { ...soundState };
}

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function pulseHaptic(kind = 'light', ms = 10) {
  if (!soundState.haptics) return;
  try {
    haptic(kind);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    /* ignore */
  }
}

function playTone(ctx, { freq, toFreq, type = 'sine', start = 0, dur = 0.08, gain = 0.14 }) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (toFreq && toFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, toFreq), t0 + dur);
  }
  const peak = Math.max(0.001, gain * soundState.volume);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.012, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.015);
}

export const sfx = {
  /** Subtle tactile micro-click for nav tabs, chips, and buttons */
  tap({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    const now = performance.now();
    if (now - lastTapAt < 45) return;
    lastTapAt = now;
    pulseHaptic('light', 6);
    const ctx = ensureCtx();
    if (!ctx) return;
    if (soundState.pack === 'minimal') {
      playTone(ctx, { freq: 520, toFreq: 340, type: 'sine', dur: 0.032, gain: 0.08 });
    } else if (soundState.pack === 'vault') {
      playTone(ctx, { freq: 1180, toFreq: 420, type: 'triangle', dur: 0.026, gain: 0.11 });
    } else {
      playTone(ctx, { freq: 760, toFreq: 540, type: 'sine', dur: 0.038, gain: 0.1 });
    }
  },

  /** Airy harmonic swell when opening Command Menu or studio sheets */
  sheetOpen({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('light', 10);
    const ctx = ensureCtx();
    if (!ctx) return;
    const wave = soundState.pack === 'vault' ? 'triangle' : 'sine';
    playTone(ctx, { freq: 440, toFreq: 587.33, type: wave, start: 0, dur: 0.09, gain: 0.09 });
    playTone(ctx, { freq: 659.25, toFreq: 880, type: 'sine', start: 0.035, dur: 0.11, gain: 0.08 });
  },

  /** Crisp ascending Emerald-Crystal Apple-Pay style chime for Income! */
  cashIn({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('success', 22);
    const ctx = ensureCtx();
    if (!ctx) return;
    const mult = soundState.pack === 'minimal' ? 0.75 : 1;
    const notes = [587.33, 739.99, 880, 1174.66]; // D5 -> F#5 -> A5 -> D6
    notes.forEach((f, idx) => {
      playTone(ctx, {
        freq: f * mult,
        type: idx === notes.length - 1 ? 'triangle' : 'sine',
        start: idx * 0.055,
        dur: idx === notes.length - 1 ? 0.28 : 0.14,
        gain: idx === notes.length - 1 ? 0.17 : 0.13,
      });
    });
  },

  /** Clean damped precision confirmation for Expense / Transfer */
  cashOut({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('medium', 14);
    const ctx = ensureCtx();
    if (!ctx) return;
    const wave = soundState.pack === 'vault' ? 'triangle' : 'sine';
    playTone(ctx, { freq: 622.25, toFreq: 493.88, type: wave, start: 0, dur: 0.075, gain: 0.13 });
    playTone(ctx, { freq: 493.88, toFreq: 392.0, type: 'sine', start: 0.055, dur: 0.13, gain: 0.12 });
  },

  /** Dual-harmonic AI recognition chime when OCR/QR slip scanning succeeds */
  scanSuccess({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('success', 18);
    const ctx = ensureCtx();
    if (!ctx) return;
    playTone(ctx, { freq: 659.25, type: 'sine', start: 0, dur: 0.09, gain: 0.12 });
    playTone(ctx, { freq: 987.77, type: 'triangle', start: 0.06, dur: 0.18, gain: 0.14 });
    playTone(ctx, { freq: 1318.5, type: 'sine', start: 0.11, dur: 0.22, gain: 0.11 });
  },

  /** Uplifting harmonic chord when completing a Life OS task, habit, or Focus session */
  taskDone({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('success', 20);
    const ctx = ensureCtx();
    if (!ctx) return;
    playTone(ctx, { freq: 523.25, type: 'sine', start: 0, dur: 0.13, gain: 0.13 });
    playTone(ctx, { freq: 659.25, type: 'sine', start: 0.045, dur: 0.15, gain: 0.13 });
    playTone(ctx, { freq: 783.99, type: 'triangle', start: 0.09, dur: 0.24, gain: 0.15 });
  },

  /** Executive shimmer chord when saving customized Profile or Target */
  profileSave({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('success', 16);
    const ctx = ensureCtx();
    if (!ctx) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(ctx, { freq: f, type: 'sine', start: i * 0.04, dur: 0.2, gain: 0.12 });
    });
  },

  /** Silky sweep when toggling Soft Daylight <-> Slate Dark */
  themeSwitch({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('light', 10);
    const ctx = ensureCtx();
    if (!ctx) return;
    playTone(ctx, { freq: 480, toFreq: 720, type: 'sine', start: 0, dur: 0.11, gain: 0.1 });
  },

  /** Gentle low muted double-pulse for delete or warning */
  warn({ force = false } = {}) {
    if (!force && !soundState.enabled) return;
    pulseHaptic('warning', 24);
    const ctx = ensureCtx();
    if (!ctx) return;
    playTone(ctx, { freq: 290, toFreq: 220, type: 'triangle', start: 0, dur: 0.09, gain: 0.12 });
    playTone(ctx, { freq: 240, toFreq: 185, type: 'triangle', start: 0.09, dur: 0.12, gain: 0.12 });
  },
};
