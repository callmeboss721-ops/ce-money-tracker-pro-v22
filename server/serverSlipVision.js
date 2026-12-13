import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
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

const SLIP_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    amount: { type: 'number', nullable: true },
    currency: { type: 'string' },
    fee: { type: 'number' },
    dateIso: { type: 'string', nullable: true },
    reference: { type: 'string', nullable: true },
    senderName: { type: 'string', nullable: true },
    senderBankCode: { type: 'string', nullable: true },
    senderLast4: { type: 'string', nullable: true },
    receiverName: { type: 'string', nullable: true },
    receiverBankCode: { type: 'string', nullable: true },
    receiverLast4: { type: 'string', nullable: true },
    memo: { type: 'string', nullable: true },
    merchantHint: { type: 'string', nullable: true },
  },
  required: ['amount', 'currency', 'fee'],
};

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
    cropAndScaleRgba(px, 0.42, 0.45, 1.0, 1.0, 2),
    cropAndScaleRgba(px, 0.0, 0.45, 0.58, 1.0, 2),
    cropAndScaleRgba(px, 0.0, 0.48, 1.0, 1.0, 1),
    cropAndScaleRgba(px, 0.42, 0.0, 1.0, 0.55, 2),
    cropAndScaleRgba(px, 0.15, 0.2, 0.85, 0.85, 1),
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

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

async function callGeminiFlashRest({ apiKey, systemInstruction, parts, jsonMode = false }) {
  const models = [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest',
  ];
  let lastStatus = 0;

  for (const modelName of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            ...(systemInstruction
              ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
              : {}),
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: jsonMode ? 0.1 : 0.35,
              ...(jsonMode ? { responseMimeType: 'application/json', responseSchema: SLIP_RESPONSE_SCHEMA } : {}),
            },
          }),
          signal: AbortSignal.timeout(8000),
        },
      );
      lastStatus = res.status;
      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') || '';
      if (text.trim()) {
        return { text: text.trim(), model: modelName };
      }
    } catch {
      /* try next Flash model */
    }
  }
  throw new Error(`gemini-flash cascade HTTP ${lastStatus || 503}`);
}

/**
 * Gemini 4 Hydrogen + Gemini 3.5 Flash-Lite Multimodal Slip, Receipt & Crypto Transfer Extractor
 */
async function extractWithGeminiVision(imgBuf, mime, apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return null;

  const prompt = `You are a precision Thai financial slip & receipt parser. Return ONLY a JSON object with keys: amount (number|null), currency ("THB"|"USDT"|"USD"), fee (number), dateIso (string|null), reference (string|null), senderName (string|null), senderBankCode (string|null), senderLast4 (string|null), receiverName (string|null), receiverBankCode (string|null), receiverLast4 (string|null), memo (string|null), merchantHint (string|null).
Rules:
- Never confuse "ค่าธรรมเนียม 0.00" (fee) with the main transaction amount.
- Convert Buddhist Era years (e.g., 2569 or 69) to Gregorian CE year (2026) in ISO 8601 format (+07:00).
- Allowed bank/provider codes: KBANK, SCB, KKP, DIME, BBL, KTB, BAY, TTB, GSB, MAKE, KTC, TRUEMONEY, PROMPTPAY, BINANCE, BITKUB, PHANTOM, BITGET_WALLET, USDT, or null.`;

  const b64 = imgBuf.toString('base64');

  // 1. Primary: @google/genai gemini-4-hydrogen Interactions API (bounded to 7.5s)
  try {
    const client = new GoogleGenAI({ apiKey: cleanKey });
    const interaction = await Promise.race([
      client.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          { type: 'text', text: prompt },
          { type: 'image', data: b64, mime_type: mime },
        ],
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('gemini-4-hydrogen timeout')), 7500)),
    ]);
    const parsed = extractJsonObject(interaction?.output_text);
    if (parsed && typeof parsed === 'object') {
      return { ...parsed, visionSource: 'gemini-4-hydrogen', interactionId: interaction?.id || null };
    }
  } catch (err) {
    logger.warn(`Gemini 4 Hydrogen Vision trying Gemini 3.5 Flash-Lite cascade: ${err.message}`);
  }

  // 2. Live Sub-2s Cascade: gemini-3.5-flash-lite / gemini-flash-lite-latest / gemini-flash-latest
  try {
    const raw = await callGeminiFlashRest({
      apiKey: cleanKey,
      parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b64 } }],
      jsonMode: true,
    });
    const parsed = extractJsonObject(raw.text);
    if (parsed && typeof parsed === 'object') {
      return { ...parsed, visionSource: raw.model, interactionId: null };
    }
  } catch (err) {
    logger.warn(`Gemini Flash Vision fallback to local OCR: ${err.message}`);
  }

  return null;
}

/**
 * Stateful Multi-Turn Gemini 4 Hydrogen Personal CFO Advisor (with sub-2s Gemini 3.5 Flash-Lite cascade).
 */
export async function generateGeminiCfoInsight({ question, financialContext, previousInteractionId = null, apiKey = '' }) {
  const cleanKey = String(apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!cleanKey) return null;

  const systemInstruction = `คุณคือ CE Personal CFO AI ผู้ช่วยผู้บริหารการเงินและพอร์ตคริปโตส่วนตัว ตอบเป็นภาษาไทยกระชับ คมชัด อ้างอิงตัวเลขเงินบาท (฿) และเปอร์เซ็นต์จริงจากข้อมูลผู้ใช้เท่านั้น ห้ามเดาตัวเลข และห้ามขอข้อมูลลับเช่น Seed Phrase`;
  const contextBlock = `ข้อมูลการเงินปัจจุบันของผู้ใช้ (JSON):\n${JSON.stringify(financialContext)}\n\nคำถามจากผู้ใช้: ${question}`;

  try {
    const client = new GoogleGenAI({ apiKey: cleanKey });
    const params = {
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: contextBlock,
    };
    if (previousInteractionId) {
      params.previous_interaction_id = String(previousInteractionId);
    }
    const interaction = await Promise.race([
      client.interactions.create(params),
      new Promise((_, reject) => setTimeout(() => reject(new Error('gemini-4-hydrogen timeout')), 7500)),
    ]);
    if (interaction?.output_text) {
      return {
        reply: interaction.output_text,
        interactionId: interaction.id || null,
        model: 'gemini-4-hydrogen',
      };
    }
  } catch (err) {
    logger.warn(`Gemini 4 Hydrogen CFO trying Gemini 3.5 Flash-Lite cascade: ${err.message}`);
  }

  const flashRes = await callGeminiFlashRest({
    apiKey: cleanKey,
    systemInstruction,
    parts: [{ text: contextBlock }],
    jsonMode: false,
  });
  return {
    reply: flashRes.text || 'ไม่สามารถสร้างคำแนะนำได้ในขณะนี้',
    interactionId: null,
    model: flashRes.model,
  };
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
 * 3. Gemini 4 Hydrogen Multimodal Interactions API (if key provided) OR local Tesseract Thai+Eng OCR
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
