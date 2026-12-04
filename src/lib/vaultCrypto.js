/**
 * Zero-Knowledge Client-Side Vault Encryption Engine
 * Uses Web Crypto API: PBKDF2-HMAC-SHA256 (120,000 iterations) + AES-256-GCM.
 * Plaintext Seed Phrases, API Keys, and Secrets NEVER leave browser memory.
 */

const VERIFIER_MAGIC = 'CE_VAULT_VERIFIED_V1';
const PBKDF2_ITERATIONS = 120000;

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function deriveVaultKey(passphrase, saltB64) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(passphrase || '')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: b64ToBytes(saltB64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptVaultPayload(cryptoKey, payloadObj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(JSON.stringify(payloadObj || {}));
  const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, plainBytes);
  return {
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(ctBuf)),
  };
}

export async function decryptVaultPayload(cryptoKey, cipher) {
  if (!cipher?.iv || !cipher?.ct) return {};
  const ptBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(cipher.iv) },
    cryptoKey,
    b64ToBytes(cipher.ct),
  );
  const jsonStr = new TextDecoder().decode(ptBuf);
  return JSON.parse(jsonStr);
}

export async function setupNewVault(passphrase, passwordHint = '') {
  const cleanPass = String(passphrase || '');
  if (cleanPass.length < 4) {
    throw new Error('กรุณาตั้งรหัสตู้เซฟอย่างน้อย 4 ตัวอักษร');
  }
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = bytesToB64(saltBytes);
  const key = await deriveVaultKey(cleanPass, salt);
  const verifier = await encryptVaultPayload(key, { magic: VERIFIER_MAGIC });
  return {
    key,
    vaultBox: {
      version: 1,
      salt,
      verifier,
      passwordHint: String(passwordHint || '').trim().slice(0, 160),
      items: [],
    },
  };
}

export async function unlockExistingVault(passphrase, vaultBox) {
  if (!vaultBox?.salt || !vaultBox?.verifier) {
    throw new Error('ยังไม่ได้ตั้งค่าตู้เซฟ');
  }
  try {
    const key = await deriveVaultKey(String(passphrase || ''), vaultBox.salt);
    const check = await decryptVaultPayload(key, vaultBox.verifier);
    if (check?.magic !== VERIFIER_MAGIC) {
      throw new Error('invalid');
    }
    return key;
  } catch {
    throw new Error('รหัสตู้เซฟไม่ถูกต้อง — ลองดูคำใบ้กันลืมด้านล่าง');
  }
}

export async function reencryptVaultBox(oldKey, vaultBox, newPassphrase, newHint) {
  const cleanPass = String(newPassphrase || '');
  if (cleanPass.length < 4) {
    throw new Error('กรุณาตั้งรหัสใหม่อย่างน้อย 4 ตัวอักษร');
  }
  const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
  const newKey = await deriveVaultKey(cleanPass, salt);
  const verifier = await encryptVaultPayload(newKey, { magic: VERIFIER_MAGIC });

  const nextItems = [];
  for (const it of vaultBox?.items || []) {
    let plain = {};
    if (it.cipher) {
      plain = await decryptVaultPayload(oldKey, it.cipher);
    }
    const cipher = await encryptVaultPayload(newKey, plain);
    nextItems.push({ ...it, cipher });
  }

  return {
    key: newKey,
    vaultBox: {
      version: 1,
      salt,
      verifier,
      passwordHint: String(newHint ?? vaultBox?.passwordHint ?? '').trim().slice(0, 160),
      items: nextItems,
    },
  };
}

/**
 * Parses pasted Seed Phrases cleanly — strips leading numbers ("1. abandon", "#01 abandon", "1) abandon"),
 * commas, newlines, or extra spaces into a clean array of lowercase words.
 */
export function parseSeedWords(rawInput) {
  if (!rawInput) return [];
  return String(rawInput)
    .replace(/[\r\n,;]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((tok) => tok.replace(/^(?:#?\d+[.):-]?)/, '').trim().toLowerCase())
    .filter(Boolean);
}
