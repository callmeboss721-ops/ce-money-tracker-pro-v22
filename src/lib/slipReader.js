import jsQR from 'jsqr';
import { getAuthHeaders } from './api';
import { resolveCloudApiUrl } from './cloudConnectors';
import {
  parseEmvSlipQr,
  classifyAndEnrichSlip,
  findSlipDuplicate,
} from './slipIntelligence';

/**
 * Pure-JS SHA-256 fallback for `file://` or non-secure WebViews where `crypto.subtle` is unavailable,
 * guaranteeing identical 64-char hex `slipHash` across Standalone HTML, Browser, and Server.
 */
function sha256PureJs(bytes) {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);

  const l = bytes.length;
  const bitLenHi = Math.floor((l * 8) / 0x100000000);
  const bitLenLo = (l * 8) >>> 0;
  const padLen = ((l + 9 + 63) & ~63);
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[l] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padLen - 8, bitLenHi, false);
  dv.setUint32(padLen - 4, bitLenLo, false);

  const W = new Uint32Array(64);
  for (let i = 0; i < padLen; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = dv.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map((x) => x.toString(16).padStart(8, '0')).join('');
}

export async function computeSlipHash(blob) {
  const buf = await blob.arrayBuffer();
  try {
    if (globalThis.crypto?.subtle?.digest) {
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    /* fallback to pure JS SHA-256 */
  }
  return sha256PureJs(new Uint8Array(buf));
}

function loadImageElement(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('ไม่สามารถเปิดไฟล์รูปภาพได้'));
    };
    img.src = url;
  });
}

/** Scan Thai Bank Mini-QR in Browser / Standalone HTML using native BarcodeDetector + multi-crop jsQR. */
export async function scanSlipQrInBrowser(blob) {
  const img = await loadImageElement(blob);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;

  // 1. Try native hardware-accelerated BarcodeDetector first if supported
  if (typeof globalThis.BarcodeDetector === 'function') {
    try {
      const detector = new globalThis.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(img);
      for (const c of codes || []) {
        if (c?.rawValue) {
          const parsed = parseEmvSlipQr(c.rawValue);
          if (parsed) return parsed;
        }
      }
    } catch {
      /* fallback to jsQR */
    }
  }

  // 2. Pure-JS jsQR across full image + zoomed corner quadrants (works 100% offline & in sandboxed iframes)
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;

  const crops = [
    { x: 0, y: 0, cw: w, ch: h, scale: Math.min(1, 1400 / Math.max(w, h)) },
    { x: Math.floor(w * 0.42), y: Math.floor(h * 0.45), cw: Math.ceil(w * 0.58), ch: Math.ceil(h * 0.55), scale: 2 },
    { x: 0, y: Math.floor(h * 0.45), cw: Math.ceil(w * 0.58), ch: Math.ceil(h * 0.55), scale: 2 },
    { x: 0, y: Math.floor(h * 0.48), cw: w, ch: Math.ceil(h * 0.52), scale: 1 },
    { x: Math.floor(w * 0.42), y: 0, cw: Math.ceil(w * 0.58), ch: Math.ceil(h * 0.55), scale: 2 },
  ];

  for (const c of crops) {
    const dw = Math.max(24, Math.min(2400, Math.round(c.cw * c.scale)));
    const dh = Math.max(24, Math.min(2400, Math.round(c.ch * c.scale)));
    canvas.width = dw;
    canvas.height = dh;
    ctx.clearRect(0, 0, dw, dh);
    ctx.drawImage(img, c.x, c.y, c.cw, c.ch, 0, 0, dw, dh);
    const imgData = ctx.getImageData(0, 0, dw, dh);
    const hit = jsQR(imgData.data, dw, dh, { inversionAttempts: 'attemptBoth' });
    if (hit?.data) {
      const parsed = parseEmvSlipQr(hit.data);
      if (parsed) return parsed;
    }
  }
  return null;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const s = String(fr.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

async function callDirectGeminiInStandalone(blob, apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return null;
  const prompt = `Extract JSON from this Thai bank slip, receipt, or crypto screenshot. Never confuse fee (0.00) with amount. Convert BE year (2569/69) to CE (2026) ISO string. Keys: {"amount":number|null,"currency":"THB"|"USDT"|"USD","fee":number,"dateIso":string|null,"reference":string|null,"senderName":string|null,"senderBankCode":string|null,"senderLast4":string|null,"receiverName":string|null,"receiverBankCode":string|null,"receiverLast4":string|null,"memo":string|null,"merchantHint":string|null}`;
  try {
    const [{ GoogleGenAI }, b64] = await Promise.all([
      import('@google/genai'),
      blobToBase64(blob),
    ]);
    try {
      const client = new GoogleGenAI({ apiKey: cleanKey });
      const interaction = await client.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          { type: 'text', text: prompt },
          { type: 'image', data: b64, mime_type: blob.type || 'image/jpeg' },
        ],
      });
      const txt = (interaction?.output_text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      if (txt) return { ...JSON.parse(txt), visionSource: 'gemini-4-hydrogen' };
    } catch {
      /* fallback to gemini-flash-latest REST */
    }
    for (const modelName of ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest']) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-goog-api-key': cleanKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: blob.type || 'image/jpeg', data: b64 } }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
          }),
        });
        if (!r.ok) continue;
        const d = await r.json();
        const txt = (d?.candidates?.[0]?.content?.parts?.[0]?.text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        if (txt) return { ...JSON.parse(txt), visionSource: modelName };
      } catch {
        /* try next model */
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Analyze a single slip/receipt image File/Blob in Browser, Static Cloud Host, or Standalone mode.
 */
export async function analyzeSlipClient(file, { isStandalone = false, settings = {}, wallets = [], counterpartyRules = [], activeTransactions = [], user = null } = {}) {
  const [slipHash, localQr] = await Promise.all([
    computeSlipHash(file),
    scanSlipQrInBrowser(file).catch(() => null),
  ]);

  const isOfflineStandaloneFile =
    typeof window !== 'undefined' && (window.__CE_STANDALONE__ || window.location.protocol === 'file:');

  // 1. Call server/Vercel `/api/slips/analyze` (works on Vercel, localhost, Base44 Hosting & GitHub Pages!)
  if (!isOfflineStandaloneFile || !isStandalone) {
    try {
      const extraHeaders = {
        'Content-Type': file.type || 'image/jpeg',
        'X-File-Name': encodeURIComponent(file.name || 'slip.jpg'),
      };
      if (settings?.geminiApiKey) {
        extraHeaders['X-Gemini-Key'] = String(settings.geminiApiKey).trim();
      }
      const res = await fetch(resolveCloudApiUrl('api/slips/analyze'), {
        method: 'POST',
        headers: getAuthHeaders(extraHeaders),
        credentials: 'include',
        body: file,
      });
      if (res.ok) {
        const serverData = await res.json();
        if (localQr?.reference && !serverData.reference) {
          serverData.reference = localQr.reference;
          serverData.qrDetected = true;
        }
        if (localQr?.senderBankCode && !serverData.senderBankCode) {
          serverData.senderBankCode = localQr.senderBankCode;
        }
        return serverData;
      }
    } catch {
      /* fallback to client-side intelligence */
    }
  }

  // 2. Standalone / Offline fallback: local Mini-QR + optional Gemini key if configured
  const vision = settings?.geminiApiKey ? await callDirectGeminiInStandalone(file, settings.geminiApiKey) : null;
  const mergedRaw = {
    ...(vision || {}),
    reference: localQr?.reference || vision?.reference || '',
    senderBankCode: localQr?.senderBankCode || vision?.senderBankCode || null,
    amount: vision?.amount > 0 ? Number(vision.amount) : localQr?.amount > 0 ? Number(localQr.amount) : null,
    dateHint: localQr?.dateHint || null,
    slipHash,
  };

  const enriched = classifyAndEnrichSlip(mergedRaw, { settings, wallets, counterpartyRules, user });
  const dupInfo = findSlipDuplicate(enriched, activeTransactions);

  return {
    ...enriched,
    qrDetected: Boolean(localQr?.isThaiSlipQr || localQr?.reference),
    visionSource: vision?.visionSource || (localQr ? 'qr_only' : 'none'),
    duplicate: dupInfo.duplicate,
    duplicateReason: dupInfo.reason,
  };
}
