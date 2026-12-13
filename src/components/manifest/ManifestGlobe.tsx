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

export const ManifestGlobe: React.FC<ManifestGlobeProps> = ({
  size = 212,
  isLocked = false,
  lightSurface = false,
  hubs = SOVEREIGN_FINANCIAL_HUBS,
  className = '',
}) => {
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerDownRef = useRef(false);
  const lastXRef = useRef(0);
  const phiRef = useRef(2.82);
  const velocityRef = useRef(0);
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;

  const [useWebGL, setUseWebGL] = useState<boolean>(false);

  useEffect(() => {
    setUseWebGL(probeWebGLSupport());
  }, []);

  const fallbackSphere = useMemo(() => {
    const numPoints = 600;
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
      const steps = 20;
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
        dark: lightSurface ? 0 : 1,
        diffuse: 1.35,
        mapSamples: 13000,
        mapBrightness: lightSurface ? 5.2 : 6.2,
        mapBaseBrightness: lightSurface ? 0.15 : 0.08,
        baseColor: lightSurface ? [0.88, 0.92, 0.98] : [0.09, 0.18, 0.36],
        markerColor: lightSurface ? [0.15, 0.39, 0.92] : [0.95, 0.9, 0.67],
        glowColor: lightSurface ? [0.82, 0.89, 1.0] : [0.14, 0.28, 0.56],
        arcColor: lightSurface ? [0.15, 0.39, 0.92] : [0.95, 0.9, 0.67],
        arcWidth: 0.5,
        arcHeight: 0.24,
        markerElevation: 0.02,
        markers: hubs.map((h) => ({
          location: [h.lat, h.lng],
          size: h.primary ? 0.07 : 0.045,
          color: lightSurface
            ? [0.15, 0.39, 0.92]
            : h.primary
              ? [1, 0.96, 0.82]
              : [0.56, 0.78, 1.0],
        })),
        arcs: hubs.slice(1, 4).map((target) => ({
          from: [primaryHub.lat, primaryHub.lng],
          to: [target.lat, target.lng],
          color: lightSurface ? [0.15, 0.39, 0.92] : [0.95, 0.9, 0.67],
        })),
      });

      const tick = () => {
        if (!pointerDownRef.current) {
          const speed = isLockedRef.current ? 0.0082 : 0.004;
          phiRef.current += speed + velocityRef.current;
          velocityRef.current *= 0.93;
        }
        globe?.update({ phi: phiRef.current });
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
  }, [useWebGL, size, hubs, lightSurface]);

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
      if (!pointerDownRef.current) {
        phiRef.current += (isLockedRef.current ? 0.0082 : 0.004) + velocityRef.current;
        velocityRef.current *= 0.93;
      }
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const radius = size * 0.39;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = lightSurface ? 'rgba(37, 99, 235, 0.08)' : 'rgba(12, 26, 54, 0.65)';
      ctx.fill();

      const phi = phiRef.current;
      for (const pt of fallbackSphere.points) {
        const p = project(pt.x, pt.y, pt.z, phi, radius, cx, cy);
        if (p.depth > -0.15 && pt.isLand) {
          const vis = Math.max(0, (p.depth + 0.15) / 1.15);
          ctx.fillStyle = lightSurface
            ? `rgba(37, 99, 235, ${vis * 0.75})`
            : `rgba(243, 229, 171, ${vis * 0.88})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, p.depth > 0.4 ? 1.35 : 1.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      fallbackSphere.arcs.forEach((segs) => {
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
        ctx.strokeStyle = lightSurface ? 'rgba(37, 99, 235, 0.32)' : 'rgba(243, 229, 171, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      });

      rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [useWebGL, size, fallbackSphere, lightSurface]);

  return (
    <div
      className={`mf-globe-touch ${className}`.trim()}
      style={{ width: size, height: size }}
      onPointerDown={(e) => {
        pointerDownRef.current = true;
        lastXRef.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!pointerDownRef.current) return;
        const dx = e.clientX - lastXRef.current;
        lastXRef.current = e.clientX;
        phiRef.current += dx * 0.011;
        velocityRef.current = dx * 0.0035;
      }}
      onPointerUp={() => {
        pointerDownRef.current = false;
      }}
      onPointerLeave={() => {
        pointerDownRef.current = false;
      }}
      title="ลากเพื่อหมุนลูกโลกวิสัยทัศน์"
      aria-label="ลูกโลกวิสัยทัศน์การเงิน"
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
