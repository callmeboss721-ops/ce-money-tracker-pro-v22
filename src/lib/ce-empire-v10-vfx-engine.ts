/**
 * CE EMPIRE v10 — 60fps VFX & Motion Engine (Zero-Dependency TypeScript/JS)
 * Works seamlessly in React, Next.js, Vite, and Vanilla HTML.
 */

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  rot: number;
  vrot: number;
}

/** Trigger a 24K Gold & Emerald celebration burst at (x, y) viewport coordinates */
export function triggerGoldCelebration(x?: number, y?: number, count = 42): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }

  const ox = x ?? window.innerWidth / 2;
  const oy = y ?? window.innerHeight * 0.45;
  const palette = ['#f5e08e', '#d4af37', '#3fe0ff', '#44d895', '#ffffff'];

  const particles: Particle[] = Array.from({ length: count }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.6 + Math.random() * 6.8;
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.6,
      size: 3 + Math.random() * 4.5,
      color: palette[Math.floor(Math.random() * palette.length)],
      alpha: 1,
      decay: 0.015 + Math.random() * 0.016,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 0.25,
    };
  });

  if (navigator.vibrate) {
    try { navigator.vibrate([12, 30, 18]); } catch {}
  }

  let rafId = 0;
  const step = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.18;
      p.vx *= 0.985;
      p.alpha -= p.decay;
      p.rot += p.vrot;
      if (p.alpha <= 0) continue;
      alive++;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 10;
      ctx.shadowColor = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    }
    if (alive > 0) rafId = requestAnimationFrame(step);
    else { cancelAnimationFrame(rafId); canvas.remove(); }
  };
  rafId = requestAnimationFrame(step);
}

/** Tactile tap ripple + optional subtle mobile vibration */
export function triggerHapticRipple(clientX: number, clientY: number, color = 'rgba(63, 224, 255, 0.55)'): void {
  if (typeof document === 'undefined') return;
  const dot = document.createElement('div');
  dot.className = 'ce-tap-ripple';
  dot.style.left = `${clientX}px`;
  dot.style.top = `${clientY}px`;
  dot.style.border = `2px solid ${color}`;
  dot.style.boxShadow = `0 0 18px ${color}`;
  document.body.appendChild(dot);
  if (navigator.vibrate) {
    try { navigator.vibrate(10); } catch {}
  }
  setTimeout(() => dot.remove(), 600);
}

/** Smooth odometer count-up for THB currency displays */
export function animateCounter(
  el: HTMLElement,
  from: number,
  to: number,
  duration = 520,
  formatter: (n: number) => string = (n) => '฿' + Math.round(n).toLocaleString('en-US')
): void {
  const start = performance.now();
  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = formatter(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Attach 3D perspective tilt on pointer move for luxury cards & 3D icons */
export function attach3DTilt(el: HTMLElement, maxDeg = 11): () => void {
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(700px) rotateX(${(-py * maxDeg).toFixed(2)}deg) rotateY(${(px * maxDeg).toFixed(2)}deg) scale(1.015)`;
  };
  const onLeave = () => {
    el.style.transform = 'perspective(700px) rotateX(0deg) rotateY(0deg) scale(1)';
  };
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  return () => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerleave', onLeave);
  };
}
