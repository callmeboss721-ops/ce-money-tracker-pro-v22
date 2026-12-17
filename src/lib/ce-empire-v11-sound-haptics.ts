/**
 * CE EMPIRE v11 — Luxury Tactile Sound & Haptics Engine (Zero-Asset Web Audio API)
 * Generates crisp metallic gold chimes, obsidian clicks, biometric chords, and scan beeps.
 */

type SoundId = 'goldChime' | 'softTap' | 'vaultUnlock' | 'slipScan' | 'errorThud' | 'fanfare';

class CeEmpireSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('ce_empire_sound_muted') === '1';
    } catch {}
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  public isMuted(): boolean { return this.muted; }

  public setMuted(val: boolean): void {
    this.muted = val;
    try { localStorage.setItem('ce_empire_sound_muted', val ? '1' : '0'); } catch {}
  }

  private vibrate(pattern: number | number[]): void {
    if (this.muted || typeof navigator === 'undefined' || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch {}
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', peak = 0.14): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  public play(id: SoundId): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;

    if (id === 'softTap') {
      this.tone(420, t, 0.045, 'triangle', 0.08);
      this.vibrate(8);
    } else if (id === 'goldChime') {
      this.tone(880, t, 0.24, 'sine', 0.13);
      this.tone(1318.5, t + 0.06, 0.30, 'sine', 0.12);
      this.tone(1760, t + 0.12, 0.42, 'triangle', 0.09);
      this.vibrate([12, 24, 16]);
    } else if (id === 'vaultUnlock') {
      this.tone(523.25, t, 0.22, 'sine', 0.11);
      this.tone(659.25, t + 0.07, 0.26, 'sine', 0.11);
      this.tone(1046.5, t + 0.15, 0.40, 'sine', 0.13);
      this.vibrate([10, 20, 22]);
    } else if (id === 'slipScan') {
      this.tone(1174.66, t, 0.09, 'sine', 0.11);
      this.tone(1567.98, t + 0.08, 0.16, 'sine', 0.12);
      this.vibrate(14);
    } else if (id === 'errorThud') {
      this.tone(170, t, 0.14, 'sawtooth', 0.08);
      this.tone(125, t + 0.08, 0.18, 'triangle', 0.10);
      this.vibrate([25, 35, 25]);
    } else if (id === 'fanfare') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        this.tone(f, t + i * 0.075, 0.36, i % 2 === 0 ? 'sine' : 'triangle', 0.11);
      });
      this.vibrate([12, 20, 12, 20, 28]);
    }
  }
}

export const ceSound = new CeEmpireSoundEngine();
