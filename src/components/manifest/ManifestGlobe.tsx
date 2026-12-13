import React, { useEffect, useMemo, useRef, useState } from 'react';
import createGlobe from 'cobe';
import { SOVEREIGN_FINANCIAL_HUBS } from './manifestData';
import type { ManifestGlobeProps } from './types';

function probeWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl') || probe.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * 21st.dev `dillionverma / cobe` Navy-Gold Interactive Globe
 * - Uses genuine `cobe` v2 WebGL globe + sovereign capital arcs when WebGL is available.
 * - Falls back seamlessly to a precision 2D Fibonacci Dot-Matrix + Champagne Arc renderer
 *   in WebGL-restricted WebViews or headless environments.
 */
export const ManifestGlobe: React.FC<ManifestGlobeProps> = ({
  size = 236,
  isLocked = false,
  hubs = SOVEREIGN_FINANCIAL_HUBS,
  className = '',
}) => {
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerDownRef = useRef(false);
  const lastXRef = useRef(0);
  const phiRef = useRef(2.82); // Centered toward Bangkok / Asia-Europe corridor
  const velocityRef = useRef(0);
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;

  const [useWebGL, setUseWebGL] = useState<boolean>(() => probeWebGLSupport());

  // Precompute Fibonacci lattice + 3D arcs for the 2D fallback renderer
  const fallbackSphere = useMemo(() => {
    const numPoints = 640;
    const goldenRatio = (1 + Math.sqrt(5)) / 2;
    const clusters: Array<[number, number, number]> = [
      [15, 102, 22],
      [35, 105, 28],
      [50, 15, 24],
      [25, 45, 20],
      [5, 22, 26],
      [40, -98, 28],
      [-18, -58, 22],
      [-25, 135, 18],
    ];
    const toRad = (deg: number) => (deg * Math.PI) / 180;

    const points = Array.from({ length: numPoints }, (_, i) => {
      const y = 1 - (i / (numPoints - 1)) * 2;
      const rAtY = Math.sqrt(1 - y * y);
      const theta = (2 * Math.PI * i) / goldenRatio;
      const x = Math.cos(theta) * rAtY;
      const z = Math.sin(theta) * rAtY;
      const lat = (Math.asin(y) * 180) / Math.PI;
      const lng = (Math.atan2(z, x) * 180) / Math.PI;

      let isLand = false;
      for (const [clat, clng, crad] of clusters) {
        const dLat = lat - clat;
        const dLng = ((((lng - clng) % 360) + 540) % 360) - 180;
        const dist = Math.sqrt(dLat * dLat + dLng * dLng * 0.72);
        const wave = Math.sin(i * 0.73) * 4.2 + Math.cos(i * 1.31) * 3.0;
        if (dist < crad + wave) {
          isLand = true;
          break;
        }
      }
      return { x, y, z, isLand, seed: (i * 19) % 100 };
    });

    const beacons = hubs.map((h) => {
      const latR = toRad(h.lat);
      const lngR = toRad(h.lng);
      return {
        ...h,
        x: Math.cos(latR) * Math.cos(lngR),
        y: Math.sin(latR),
        z: Math.cos(latR) * Math.sin(lngR),
      };
    });

    const primary = beacons[0];
    const arcs = beacons.slice(1, 4).map((target) => {
      const steps = 22;
      return Array.from({ length: steps + 1 }, (_, s) => {
        const t = s / steps;
        const lx = primary.x * (1 - t) + target.x * t;
        const ly = primary.y * (1 - t) + target.y * t;
        const lz = primary.z * (1 - t) + target.z * t;
        const len = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
        const lift = 1 + Math.sin(t * Math.PI) * 0.16;
        return { x: (lx / len) * lift, y: (ly / len) * lift, z: (lz / len) * lift };
      });
    });

    return { points, beacons, arcs };
  }, [hubs]);

  // Primary Cobe v2 WebGL Effect
  useEffect(() => {
    if (!useWebGL) return undefined;
    const canvas = webglCanvasRef.current;
    if (!canvas) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const primaryHub = hubs[0] || SOVEREIGN_FINANCIAL_HUBS[0];

    let globe: ReturnType<typeof createGlobe> | null = null;
    let rafId = 0;

    try {
      globe = createGlobe(canvas, {
        devicePixelRatio: dpr,
        width: size * dpr,
        height: size * dpr,
        phi: phiRef.current,
        theta: 0.24,
        dark: 1,
        diffuse: 1.38,
        mapSamples: 14000,
        mapBrightness: 6.4,
        mapBaseBrightness: 0.08,
        // Deep Midnight Navy base + Champagne Bullion markers + Warm Gold rim glow
        baseColor: [0.08, 0.13, 0.24],
        markerColor: [0.95, 0.9, 0.67],
        glowColor: [0.22, 0.18, 0.08],
        arcColor: [0.83, 0.69, 0.22],
        arcWidth: 0.55,
        arcHeight: 0.26,
        markerElevation: 0.02,
        markers: hubs.map((h) => ({
          location: [h.lat, h.lng],
          size: h.primary ? 0.075 : 0.048,
          color: h.primary ? [1, 0.96, 0.82] : [0.83, 0.69, 0.22],
        })),
        arcs: hubs.slice(1, 4).map((target) => ({
          from: [primaryHub.lat, primaryHub.lng],
          to: [target.lat, target.lng],
          color: [0.95, 0.9, 0.67],
        })),
      });

      const tick = () => {
        if (!pointerDownRef.current) {
          const speed = isLockedRef.current ? 0.0085 : 0.0042;
          phiRef.current += speed + velocityRef.current;
          velocityRef.current *= 0.93;
        }
        globe?.update({
          phi: phiRef.current,
          glowColor: isLockedRef.current ? [0.3, 0.24, 0.1] : [0.2, 0.16, 0.07],
        });
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      setUseWebGL(false);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      globe?.destroy();
    };
  }, [useWebGL, size, hubs]);

  // High-DPI 2D Canvas Sovereign Globe Fallback (when WebGL is disabled/unavailable)
  useEffect(() => {
    if (useWebGL) return undefined;
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let t = 0;
    const tilt = 0.24;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);

    const project = (px: number, py: number, pz: number, phi: number, r: number, cx: number, cy: number) => {
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      const rx = px * cosP - pz * sinP;
      const rz = px * sinP + pz * cosP;
      const ty = py * cosT - rz * sinT;
      const tz = py * sinT + rz * cosT;
      return { sx: cx + rx * r, sy: cy - ty * r, depth: tz };
    };

    const draw = () => {
      t += 0.025;
      if (!pointerDownRef.current) {
        const speed = isLockedRef.current ? 0.0085 : 0.0042;
        phiRef.current += speed + velocityRef.current;
        velocityRef.current *= 0.93;
      }

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const radius = size * 0.39;

      const halo = ctx.createRadialGradient(cx - radius * 0.25, cy - radius * 0.25, radius * 0.2, cx, cy, radius * 1.24);
      halo.addColorStop(0, 'rgba(21, 34, 62, 0.72)');
      halo.addColorStop(0.68, 'rgba(8, 13, 26, 0.88)');
      halo.addColorStop(0.92, 'rgba(212, 175, 55, 0.16)');
      halo.addColorStop(1, 'rgba(212, 175, 55, 0)');
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.22, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.fill();

      const core = ctx.createRadialGradient(cx - radius * 0.38, cy - radius * 0.38, radius * 0.05, cx, cy, radius);
      core.addColorStop(0, 'rgba(30, 46, 82, 0.78)');
      core.addColorStop(0.55, 'rgba(10, 17, 32, 0.94)');
      core.addColorStop(1, 'rgba(4, 7, 13, 0.99)');
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.fill();

      const phi = phiRef.current;
      for (const pt of fallbackSphere.points) {
        const p = project(pt.x, pt.y, pt.z, phi, radius, cx, cy);
        if (p.depth > -0.2) {
          const vis = Math.max(0, (p.depth + 0.2) / 1.2);
          if (pt.isLand) {
            const twinkle = 0.82 + 0.18 * Math.sin(t * 1.6 + pt.seed);
            const alpha = vis * 0.92 * twinkle;
            ctx.fillStyle = p.depth > 0.55 ? `rgba(243, 229, 171, ${alpha})` : `rgba(212, 175, 55, ${alpha * 0.85})`;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, p.depth > 0.4 ? 1.45 : 1.1, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.depth > 0) {
            ctx.fillStyle = `rgba(142, 155, 174, ${vis * 0.17})`;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, 0.75, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      fallbackSphere.arcs.forEach((segs, idx) => {
        ctx.beginPath();
        let started = false;
        for (const s of segs) {
          const p = project(s.x, s.y, s.z, phi, radius, cx, cy);
          if (p.depth > -0.05) {
            if (!started) {
              ctx.moveTo(p.sx, p.sy);
              started = true;
            } else {
              ctx.lineTo(p.sx, p.sy);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = isLockedRef.current ? 'rgba(243, 229, 171, 0.52)' : 'rgba(212, 175, 55, 0.30)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        const pkt = segs[Math.floor((t * 8 + idx * 7) % segs.length)];
        if (pkt) {
          const pp = project(pkt.x, pkt.y, pkt.z, phi, radius, cx, cy);
          if (pp.depth > 0.05) {
            ctx.beginPath();
            ctx.arc(pp.sx, pp.sy, 1.9, 0, Math.PI * 2);
            ctx.fillStyle = '#F3E5AB';
            ctx.fill();
          }
        }
      });

      fallbackSphere.beacons.forEach((b, idx) => {
        const p = project(b.x, b.y, b.z, phi, radius, cx, cy);
        if (p.depth > 0.05) {
          const pulse = (Math.sin(t * 2.4 + idx * 1.4) + 1) * 0.5;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, b.primary ? 4 + pulse * 6.5 : 2.5 + pulse * 4, 0, Math.PI * 2);
          ctx.strokeStyle = b.primary
            ? `rgba(243, 229, 171, ${(1 - pulse) * 0.75})`
            : `rgba(212, 175, 55, ${(1 - pulse) * 0.55})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(p.sx, p.sy, b.primary ? 2.6 : 1.9, 0, Math.PI * 2);
          ctx.fillStyle = b.primary ? '#FFF6D6' : '#F3E5AB';
          ctx.fill();
        }
      });

      const rim = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
      rim.addColorStop(0, 'rgba(243, 229, 171, 0.62)');
      rim.addColorStop(0.45, 'rgba(212, 175, 55, 0.20)');
      rim.addColorStop(1, 'rgba(212, 175, 55, 0.36)');
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.15;
      ctx.stroke();

      rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [useWebGL, size, fallbackSphere]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownRef.current = true;
    lastXRef.current = e.clientX;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDownRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    phiRef.current += dx * 0.011;
    velocityRef.current = dx * 0.0035;
  };

  const onPointerUp = () => {
    pointerDownRef.current = false;
  };

  return (
    <div
      className={`mf-globe-touch ${className}`.trim()}
      style={{ width: size, height: size }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      title="ลากเพื่อหมุนลูกโลกวิสัยทัศน์ (Bangkok · Zurich · NYC · Tokyo)"
      aria-label="ลูกโลกวิสัยทัศน์การเงินระดับโลก"
    >
      {useWebGL ? (
        <canvas
          ref={webglCanvasRef}
          width={size * 2}
          height={size * 2}
          style={{ width: size, height: size, display: 'block' }}
        />
      ) : (
        <canvas
          ref={fallbackCanvasRef}
          style={{ width: size, height: size, display: 'block' }}
        />
      )}
    </div>
  );
};

export default ManifestGlobe;
