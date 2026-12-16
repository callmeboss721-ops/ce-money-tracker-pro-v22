import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  setupNewVault,
  unlockExistingVault,
  encryptVaultPayload,
  decryptVaultPayload,
} from '../src/lib/vaultCrypto.js';
import {
  WALLET_CURRENCIES,
  currencyDecimals,
  roundByCurrency,
  sanitizeWalletCurrency,
} from '../src/lib/cryptoHub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = process.env.SMOKE_OUT || '/tmp/results.json';

const startedAt = Date.now();
const checks = [];

async function runCheck(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    checks.push({ name, status: 'passed', durationMs: Date.now() - t0, detail: detail || null });
    console.log(`✓ ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    checks.push({ name, status: 'failed', durationMs: Date.now() - t0, error: String(err?.stack || err) });
    console.error(`✗ ${name}: ${err?.message || err}`);
  }
}

await runCheck('dist_bundle_and_sw_v37', async () => {
  const distHtml = path.join(ROOT, 'dist/index.html');
  const distSw = path.join(ROOT, 'dist/sw.js');
  const assetsDir = path.join(ROOT, 'dist/assets');
  assert.ok(fs.existsSync(distHtml), 'Missing dist/index.html — run npm run build first');
  assert.ok(fs.existsSync(distSw), 'Missing dist/sw.js');
  const swText = fs.readFileSync(distSw, 'utf8');
  assert.match(swText, /ce-money-tracker-v37/, 'Expected CACHE_NAME ce-money-tracker-v37 in dist/sw.js');
  const assetFiles = fs.readdirSync(assetsDir);
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));
  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
  assert.ok(jsFiles.length >= 1, 'Expected built JS bundle in dist/assets');
  assert.ok(cssFiles.length >= 1, 'Expected built CSS bundle in dist/assets');
  return { jsFiles, cssFiles };
});

await runCheck('base44_cli_config_and_3_entity_schemas', async () => {
  const cfgPath = path.join(ROOT, 'base44/config.jsonc');
  assert.ok(fs.existsSync(cfgPath), 'Missing base44/config.jsonc');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(cfg.name, 'CE Money Tracker Pro');
  const expectedEntities = [
    ['wallet.jsonc', 'Wallet'],
    ['transaction.jsonc', 'Transaction'],
    ['financial-snapshot.jsonc', 'FinancialSnapshot'],
  ];
  for (const [file, entityName] of expectedEntities) {
    const p = path.join(ROOT, 'base44/entities', file);
    assert.ok(fs.existsSync(p), `Missing base44/entities/${file}`);
    const schema = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.equal(schema.name, entityName);
    assert.equal(schema.type, 'object', `${file} must have top-level type: "object"`);
    assert.ok(schema.properties && typeof schema.properties === 'object', `${file} must have top-level properties`);
    assert.equal(schema.schema, undefined, `${file} must NOT nest schema property`);
    assert.equal(schema.rls?.read?.created_by_id, '{{user.id}}', `${file} must enforce owner-only RLS`);
  }
  return { entities: expectedEntities.map((e) => e[1]) };
});

await runCheck('hardened_firestore_rules_5_of_5_audit', async () => {
  const rulesPath = path.join(ROOT, 'firestore.rules');
  const fbJsonPath = path.join(ROOT, 'firebase.json');
  assert.ok(fs.existsSync(rulesPath), 'Missing firestore.rules');
  assert.ok(fs.existsSync(fbJsonPath), 'Missing firebase.json');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /allow list:\s*if false;/, 'Collection enumeration must be disabled');
  assert.match(rules, /notDowngradedToAnonymous\(\)/, 'Anti-downgrade check must be present');
  assert.match(rules, /request\.resource\.data\.updatedAt == request\.time/, 'Server timestamp authority required');
  assert.match(rules, /isBoundedInt\('walletsCount'/, 'Strict bounded int checks required');
  assert.doesNotMatch(rules, /\.\*Z\?\$/, 'Unbounded regex wildcard must not appear in timestamp check');
  return { bytes: rules.length };
});

await runCheck('png_icon_system_222_assets', async () => {
  const pngRoot = path.join(ROOT, 'public/assets/ui/png');
  const counts = {};
  for (const sub of ['menu26', 'badge', 'glyph', 'space']) {
    const files = fs.readdirSync(path.join(pngRoot, sub)).filter((f) => f.endsWith('.png'));
    for (const fn of files) {
      const full = path.join(pngRoot, sub, fn);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length > 64, `Empty or truncated PNG: ${sub}/${fn}`);
      // PNG magic signature: 89 50 4E 47
      assert.equal(buf[0], 0x89, `Invalid PNG header in ${sub}/${fn}`);
      assert.equal(buf[1], 0x50, `Invalid PNG header in ${sub}/${fn}`);
    }
    counts[sub] = files.length;
  }
  assert.equal(counts.menu26, 51, 'Expected 51 transparent 3D PNGs in menu26/');
  assert.equal(counts.badge, 33, 'Expected 33 PNGs in badge/');
  assert.equal(counts.glyph, 134, 'Expected 134 PNGs in glyph/');
  assert.equal(counts.space, 4, 'Expected 4 Nocturne 3D Diorama PNGs in space/');
  return { totalPngs: counts.menu26 + counts.badge + counts.glyph + counts.space, counts };
});

await runCheck('vault_aes_256_gcm_zero_knowledge', async () => {
  const { key, vaultBox } = await setupNewVault('SandboxMaster#2026', 'สมุดปกหนังในลิ้นชักโต๊ะทำงาน');
  const secret = {
    seedWords: ['abandon', 'ability', 'able', 'about', 'above', 'absent', 'absorb', 'abstract', 'absurd', 'abuse', 'access', 'accident'],
    apiKey: 'sk_live_test_only',
  };
  const cipher = await encryptVaultPayload(key, secret);
  const unlockedKey = await unlockExistingVault('SandboxMaster#2026', vaultBox);
  const plain = await decryptVaultPayload(unlockedKey, cipher);
  assert.deepEqual(plain, secret);
  await assert.rejects(() => unlockExistingVault('WrongPassphrase', vaultBox));
  return { iterations: 120000, cipherLength: cipher.ct.length };
});

await runCheck('multi_coin_portfolio_math', async () => {
  assert.ok(WALLET_CURRENCIES.length >= 10);
  assert.equal(currencyDecimals('BTC'), 8);
  assert.equal(currencyDecimals('ETH'), 6);
  assert.equal(currencyDecimals('USDT'), 4);
  assert.equal(roundByCurrency(0.123456789, 'BTC'), 0.12345679);
  assert.equal(sanitizeWalletCurrency('  sol '), 'SOL');
  return { currencies: WALLET_CURRENCIES.map((c) => c.code) };
});

await runCheck('isolated_sqlite_api_server_e2e', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-sbx-smoke-'));
  const port = 45000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: tmpDataDir,
      ALLOW_DEV_PREVIEW: 'true',
      TELEGRAM_BOT_TOKEN: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    // Wait up to 8s for server readiness
    const baseUrl = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`${baseUrl}/?preview=1`);
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(ready, 'Server failed to start within 8s');

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200, 'Expected GET /api/health HTTP 200');
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(typeof healthJson.geminiConfigured, 'boolean', 'Expected boolean geminiConfigured in /api/health');

    const bootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { 'X-Dev-Preview': '1' },
    });
    assert.equal(bootRes.status, 200, 'Expected GET /api/bootstrap HTTP 200');
    const sessionCookie = (bootRes.headers.get('set-cookie') || '').split(';')[0];
    const authHeaders = {
      'X-Dev-Preview': '1',
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
    };
    const boot = await bootRes.json();
    assert.ok(Array.isArray(boot.wallets), 'Expected wallets array in bootstrap');
    assert.ok(Array.isArray(boot.categories), 'Expected categories array in bootstrap');

    // Verify sanitizedVaultBox + v18 heroStyle + v24 manifestState persistence round-trip in isolated temp SQLite
    const { vaultBox } = await setupNewVault('EphemeralTest#99', 'test-hint');
    const manifestState = {
      moodId: 'powerful',
      affirmationIndex: 2,
      intentLockedDate: '2026-12-13',
      completedDisciplineDate: '2026-12-13',
      completedDisciplineIds: ['disc-presence'],
      deferredDisciplineIds: ['disc-authority'],
    };
    const putRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ ...boot.settings, vaultBox, heroStyle: 'azure', manifestState }),
    });
    assert.equal(putRes.status, 200, 'Expected PUT /api/settings HTTP 200');
    const putData = await putRes.json();
    assert.equal(putData.settings?.vaultBox?.passwordHint, 'test-hint');
    assert.equal(putData.settings?.heroStyle, 'azure');
    assert.equal(putData.settings?.manifestState?.moodId, 'powerful');
    assert.deepEqual(putData.settings?.manifestState?.completedDisciplineIds, ['disc-presence']);

    // Verify v18 POST /api/ai/cfo-insight diagnostic endpoint
    const cfoRes = await fetch(`${baseUrl}/api/ai/cfo-insight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ question: 'สรุปสุขภาพการเงินเดือนนี้' }),
    });
    assert.equal(cfoRes.status, 200, 'Expected POST /api/ai/cfo-insight HTTP 200');
    const cfoData = await cfoRes.json();
    assert.equal(cfoData.ok, true);
    assert.ok(typeof cfoData.reply === 'string' && cfoData.reply.length > 20);

    // Verify v21 Vercel Cron (/api/cron/daily) + Daily Financial Snapshot history (/api/cloud/daily-snapshots)
    const cronRes = await fetch(`${baseUrl}/api/cron/daily`);
    assert.equal(cronRes.status, 200, 'Expected GET /api/cron/daily HTTP 200');
    const cronData = await cronRes.json();
    assert.equal(cronData.ok, true);
    assert.ok(cronData.snapshotsCaptured >= 1, 'Expected at least 1 daily snapshot captured by cron');

    const snapsRes = await fetch(`${baseUrl}/api/cloud/daily-snapshots`, {
      headers: authHeaders,
    });
    assert.equal(snapsRes.status, 200, 'Expected GET /api/cloud/daily-snapshots HTTP 200');
    const snapsData = await snapsRes.json();
    assert.equal(snapsData.ok, true);
    assert.ok(Array.isArray(snapsData.items) && snapsData.items.length >= 1, 'Expected daily snapshot row');
    assert.equal(snapsData.items[0].source, 'cron');

    return {
      port,
      seededWallets: boot.wallets.length,
      seededCategories: boot.categories.length,
      vaultSaved: Boolean(putData.settings?.vaultBox?.salt),
      heroStyleSaved: putData.settings?.heroStyle,
      cfoMode: cfoData.mode || cfoData.model,
      dailySnapshotsCount: snapsData.items.length,
    };
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

const failed = checks.filter((c) => c.status === 'failed');
const summary = {
  ok: failed.length === 0,
  nodeVersion: process.version,
  platform: `${os.platform()}-${os.arch()}`,
  hostname: os.hostname(),
  totalDurationMs: Date.now() - startedAt,
  passedCount: checks.length - failed.length,
  failedCount: failed.length,
  checks,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(summary, null, 2), 'utf8');
console.log(`\nSmoke report written to ${OUT_FILE} (passed=${summary.passedCount}/${checks.length} in ${summary.totalDurationMs}ms)`);

if (failed.length > 0) {
  process.exit(1);
}
