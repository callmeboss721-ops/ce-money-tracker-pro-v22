/**
 * Isomorphic Multi-Coin Market Rate & Public Read-Only On-Chain Balance Engine
 * Works in Node.js (server/index.js) and Browser / Standalone HTML (zero API key required).
 */

export const WALLET_CURRENCIES = [
  { code: 'THB', label: 'บาท (THB)', decimals: 2, isCrypto: false },
  { code: 'USDT', label: 'USDT', decimals: 4, isCrypto: true },
  { code: 'USDC', label: 'USDC', decimals: 4, isCrypto: true },
  { code: 'USD', label: 'ดอลลาร์ (USD)', decimals: 2, isCrypto: false },
  { code: 'BTC', label: 'Bitcoin (BTC)', decimals: 8, isCrypto: true },
  { code: 'ETH', label: 'Ethereum (ETH)', decimals: 6, isCrypto: true },
  { code: 'SOL', label: 'Solana (SOL)', decimals: 4, isCrypto: true },
  { code: 'BNB', label: 'BNB', decimals: 4, isCrypto: true },
  { code: 'XRP', label: 'XRP', decimals: 4, isCrypto: true },
  { code: 'TRX', label: 'TRX', decimals: 2, isCrypto: true },
];

export const DEFAULT_MARKET_RATES_THB = {
  USDT: 34.0,
  USDC: 34.0,
  USD: 34.0,
  BTC: 2950000,
  ETH: 92000,
  SOL: 5200,
  BNB: 21500,
  XRP: 78,
  TRX: 8.2,
};

export function currencyDecimals(code = 'THB') {
  const c = String(code || 'THB').toUpperCase();
  if (c === 'BTC') return 8;
  if (c === 'ETH') return 6;
  if (['USDT', 'USDC', 'SOL', 'BNB', 'XRP'].includes(c)) return 4;
  return 2;
}

export function roundByCurrency(n, code = 'THB') {
  const dec = currencyDecimals(code);
  const factor = 10 ** dec;
  return Math.round((Number(n || 0) + Number.EPSILON) * factor) / factor;
}

export function sanitizeWalletCurrency(code) {
  const clean = String(code || 'THB').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (!clean) return 'THB';
  return clean;
}

/**
 * Dual-Source Live Market Rates in THB:
 * 1) CoinGecko Simple Price API (THB + USD)
 * 2) Coinbase v2 Exchange Rates (?currency=THB) automatic fallback
 */
export async function fetchLiveMarketRatesTHB() {
  const out = {};
  let source = null;

  // Source 1: CoinGecko
  try {
    const cgUrl =
      'https://api.coingecko.com/api/v3/simple/price?ids=tether,usd-coin,bitcoin,ethereum,solana,binancecoin,ripple,tron&vs_currencies=thb,usd';
    const res = await fetch(cgUrl, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const j = await res.json();
      if (j?.tether?.thb > 0) out.USDT = Math.round(j.tether.thb * 100) / 100;
      if (j?.['usd-coin']?.thb > 0) out.USDC = Math.round(j['usd-coin'].thb * 100) / 100;
      if (j?.tether?.thb > 0 && j?.tether?.usd > 0) {
        out.USD = Math.round((j.tether.thb / j.tether.usd) * 100) / 100;
      }
      if (j?.bitcoin?.thb > 0) out.BTC = Math.round(j.bitcoin.thb * 100) / 100;
      if (j?.ethereum?.thb > 0) out.ETH = Math.round(j.ethereum.thb * 100) / 100;
      if (j?.solana?.thb > 0) out.SOL = Math.round(j.solana.thb * 100) / 100;
      if (j?.binancecoin?.thb > 0) out.BNB = Math.round(j.binancecoin.thb * 100) / 100;
      if (j?.ripple?.thb > 0) out.XRP = Math.round(j.ripple.thb * 100) / 100;
      if (j?.tron?.thb > 0) out.TRX = Math.round(j.tron.thb * 1000) / 1000;
      if (Object.keys(out).length >= 4) source = 'coingecko';
    }
  } catch {
    /* fall through to Coinbase */
  }

  // Source 2: Coinbase Exchange Rates (fills any missing symbols or acts as primary if CoinGecko throttles)
  if (!source || !out.BTC || !out.USDT) {
    try {
      const cbRes = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=THB', {
        signal: AbortSignal.timeout(6000),
      });
      if (cbRes.ok) {
        const cj = await cbRes.json();
        const r = cj?.data?.rates || {};
        for (const sym of ['USD', 'USDT', 'USDC', 'BTC', 'ETH', 'SOL', 'BNB', 'XRP']) {
          if (!out[sym] && Number(r[sym]) > 0) {
            const thbVal = 1 / Number(r[sym]);
            out[sym] = sym === 'XRP' || sym === 'USDT' || sym === 'USDC' || sym === 'USD'
              ? Math.round(thbVal * 100) / 100
              : Math.round(thbVal * 100) / 100;
          }
        }
        if (!source && Object.keys(out).length > 0) source = 'coinbase';
      }
    } catch {
      /* ignore */
    }
  }

  if (!Object.keys(out).length) return null;
  return {
    rates: out,
    source: source || 'live',
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 100% Read-Only Public On-Chain Balance Reader (SOL / ETH / BNB / BTC).
 * Strictly rejects seed phrases or private keys for user safety.
 */
export async function fetchPublicAddressBalance(rawAddress, preferredCurrency = 'SOL') {
  const addr = String(rawAddress || '').trim();
  if (!addr) throw new Error('กรุณาวาง Public Wallet Address');

  // Security guard: reject multi-word seed phrases or 64-char hex private keys
  if (/\s/.test(addr) && addr.split(/\s+/).length >= 6) {
    throw new Error('เพื่อความปลอดภัย กรุณาใส่เฉพาะ Public Address เท่านั้น (ห้ามใส่ Seed Phrase)');
  }
  if (/^[0-9a-fA-F]{64}$/.test(addr)) {
    throw new Error('เพื่อความปลอดภัย กรุณาใส่เฉพาะ Public Address เท่านั้น (ห้ามใส่ Private Key)');
  }

  // 1. EVM Address (0x... 42 chars) -> ETH or BNB
  if (/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    const isBnb = preferredCurrency === 'BNB';
    const rpc = isBnb ? 'https://bsc-rpc.publicnode.com' : 'https://ethereum-rpc.publicnode.com';
    const res = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [addr, 'latest'] }),
      signal: AbortSignal.timeout(7000),
    });
    const j = await res.json();
    if (!j?.result) throw new Error('ไม่สามารถอ่านยอดจากเครือข่าย EVM ได้');
    const wei = BigInt(j.result);
    const whole = Number(wei / 1000000000000n) / 1e6;
    const cur = isBnb ? 'BNB' : 'ETH';
    return { balance: roundByCurrency(whole, cur), currency: cur, chain: isBnb ? 'BNB Smart Chain' : 'Ethereum' };
  }

  // 2. Bitcoin Address (bc1..., 1..., 3...)
  if (/^(bc1[a-zA-HJ-NP-Z0-9]{25,89}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(addr)) {
    const res = await fetch(`https://mempool.space/api/address/${encodeURIComponent(addr)}`, {
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error('ไม่พบที่อยู่ Bitcoin นี้บนเครือข่าย');
    const j = await res.json();
    const funded = Number(j?.chain_stats?.funded_txo_sum || 0) + Number(j?.mempool_stats?.funded_txo_sum || 0);
    const spent = Number(j?.chain_stats?.spent_txo_sum || 0) + Number(j?.mempool_stats?.spent_txo_sum || 0);
    const btc = Math.max(0, (funded - spent) / 1e8);
    return { balance: roundByCurrency(btc, 'BTC'), currency: 'BTC', chain: 'Bitcoin' };
  }

  // 3. Solana Base58 Address (32..44 chars) -> Phantom / Solflare
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) {
    const rpcs = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
    let lamports = null;
    for (const rpc of rpcs) {
      try {
        const res = await fetch(rpc, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [addr] }),
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;
        const j = await res.json();
        if (typeof j?.result?.value === 'number') {
          lamports = j.result.value;
          break;
        }
      } catch {
        /* try next RPC */
      }
    }
    if (lamports === null) throw new Error('ไม่พบที่อยู่ Solana นี้บนเครือข่าย');
    const sol = lamports / 1e9;
    return { balance: roundByCurrency(sol, 'SOL'), currency: 'SOL', chain: 'Solana' };
  }

  throw new Error('รูปแบบ Public Address ไม่ถูกต้อง (รองรับ Solana, Ethereum/BNB 0x... และ Bitcoin bc1.../1.../3...)');
}
