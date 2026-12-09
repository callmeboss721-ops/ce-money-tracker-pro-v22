import { createClient } from '@base44/sdk';

/**
 * Resolve Base44 SDK client using explicit appId or Vite/Base44 build-injected env var.
 * Always passes `appId` (never `clientId` or `id`) per @base44/sdk contract.
 */
export async function getBase44Client({ appId, token, email, password } = {}) {
  const resolvedAppId = String(
    appId || (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BASE44_APP_ID) || '',
  ).trim();

  if (!resolvedAppId) {
    throw new Error('กรุณาระบุ Base44 App ID (appId) หรือตั้งค่า BASE44_APP_ID บน Vercel');
  }

  const cleanToken = String(token || '').trim() || undefined;
  const base44 = createClient({
    appId: resolvedAppId,
    ...(cleanToken ? { token: cleanToken } : {}),
    options: {
      onError: (error) => {
        console.warn('Base44 SDK warning:', error);
      },
    },
  });

  if (email && password && !cleanToken) {
    await base44.auth.loginViaEmailPassword(String(email).trim(), String(password));
  }

  return { base44, appId: resolvedAppId };
}
