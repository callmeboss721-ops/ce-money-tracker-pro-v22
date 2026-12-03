import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import {
  parseEmvSlipQr,
  parseSlipOcrText,
  classifyAndEnrichSlip,
  findSlipDuplicate,
} from '../src/lib/slipIntelligence.js';
import { logger } from './logger.js';

const execFileAsync = promisify(execFile);

function detectMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp';
  return 'image/jpeg';
}

/** Decode PNG or JPEG buffer into { data: Uint8ClampedArray, width, height } for pure-JS QR scanning. */
function decodePixels(imgBuf, mime) {
  try {
    if (mime === 'image/png') {
      const png = PNG.sync.read(imgBuf);
      return { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
    }
    if (mime === 'image/jpeg') {
      const raw = jpeg.decode(imgBuf, { useTArray: true, maxMemoryUsageInMB: 128 });
      return { data: new Uint8ClampedArray(raw.data), width: raw.width, height: raw.height };
    }
  } catch (err) {
    logger.warn(`Slip pixel decode warning: ${err.message}`);
  }
  return null;
}

/** Extract a sub-rectangle and optionally nearest-neighbor upscale by `scale` (great for tiny corner Mini-QRs). */
function cropAndScaleRgba(src, rx0, ry0, rx1, ry1, scale = 1) {
  const x0 = Math.max(0, Math.floor(src.width * rx0));
  const y0 = Math.max(0, Math.floor(src.height * ry0));
  const x1 = Math.min(src.width, Math.ceil(src.width * rx1));
  const y1 = Math.min(src.height, Math.ceil(src.height * ry1));
  const cw = Math.max(1, x1 - x0);
  const ch = Math.max(1, y1 - y0);
  const dw = cw * scale;
  const dh = ch * scale;
  const out = new Uint8ClampedArray(dw * dh * 4);

  for (let dy = 0; dy < dh; dy++) {
    const sy = y0 + Math.floor(dy / scale);
    for (let dx = 0; dx < dw; dx++) {
      const sx = x0 + Math.floor(dx / scale);
      const si = (sy * src.width + sx) * 4;
      const di = (dy * dw + dx) * 4;
      out[di] = src.data[si];
      out[di + 1] = src.data[si + 1];
      out[di + 2] = src.data[si + 2];
      out[di + 3] = 255;
    }
  }
  return { data: out, width: dw, height: dh };
}

/** Scan full image + 5 strategic regions (with 2x upscale on corners) for Thai Bank Mini-QR. */
export function scanQrFromBuffer(imgBuf, mime) {
  const px = decodePixels(imgBuf, mime);
  if (!px) return null;

  const regions = [
    px,
    cropAndScaleRgba(px, 0.42, 0.45, 1.0, 1.0, 2), // bottom-right 2x (KBANK, SCB, KTB, BBL mini-QR)
    cropAndScaleRgba(px, 0.0, 0.45, 0.58, 1.0, 2), // bottom-left 2x (TTB, BAY, TrueMoney)
    cropAndScaleRgba(px, 0.0, 0.48, 1.0, 1.0, 1),  // bottom half
    cropAndScaleRgba(px, 0.42, 0.0, 1.0, 0.55, 2), // top-right 2x
    cropAndScaleRgba(px, 0.15, 0.2, 0.85, 0.85, 1), // center
  ];

  for (const reg of regions) {
    if (reg.width < 24 || reg.height < 24 || reg.width > 4200 || reg.height > 4200) continue;
    try {
      const hit = jsQR(reg.data, reg.width, reg.height, { inversionAttempts: 'attemptBoth' });
      if (hit?.data) {
        const parsed = parseEmvSlipQr(hit.data);
        if (parsed) return parsed;
      }
    } catch {
      /* continue next crop */
    }
  }
  return null;
}

/** Optional Gemini 2.5 Flash Vision structured extractor for Thai slips, receipts & crypto screenshots. */
async function extractWithGeminiVision(imgBuf, mime, apiKey) {
  if (!apiKey) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9500);
  try {
    const prompt = `You are a precision Thai financial slip & receipt parser. Extract JSON from this image (Thai bank e-slip, TrueMoney slip, paper receipt like 7-Eleven/PEA/MEA/PTT, or USDT/Binance transfer screenshot).
Rules:
- Never confuse "ค่าธรรมเนียม 0.00" (fee) with the main transaction amount.
- Convert Buddhist Era years (e.g., 2569 or 69) to Gregorian CE year (2026) in ISO 8601 format (+07:00).
- Return ONLY valid JSON with keys:
{
  "amount": number | null,
  "currency": "THB" | "USDT" | "USD" | "EUR" | "JPY",
  "fee": number,
  "dateIso": string | null,
  "reference": string | null,
  "senderName": string | null,
  "senderBankCode": "KBANK"|"SCB"|"BBL"|"KTB"|"BAY"|"TTB"|"GSB"|"MAKE"|"KTC"|"TRUEMONEY"|"BINANCE"|"BITKUB"|"USDT"|null,
  "senderLast4": string | null,
  "receiverName": string | null,
  "receiverBankCode": "KBANK"|"SCB"|"BBL"|"KTB"|"BAY"|"TTB"|"GSB"|"MAKE"|"KTC"|"TRUEMONEY"|"PROMPTPAY"|"BINANCE"|"BITKUB"|"USDT"|null,
  "receiverLast4": string | null,
  "memo": string | null,
  "merchantHint": string | null
}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType: mime, data: imgBuf.toString('base64') } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson);
    return parsed && typeof parsed === 'object' ? { ...parsed, visionSource: 'gemini' } : null;
  } catch (err) {
    clearTimeout(timer);
    logger.warn(`Gemini Vision fallback to local OCR: ${err.message}`);
    return null;
  }
}

let tesseractAvailable = null;
let wasmWorkerPromise = null;

async function extractWithWasmTesseract(imgBuf) {
  let timer;
  try {
    const job = (async () => {
      if (!wasmWorkerPromise) {
        wasmWorkerPromise = (async () => {
          const mod = await import('tesseract.js');
          const createWorker = mod.createWorker || mod.default?.createWorker;
          return createWorker('tha+eng', 1, { cachePath: os.tmpdir() });
        })().catch((err) => {
          wasmWorkerPromise = null;
          throw err;
        });
      }
      const worker = await wasmWorkerPromise;
      const { data } = await worker.recognize(imgBuf);
      const text = String(data?.text || '');
      if (!text.trim()) return null;
      const parsed = parseSlipOcrText(text);
      return { ...parsed, rawOcrText: text, visionSource: 'tesseract_wasm' };
    })();

    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), 12000);
    });

    return await Promise.race([job, timeout]);
  } catch (err) {
    wasmWorkerPromise = null;
    logger.warn(`WASM Tesseract OCR fallback warning: ${err.message}`);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Fast local Thai+English OCR via native `tesseract` CLI, falling back to Node WASM `tesseract.js` on Vercel Serverless. */
async function extractWithLocalTesseract(imgBuf, mime) {
  if (tesseractAvailable !== false) {
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const tmpFile = path.join(os.tmpdir(), `ce-slip-${crypto.randomUUID()}.${ext}`);
    try {
      fs.writeFileSync(tmpFile, imgBuf, { mode: 0o600 });
      const { stdout } = await execFileAsync('tesseract', [tmpFile, 'stdout', '-l', 'tha+eng', '--psm', '6'], {
        timeout: 18000,
        maxBuffer: 2 * 1024 * 1024,
        env: { ...process.env, OMP_THREAD_LIMIT: '1' },
      });
      tesseractAvailable = true;
      const parsed = parseSlipOcrText(stdout);
      return { ...parsed, rawOcrText: stdout, visionSource: 'tesseract' };
    } catch (err) {
      if (err.code === 'ENOENT') tesseractAvailable = false;
      else return null;
    } finally {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        /* ignore */
      }
    }
  }
  return extractWithWasmTesseract(imgBuf);
}

/**
 * Full Server Hybrid Slip & Receipt Analyzer:
 * 1. SHA-256 slipHash
 * 2. Pure-JS EMVCo Mini-QR TLV decode (100% exact Bank Code + Reference ID)
 * 3. Gemini 2.5 Flash Vision (if key provided) OR local Tesseract Thai+Eng OCR
 * 4. Owner Identity Auto-Classification + Counterparty Memory + Zero-Duplicate Guard
 */
export async function analyzeSlipBuffer(imgBuf, { settings = {}, wallets = [], counterpartyRules = [], activeTransactions = [], user = null, geminiApiKey = '' } = {}) {
  const mime = detectMime(imgBuf);
  const slipHash = crypto.createHash('sha256').update(imgBuf).digest('hex');

  const qr = scanQrFromBuffer(imgBuf, mime);
  const effectiveKey = String(geminiApiKey || settings?.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

  let vision = effectiveKey ? await extractWithGeminiVision(imgBuf, mime, effectiveKey) : null;
  if (!vision || !(vision.amount > 0)) {
    const ocr = await extractWithLocalTesseract(imgBuf, mime);
    if (ocr) {
      vision = {
        ...ocr,
        ...(vision || {}),
        amount: vision?.amount > 0 ? vision.amount : ocr.amount,
        senderName: vision?.senderName || ocr.senderName,
        receiverName: vision?.receiverName || ocr.receiverName,
        dateIso: vision?.dateIso || ocr.dateIso,
        memo: vision?.memo || ocr.memo,
      };
    }
  }

  const mergedRaw = {
    ...(vision || {}),
    // Mini-QR TLV reference & sending bank code are cryptographically exact — always prefer them when present!
    reference: qr?.reference || vision?.reference || '',
    senderBankCode: qr?.senderBankCode || vision?.senderBankCode || null,
    amount: vision?.amount > 0 ? Number(vision.amount) : qr?.amount > 0 ? Number(qr.amount) : null,
    dateHint: qr?.dateHint || null,
    slipHash,
  };

  const enriched = classifyAndEnrichSlip(mergedRaw, { settings, wallets, counterpartyRules, user });
  const dupInfo = findSlipDuplicate(enriched, activeTransactions);

  return {
    ...enriched,
    qrDetected: Boolean(qr?.isThaiSlipQr || qr?.reference),
    visionSource: vision?.visionSource || (qr ? 'qr_only' : 'none'),
    duplicate: dupInfo.duplicate,
    duplicateReason: dupInfo.reason,
  };
}
