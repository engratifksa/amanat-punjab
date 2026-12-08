import type { AdminOfficer, AdminSessionInfo, TelegramSecurityConfig } from '@/types/amanat';

const SESSION_KEY = 'amanat_admin_session_v1';
const SESSION_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours
const PASSWORD_SALT = 'amanat-punjab-escrow-v1::';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const DEFAULT_INITIAL_PASSWORD = 'Amanat@2026';

export function getAdminToken(): string | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      authenticated?: boolean;
      expiresAt?: number;
      adminToken?: string | null;
    };
    if (parsed.authenticated && parsed.expiresAt && Date.now() < parsed.expiresAt && parsed.adminToken) {
      return parsed.adminToken;
    }
    return null;
  } catch {
    return null;
  }
}

export async function callAdminGateway<T = Record<string, unknown>>(
  payload: Record<string, unknown>,
  requireAdminToken = false
): Promise<T> {
  if (!SUPABASE_URL) {
    throw new Error('Supabase URL not configured');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (SUPABASE_ANON_KEY) {
    headers['apikey'] = SUPABASE_ANON_KEY;
    headers['Authorization'] = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  const token = getAdminToken();
  if (token) {
    headers['X-Amanat-Admin-Token'] = token;
  } else if (requireAdminToken) {
    throw new Error('Admin session expired. Please sign in to the Admin Board again.');
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-gateway`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || `Admin gateway HTTP ${res.status}`);
  }
  return json;
}

export async function callWhatsAppProxy<T = Record<string, unknown>>(
  payload: Record<string, unknown>,
  requireAdminToken = false
): Promise<T> {
  if (!SUPABASE_URL) {
    throw new Error('Supabase URL not configured');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (SUPABASE_ANON_KEY) {
    headers['apikey'] = SUPABASE_ANON_KEY;
    headers['Authorization'] = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  const token = getAdminToken();
  if (token) {
    headers['X-Amanat-Admin-Token'] = token;
  } else if (requireAdminToken) {
    throw new Error('Admin session expired. Please sign in to the Admin Board again.');
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-proxy`, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(json.error || `WhatsApp proxy HTTP ${res.status}`);
  }
  return json;
}

export async function hashAdminPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(`${PASSWORD_SALT}${password}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSecureOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export interface OtpDispatchResult {
  sentVia: 'telegram' | 'local_setup_fallback';
  expiresAt: number;
  demoCode?: string;
  error?: string;
}

export async function sendTelegramOtp(
  otp: string,
  config: TelegramSecurityConfig,
  customMessage?: string,
  forceLiveTelegram = false
): Promise<OtpDispatchResult> {
  const expiresAt = Date.now() + 5 * 60 * 1000;
  const botToken = config.botToken.trim();
  const chatId = config.chatId.trim();

  // Only dispatch live Telegram OTP for Gate 2 when the toggle is explicitly enabled
  // (or when Admin clicks "Send Test OTP" with forceLiveTelegram = true).
  const shouldUseLiveTelegram =
    Boolean(botToken && chatId) && (forceLiveTelegram || Boolean(config.requireRealTelegramOtp));

  if (shouldUseLiveTelegram) {
    try {
      const text =
        customMessage ??
        `🔐 *Amanat Admin 2FA OTP*\n\nYour 6-digit verification code is: \`${otp}\`\nValid for 5 minutes. Never share this code.`;

      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'Markdown',
        }),
      });
      if (res.ok) {
        return { sentVia: 'telegram', expiresAt };
      }
      const errJson = await res.json().catch(() => ({}));
      const errMsg =
        (errJson as { description?: string }).description ??
        `Telegram API responded with ${res.status}`;
      if (config.requireRealTelegramOtp) {
        return { sentVia: 'telegram', expiresAt, error: errMsg };
      }
      return {
        sentVia: 'local_setup_fallback',
        expiresAt,
        demoCode: otp,
        error: `Telegram delivery failed (${errMsg}). Using setup fallback.`,
      };
    } catch (e) {
      if (config.requireRealTelegramOtp) {
        return {
          sentVia: 'telegram',
          expiresAt,
          error: `Network error contacting Telegram: ${String(e)}`,
        };
      }
      return {
        sentVia: 'local_setup_fallback',
        expiresAt,
        demoCode: otp,
        error: 'Could not reach Telegram API. Using local setup fallback.',
      };
    }
  }

  return {
    sentVia: 'local_setup_fallback',
    expiresAt,
    demoCode: otp,
  };
}

export function setAdminSession(info?: AdminSessionInfo, adminToken?: string | null, expiresAtOverride?: number): void {
  const expiresAt = expiresAtOverride ?? Date.now() + SESSION_DURATION_MS;
  const payload: { authenticated: boolean; expiresAt: number; adminToken?: string | null } & AdminSessionInfo = {
    authenticated: true,
    expiresAt,
    adminToken: adminToken ?? getAdminToken(),
    role: info?.role ?? 'master_admin',
    actorName: info?.actorName ?? 'Master Admin',
    officer: info?.officer ?? null,
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
}

export function getAdminSession(): AdminSessionInfo | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      authenticated: boolean;
      expiresAt: number;
      role?: 'master_admin' | 'officer';
      actorName?: string;
      officer?: AdminOfficer | null;
    };
    if (parsed.authenticated && Date.now() < parsed.expiresAt) {
      return {
        role: parsed.role ?? 'master_admin',
        actorName: parsed.actorName ?? 'Master Admin',
        officer: parsed.officer ?? null,
      };
    }
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  } catch {
    return null;
  }
}

export function hasValidAdminSession(): boolean {
  return getAdminSession() !== null;
}

export function clearAdminSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}
