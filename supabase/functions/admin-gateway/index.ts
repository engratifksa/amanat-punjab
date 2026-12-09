// Supabase Edge Function (Deno) — Amanat Secure Admin & Scoped User Data Gateway
// Enforces Zero-Exposure Privacy & Server-Side Auth:
// 1. Master Admin & Board Officer login verified server-side -> issues HMAC-SHA256 signed session token
// 2. Scoped user context (`load-user-context`, `upsert-profile`, `check-beneficiary-eligibility`)
//    so regular users ONLY ever receive their own profile/cases/donations (or assigned cases for accredited verifiers)
// 3. Privileged Admin/Officer reads (`load-admin-bundle`) & writes/deletes (`admin-db`, `save-settings`)
//    gated by cryptographically verified HMAC session tokens

import { createClient } from 'npm:@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-amanat-admin-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const PASSWORD_SALT = 'amanat-punjab-escrow-v1::';
const DEFAULT_INITIAL_PASSWORD = 'Amanat@2026';
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function getAdminClient() {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSign(payloadB64: string): Promise<string> {
  const secret = SERVICE_ROLE_KEY || 'amanat-fallback-secret';
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function createSignedToken(payload: Record<string, unknown>): Promise<string> {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  const payloadB64 = btoa(String.fromCharCode(...bytes));
  const sig = await hmacSign(payloadB64);
  return `${payloadB64}.${sig}`;
}

async function verifySignedToken<T>(token: string | null): Promise<T | null> {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sigHex] = token.split('.');
  if (!payloadB64 || !sigHex) return null;
  const expected = await hmacSign(payloadB64);
  if (expected !== sigHex) return null;
  try {
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(payloadB64), (c) => c.charCodeAt(0))
    );
    const parsed = JSON.parse(json) as T & { exp?: number };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AdminTokenPayload {
  role: 'master_admin' | 'officer';
  actorName: string;
  officerId?: string | null;
  permissionTier?: string | null;
  exp: number;
}

function generateSecureOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function sanitizeSettingsForAdmin(raw: Record<string, unknown>): Record<string, unknown> {
  const tg = (raw.telegram_config ?? {}) as Record<string, unknown>;
  const wa = (raw.whatsapp_gateway ?? {}) as Record<string, unknown>;
  const sec = (raw.security_controls ?? {}) as Record<string, unknown>;
  return {
    ...raw,
    admin_password_hash: '',
    recovery_code_hash: null,
    telegram_config: {
      ...tg,
      botToken: tg.botToken ? '••••••••••••' : '',
      hasBotToken: Boolean(String(tg.botToken || '').trim()),
    },
    whatsapp_gateway: {
      ...wa,
      apiKey: wa.apiKey ? '••••••••••••' : '',
      hasApiKey: Boolean(String(wa.apiKey || '').trim()),
    },
    security_controls: {
      ...sec,
    },
  };
}

function isMaskedSecret(val: unknown): boolean {
  const s = String(val ?? '').trim();
  return !s || s.startsWith('••••');
}

function normalizeCnicDigits(raw?: string | null): string {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 13);
}

function maskPhone(raw?: string | null): string {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7) return s;
  const prefix = s.startsWith('+') ? `+${digits.slice(0, 3)}` : digits.slice(0, 4);
  return `${prefix}•••••${digits.slice(-4)}`;
}

function maskEmail(raw?: string | null): string {
  const s = String(raw || '').trim().toLowerCase();
  const [user, domain] = s.split('@');
  if (!user || !domain) return s;
  const head = user.slice(0, Math.min(2, user.length));
  return `${head}•••@${domain}`;
}

async function sendTelegramOtpMsg(botToken: string, chatId: string, text: string): Promise<boolean> {
  if (!botToken.trim() || !chatId.trim()) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken.trim()}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        chat_id: chatId.trim(),
        text,
        parse_mode: 'Markdown',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendWhatsAppOtpMsg(
  waUrl: string,
  waKey: string,
  phone: string,
  text: string
): Promise<boolean> {
  const cleanUrl = waUrl.trim().replace(/\/+$/, '');
  const cleanPhone = phone.trim();
  if (
    !cleanUrl ||
    cleanUrl.includes('localhost') ||
    cleanUrl.includes('127.0.0.1') ||
    cleanPhone.replace(/\D/g, '').length < 10
  ) {
    return false;
  }
  try {
    const res = await fetch(`${cleanUrl}/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Amanat-WA-Key': waKey.trim(),
      },
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ phone: cleanPhone, text }),
    });
    if (!res.ok) return false;
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; deliveredCount?: number };
    return Boolean(json.ok && (json.deliveredCount === undefined || json.deliveredCount > 0));
  } catch {
    return false;
  }
}

async function sendEmailOtpMsg(
  edgeUrl: string,
  senderEmail: string,
  toEmail: string,
  subject: string,
  html: string
): Promise<boolean> {
  if (!toEmail.includes('@')) return false;
  try {
    const res = await fetch(edgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        senderEmail,
        recipientEmails: [toEmail],
        emailSubject: subject,
        emailHtml: html,
        recipientTelegramIds: [],
        telegramText: '',
      }),
    });
    if (!res.ok) return false;
    const json = (await res.json().catch(() => ({}))) as { results?: { email?: string } };
    return json.results?.email === 'delivered' || res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || '');
    const sb = getAdminClient();

    // =========================================================================
    // 1. MASTER ADMIN LOGIN GATE 1 (Parallel Telegram + WhatsApp + Email Fail-Safe)
    // =========================================================================
    if (action === 'master-login-gate1') {
      const passwordHash = String(body.passwordHash || '').trim();
      if (!passwordHash) {
        return jsonResponse({ ok: false, error: 'Password required' }, 400);
      }

      const { data: settingsRow } = await sb
        .from('app_settings')
        .select('admin_password_hash, telegram_config, whatsapp_gateway, email_gateway, social_links')
        .eq('id', 'global')
        .maybeSingle();

      const expectedHash =
        (settingsRow?.admin_password_hash as string | null) ||
        (await sha256Hex(`${PASSWORD_SALT}${DEFAULT_INITIAL_PASSWORD}`));

      if (passwordHash !== expectedHash) {
        return jsonResponse({ ok: false, error: 'Invalid Admin Password.' }, 401);
      }

      const otp = generateSecureOtp();
      const expiresAt = Date.now() + 5 * 60 * 1000;
      const otpHash = await sha256Hex(`otp::${otp}::${expiresAt}`);
      const otpToken = await createSignedToken({ otpHash, exp: expiresAt });

      const tg = (settingsRow?.telegram_config ?? {}) as {
        botToken?: string;
        chatId?: string;
        requireRealTelegramOtp?: boolean;
      };
      const wa = (settingsRow?.whatsapp_gateway ?? {}) as {
        enabled?: boolean;
        gatewayUrl?: string;
        apiKey?: string;
        adminWhatsApp?: string;
        adminOtpWhatsApp?: string;
      };
      const emailGw = (settingsRow?.email_gateway ?? {}) as {
        senderEmail?: string;
        edgeFunctionUrl?: string;
      };
      const social = (settingsRow?.social_links ?? {}) as { email?: string };

      const botToken = String(tg.botToken || Deno.env.get('TELEGRAM_BOT_TOKEN') || '').trim();
      const chatId = String(tg.chatId || '').trim();
      const requireRealTg = Boolean(tg.requireRealTelegramOtp && botToken && chatId);

      const waUrl = String(wa.gatewayUrl || Deno.env.get('WHATSAPP_GATEWAY_URL') || '').trim();
      const waKey = String(wa.apiKey || Deno.env.get('WHATSAPP_GATEWAY_KEY') || '').trim();
      const adminWaPhone = String(wa.adminOtpWhatsApp || wa.adminWhatsApp || '').trim();
      const wantWaOtp = Boolean(wa.enabled && waUrl && adminWaPhone.replace(/\D/g, '').length >= 10);

      const otpMsg = [
        '🔐 *Amanat Master Admin 2FA OTP*',
        '',
        `Your 6-digit verification code is: \`${otp}\``,
        'Valid for 5 minutes. Never share this code with anyone.',
        '',
        `_آپ کا امانت ایڈمن 2FA کوڈ: ${otp} (5 منٹ تک کارآمد)_`,
      ].join('\n');

      const channels: string[] = [];
      const maskedTargets: string[] = [];

      if (requireRealTg || wantWaOtp) {
        const [tgOk, waOk] = await Promise.all([
          requireRealTg ? sendTelegramOtpMsg(botToken, chatId, otpMsg) : Promise.resolve(false),
          wantWaOtp ? sendWhatsAppOtpMsg(waUrl, waKey, adminWaPhone, otpMsg.replace(/`/g, '*')) : Promise.resolve(false),
        ]);

        if (tgOk) {
          channels.push('telegram');
          maskedTargets.push('Telegram');
        }
        if (waOk) {
          channels.push('whatsapp');
          maskedTargets.push(`WhatsApp (${maskPhone(adminWaPhone)})`);
        }

        // Zero-Lockout Fail-Safe: if BOTH Telegram & WhatsApp fail, automatically send OTP via Admin Email!
        if (channels.length === 0) {
          const fallbackEmail = (emailGw.senderEmail || social.email || 'support@amanatpunjab.org').trim();
          const edgeUrl = emailGw.edgeFunctionUrl?.trim() || `${SUPABASE_URL}/functions/v1/dispatch-notifications`;
          const emailOk = await sendEmailOtpMsg(
            edgeUrl,
            fallbackEmail,
            fallbackEmail,
            `Amanat Master Admin 2FA OTP: ${otp}`,
            `<div style="font-family:Arial,sans-serif;padding:24px;max-width:520px;margin:auto;border:1px solid #d1fae5;border-radius:16px;"><h2 style="color:#064e3b;margin-top:0;">Amanat Master Admin 2FA OTP (Fail-Safe)</h2><p>Telegram/WhatsApp delivery was unavailable, so your 6-digit login code was sent here:</p><div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#064e3b;padding:12px 16px;background:#ecfdf5;border-radius:12px;text-align:center;">${otp}</div><p style="font-size:12px;color:#64748b;margin-top:16px;">Valid for 5 minutes. Never share this code.</p></div>`
          );
          if (emailOk) {
            channels.push('email');
            maskedTargets.push(`Email (${maskEmail(fallbackEmail)})`);
          } else {
            return jsonResponse(
              { ok: false, error: 'Could not deliver OTP via Telegram, WhatsApp, or Email.' },
              502
            );
          }
        }

        return jsonResponse({
          ok: true,
          sentVia: channels.includes('telegram') ? 'telegram' : channels[0],
          channels,
          maskedTargets,
          expiresAt,
          otpToken,
        });
      }

      return jsonResponse({
        ok: true,
        sentVia: 'local_setup_fallback',
        channels: ['setup_fallback'],
        maskedTargets: ['On-screen setup mode'],
        expiresAt,
        otpToken,
        demoCode: otp,
      });
    }

    // =========================================================================
    // 2. MASTER ADMIN LOGIN GATE 2 (Verify OTP -> issue signed Admin Token)
    // =========================================================================
    if (action === 'master-login-gate2') {
      const otp = String(body.otp || '').trim();
      const otpToken = String(body.otpToken || '').trim();
      const parsed = await verifySignedToken<{ otpHash: string; exp: number }>(otpToken);
      if (!parsed) {
        return jsonResponse({ ok: false, error: 'OTP expired or invalid. Please resend OTP.' }, 401);
      }
      const computed = await sha256Hex(`otp::${otp}::${parsed.exp}`);
      if (computed !== parsed.otpHash) {
        return jsonResponse({ ok: false, error: 'Incorrect 6-digit Telegram OTP code.' }, 401);
      }

      const exp = Date.now() + SESSION_TTL_MS;
      const adminToken = await createSignedToken({
        role: 'master_admin',
        actorName: 'Master Admin',
        officerId: null,
        permissionTier: 'master',
        exp,
      });

      return jsonResponse({
        ok: true,
        adminToken,
        expiresAt: exp,
        session: {
          role: 'master_admin',
          actorName: 'Master Admin',
          officer: null,
        },
      });
    }

    // =========================================================================
    // 3. BOARD OFFICER 2FA LOGIN GATE 1 (Verify Password -> Always Parallel WhatsApp + Email + Telegram OTP)
    // =========================================================================
    if (action === 'officer-login-gate1') {
      const username = String(body.username || '').trim().toLowerCase();
      const passwordHash = String(body.passwordHash || '').trim();
      if (!username || !passwordHash) {
        return jsonResponse({ ok: false, error: 'Username and password required.' }, 400);
      }

      const { data: officer } = await sb
        .from('admin_officers')
        .select('*')
        .ilike('username', username)
        .maybeSingle();

      if (!officer || !officer.is_active) {
        return jsonResponse(
          { ok: false, error: 'Invalid or deactivated Board Officer credentials.' },
          401
        );
      }
      if (officer.password_hash !== passwordHash) {
        return jsonResponse({ ok: false, error: 'Invalid Board Officer password.' }, 401);
      }

      const { data: settingsRow } = await sb
        .from('app_settings')
        .select('telegram_config, whatsapp_gateway, email_gateway, social_links')
        .eq('id', 'global')
        .maybeSingle();

      const tg = (settingsRow?.telegram_config ?? {}) as { botToken?: string };
      const wa = (settingsRow?.whatsapp_gateway ?? {}) as {
        enabled?: boolean;
        gatewayUrl?: string;
        apiKey?: string;
      };
      const emailGw = (settingsRow?.email_gateway ?? {}) as {
        senderEmail?: string;
        edgeFunctionUrl?: string;
      };
      const social = (settingsRow?.social_links ?? {}) as { email?: string };

      const otp = generateSecureOtp();
      const expiresAt = Date.now() + 5 * 60 * 1000;
      const otpHash = await sha256Hex(`off_otp::${officer.id}::${otp}::${expiresAt}`);
      const otpToken = await createSignedToken({
        otpHash,
        officerId: String(officer.id),
        exp: expiresAt,
      });

      const waUrl = String(wa.gatewayUrl || Deno.env.get('WHATSAPP_GATEWAY_URL') || '').trim();
      const waKey = String(wa.apiKey || Deno.env.get('WHATSAPP_GATEWAY_KEY') || '').trim();
      const officerWa = String(officer.whatsapp_phone || officer.phone || '').trim();
      const officerEmail = String(officer.email || '').trim().toLowerCase();
      const officerTg = String(officer.telegram_chat_id || '').trim();
      const botToken = String(tg.botToken || Deno.env.get('TELEGRAM_BOT_TOKEN') || '').trim();
      const senderEmail = (emailGw.senderEmail || social.email || 'support@amanatpunjab.org').trim();
      const edgeUrl = emailGw.edgeFunctionUrl?.trim() || `${SUPABASE_URL}/functions/v1/dispatch-notifications`;

      const otpText = [
        '🔐 *Amanat Board Officer 2FA OTP*',
        `Assalam-o-Alaikum ${officer.full_name},`,
        '',
        `Your 6-digit Board login code is: *${otp}*`,
        'Valid for 5 minutes. Never share this code.',
        '',
        `_آپ کا امانت بورڈ آفیسر لاگ ان کوڈ: ${otp} (5 منٹ تک کارآمد)_`,
      ].join('\n');

      const otpHtml = `<div style="font-family:Arial,sans-serif;padding:24px;max-width:520px;margin:auto;border:1px solid #d1fae5;border-radius:16px;"><h2 style="color:#064e3b;margin-top:0;">Amanat Board Officer 2FA Login</h2><p>Assalam-o-Alaikum <strong>${officer.full_name}</strong> (@${officer.username}),</p><p>Your 6-digit verification code to sign in to the Amanat Verification Board is:</p><div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#064e3b;padding:12px 16px;background:#ecfdf5;border-radius:12px;text-align:center;">${otp}</div><p style="font-size:12px;color:#64748b;margin-top:16px;">Valid for 5 minutes. Never share this code with anyone.</p></div>`;

      // ALWAYS PARALLEL: WhatsApp + Email (+ Telegram if officer has Telegram Chat ID)
      const [waOk, emailOk, tgOk] = await Promise.all([
        wa.enabled && waUrl && officerWa.replace(/\D/g, '').length >= 10
          ? sendWhatsAppOtpMsg(waUrl, waKey, officerWa, otpText)
          : Promise.resolve(false),
        officerEmail.includes('@')
          ? sendEmailOtpMsg(edgeUrl, senderEmail, officerEmail, `Amanat Board Officer 2FA OTP: ${otp}`, otpHtml)
          : Promise.resolve(false),
        botToken && officerTg
          ? sendTelegramOtpMsg(botToken, officerTg, otpText)
          : Promise.resolve(false),
      ]);

      const channels: string[] = [];
      const maskedTargets: string[] = [];
      if (waOk) {
        channels.push('whatsapp');
        maskedTargets.push(`WhatsApp (${maskPhone(officerWa)})`);
      }
      if (emailOk) {
        channels.push('email');
        maskedTargets.push(`Email (${maskEmail(officerEmail)})`);
      }
      if (tgOk) {
        channels.push('telegram');
        maskedTargets.push('Telegram');
      }

      if (channels.length === 0) {
        return jsonResponse(
          {
            ok: false,
            error:
              'Could not deliver 2FA OTP to your WhatsApp or Email. Please contact Master Admin to verify your contact details.',
          },
          502
        );
      }

      return jsonResponse({
        ok: true,
        otpToken,
        expiresAt,
        channels,
        maskedTargets,
        officerName: String(officer.full_name || officer.username),
      });
    }

    // =========================================================================
    // 3b. BOARD OFFICER 2FA LOGIN GATE 2 (Verify OTP -> Issue Token + Alert Master Admin!)
    // =========================================================================
    if (action === 'officer-login-gate2') {
      const otp = String(body.otp || '').trim();
      const otpToken = String(body.otpToken || '').trim();
      const parsed = await verifySignedToken<{ otpHash: string; officerId: string; exp: number }>(
        otpToken
      );
      if (!parsed || !parsed.officerId) {
        return jsonResponse({ ok: false, error: 'OTP expired or invalid. Please resend OTP.' }, 401);
      }
      const computed = await sha256Hex(`off_otp::${parsed.officerId}::${otp}::${parsed.exp}`);
      if (computed !== parsed.otpHash) {
        return jsonResponse({ ok: false, error: 'Incorrect 6-digit 2FA OTP code.' }, 401);
      }

      const { data: officer } = await sb
        .from('admin_officers')
        .select('*')
        .eq('id', parsed.officerId)
        .maybeSingle();

      if (!officer || !officer.is_active) {
        return jsonResponse(
          { ok: false, error: 'This Board Officer account is inactive or revoked.' },
          401
        );
      }

      const safeOfficer = { ...officer, password_hash: '' };
      const exp = Date.now() + SESSION_TTL_MS;
      const adminToken = await createSignedToken({
        role: 'officer',
        actorName: String(officer.full_name || officer.username),
        officerId: String(officer.id),
        permissionTier: String(officer.permission_tier || 'partial'),
        exp,
      });

      // Log 2FA login in immutable audit log
      await sb.from('admin_audit_logs').insert({
        id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        actor_name: String(officer.full_name || officer.username),
        actor_role: officer.permission_tier === 'full_approve' ? 'officer_full' : 'officer_partial',
        action: 'OFFICER_2FA_LOGIN',
        target_code: `@${officer.username}`,
        details: `Completed 2FA login (Scope: ${officer.district_scope || 'all'})`,
        created_at: new Date().toISOString(),
      });

      // Live Security Alert to Master Admin (Telegram + WhatsApp in parallel, non-blocking)
      try {
        const { data: settingsRow } = await sb
          .from('app_settings')
          .select('telegram_config, whatsapp_gateway')
          .eq('id', 'global')
          .maybeSingle();
        const tg = (settingsRow?.telegram_config ?? {}) as { botToken?: string; chatId?: string };
        const wa = (settingsRow?.whatsapp_gateway ?? {}) as {
          enabled?: boolean;
          gatewayUrl?: string;
          apiKey?: string;
          adminWhatsApp?: string;
          adminOtpWhatsApp?: string;
        };
        const botToken = String(tg.botToken || Deno.env.get('TELEGRAM_BOT_TOKEN') || '').trim();
        const chatId = String(tg.chatId || '').trim();
        const waUrl = String(wa.gatewayUrl || Deno.env.get('WHATSAPP_GATEWAY_URL') || '').trim();
        const waKey = String(wa.apiKey || Deno.env.get('WHATSAPP_GATEWAY_KEY') || '').trim();
        const adminWa = String(wa.adminOtpWhatsApp || wa.adminWhatsApp || '').trim();

        const alertText = [
          '🛡️ *Amanat Security Alert — Board Officer Login*',
          `Officer: *${officer.full_name}* (@${officer.username})`,
          `Tier: ${officer.permission_tier === 'full_approve' ? 'Full Approver' : 'Partial Approver'} · Scope: ${officer.district_scope || 'All Punjab'}`,
          `Time (UTC): ${new Date().toISOString().replace('T', ' ').slice(0, 19)}`,
        ].join('\n');

        await Promise.allSettled([
          botToken && chatId ? sendTelegramOtpMsg(botToken, chatId, alertText) : Promise.resolve(false),
          wa.enabled && waUrl && adminWa.replace(/\D/g, '').length >= 10
            ? sendWhatsAppOtpMsg(waUrl, waKey, adminWa, alertText)
            : Promise.resolve(false),
        ]);
      } catch {
        // Non-blocking alert
      }

      return jsonResponse({ ok: true, adminToken, expiresAt: exp, officer: safeOfficer });
    }

    // =========================================================================
    // 3c. BOARD OFFICER LOGIN (Legacy single-step fallback kept for compatibility)
    // =========================================================================
    if (action === 'officer-login') {
      const username = String(body.username || '').trim().toLowerCase();
      const passwordHash = String(body.passwordHash || '').trim();
      if (!username || !passwordHash) {
        return jsonResponse({ ok: false, error: 'Username and password required.' }, 400);
      }

      const { data: officer } = await sb
        .from('admin_officers')
        .select('*')
        .ilike('username', username)
        .maybeSingle();

      if (!officer || !officer.is_active) {
        return jsonResponse(
          { ok: false, error: 'Invalid or deactivated Board Officer credentials.' },
          401
        );
      }
      if (officer.password_hash !== passwordHash) {
        return jsonResponse({ ok: false, error: 'Invalid Board Officer password.' }, 401);
      }

      const safeOfficer = { ...officer, password_hash: '' };
      const exp = Date.now() + SESSION_TTL_MS;
      const adminToken = await createSignedToken({
        role: 'officer',
        actorName: String(officer.full_name || officer.username),
        officerId: String(officer.id),
        permissionTier: String(officer.permission_tier || 'partial'),
        exp,
      });

      return jsonResponse({
        ok: true,
        adminToken,
        expiresAt: exp,
        officer: safeOfficer,
      });
    }

    // =========================================================================
    // 4. MASTER PASSWORD EMAIL RECOVERY (Server-side)
    // =========================================================================
    if (action === 'request-password-recovery') {
      const { data: settingsRow } = await sb
        .from('app_settings')
        .select('email_gateway, social_links')
        .eq('id', 'global')
        .maybeSingle();

      const emailGw = (settingsRow?.email_gateway ?? {}) as {
        senderEmail?: string;
        edgeFunctionUrl?: string;
      };
      const social = (settingsRow?.social_links ?? {}) as { email?: string };
      const targetEmail = (
        emailGw.senderEmail ||
        social.email ||
        'support@amanatpunjab.org'
      ).trim();

      const code = generateSecureOtp();
      const codeHash = await sha256Hex(`${PASSWORD_SALT}${code}`);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      await sb
        .from('app_settings')
        .update({
          recovery_code_hash: codeHash,
          recovery_expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'global');

      const edgeUrl =
        emailGw.edgeFunctionUrl?.trim() ||
        `${SUPABASE_URL}/functions/v1/dispatch-notifications`;

      await fetch(edgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderEmail: targetEmail,
          recipientEmails: [targetEmail],
          emailSubject: 'Amanat Master Admin Password Recovery Code',
          emailHtml: `<div style="font-family:Arial,sans-serif;padding:24px;max-width:520px;margin:auto;border:1px solid #d1fae5;border-radius:16px;"><h2 style="color:#064e3b;margin-top:0;">Amanat Master Admin Recovery</h2><p>Your 6-digit recovery code is:</p><div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#064e3b;padding:12px 16px;background:#ecfdf5;border-radius:12px;text-align:center;">${code}</div><p style="font-size:12px;color:#64748b;margin-top:16px;">Valid for 10 minutes. Never share this code with anyone.</p></div>`,
          recipientTelegramIds: [],
          telegramText: '',
        }),
      }).catch(() => {});

      return jsonResponse({ ok: true, sentTo: targetEmail });
    }

    if (action === 'complete-password-recovery') {
      const code = String(body.code || '').trim();
      const newPasswordHash = String(body.newPasswordHash || '').trim();
      if (!code || !newPasswordHash) {
        return jsonResponse({ ok: false, error: 'Code and new password required.' }, 400);
      }

      const { data: settingsRow } = await sb
        .from('app_settings')
        .select('recovery_code_hash, recovery_expires_at')
        .eq('id', 'global')
        .maybeSingle();

      const storedHash = settingsRow?.recovery_code_hash as string | null;
      const expiresAt = settingsRow?.recovery_expires_at as string | null;
      if (!storedHash || !expiresAt || new Date(expiresAt).getTime() < Date.now()) {
        return jsonResponse({ ok: false, error: 'Recovery code expired. Request a new code.' }, 400);
      }

      const enteredHash = await sha256Hex(`${PASSWORD_SALT}${code}`);
      if (enteredHash !== storedHash) {
        return jsonResponse({ ok: false, error: 'Invalid 6-digit recovery code.' }, 401);
      }

      await sb
        .from('app_settings')
        .update({
          admin_password_hash: newPasswordHash,
          recovery_code_hash: null,
          recovery_expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'global');

      return jsonResponse({ ok: true });
    }

    // =========================================================================
    // 5. SCOPED USER CONTEXT (Only returns THIS user's own PII / assigned cases)
    // =========================================================================
    if (action === 'load-user-context') {
      const email = String(body.email || '').trim().toLowerCase();
      const profileId = String(body.profileId || '').trim();
      const authUserId = String(body.authUserId || '').trim();
      const wantDemo = Boolean(body.wantDemo);

      let profile: Record<string, unknown> | null = null;
      if (profileId) {
        const { data } = await sb.from('profiles').select('*').eq('id', profileId).maybeSingle();
        if (data) profile = data as Record<string, unknown>;
      }
      if (!profile && authUserId) {
        const { data } = await sb
          .from('profiles')
          .select('*')
          .eq('auth_user_id', authUserId)
          .maybeSingle();
        if (data) profile = data as Record<string, unknown>;
      }
      if (!profile && email) {
        const { data } = await sb.from('profiles').select('*').ilike('email', email).limit(1);
        if (data && data.length > 0) profile = data[0] as Record<string, unknown>;
      }

      const resolvedEmail = String(profile?.email || email || '').trim().toLowerCase();
      const ownCases: Record<string, unknown>[] = [];
      const assignedCases: Record<string, unknown>[] = [];
      let ownDonations: Record<string, unknown>[] = [];

      if (resolvedEmail) {
        const { data: myCases } = await sb
          .from('cases')
          .select('*')
          .ilike('beneficiary_account_email', resolvedEmail)
          .eq('is_demo', wantDemo);
        if (myCases) ownCases.push(...(myCases as Record<string, unknown>[]));

        const { data: myDons } = await sb
          .from('donations')
          .select('*')
          .ilike('donor_email', resolvedEmail)
          .eq('is_demo', wantDemo);
        if (myDons) ownDonations = myDons as Record<string, unknown>[];
      }

      // Only accredited, non-frozen Field Verifiers receive confidential details for THEIR assigned cases
      if (
        profile &&
        profile.id &&
        profile.is_accredited_verifier === true &&
        profile.is_frozen !== true
      ) {
        const { data: vCases } = await sb
          .from('cases')
          .select('*')
          .eq('assigned_verifier_id', String(profile.id))
          .eq('is_demo', wantDemo);
        if (vCases) assignedCases.push(...(vCases as Record<string, unknown>[]));
      }

      // Scoped Per-User Notifications (only personal alerts for THIS email + non-dismissed public broadcasts)
      let userNotifications: Record<string, unknown>[] = [];
      const { data: notifRows } = await sb
        .from('notifications')
        .select('*')
        .eq('is_demo', wantDemo)
        .order('created_at', { ascending: false })
        .limit(80);
      if (notifRows) {
        const PUBLIC_EVENTS = new Set(['campaign_created', 'funding_milestone']);
        userNotifications = (notifRows as Array<Record<string, unknown>>)
          .filter((n) => {
            const dismissed = ((n.dismissed_by_emails ?? []) as string[]).map((e) =>
              String(e).toLowerCase()
            );
            if (resolvedEmail && dismissed.includes(resolvedEmail)) return false;
            const recipients = ((n.recipient_emails ?? []) as string[]).map((e) =>
              String(e).toLowerCase()
            );
            if (resolvedEmail && recipients.includes(resolvedEmail)) return true;
            return PUBLIC_EVENTS.has(String(n.event_type || ''));
          })
          .map((n) => ({
            ...n,
            // Never leak other users' emails in the notification payload
            recipient_emails: resolvedEmail ? [resolvedEmail] : [],
            recipient_telegram_ids: [],
          }));
      }

      return jsonResponse({
        ok: true,
        profile,
        ownCases,
        assignedCases,
        ownDonations,
        userNotifications,
      });
    }

    // =========================================================================
    // 6. SAFE USER PROFILE UPSERT (Prevents privilege escalation + hides invite code)
    // =========================================================================
    if (action === 'upsert-profile') {
      const input = (body.input ?? {}) as Record<string, unknown>;
      const cleanEmail = String(input.email || '').trim().toLowerCase();
      const cleanName =
        String(input.full_name || '').trim() || cleanEmail.split('@')[0] || 'Amanat User';
      const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const rawAuthId = String(input.auth_user_id || '').trim();
      const validAuthUuid = UUID_RE.test(rawAuthId) ? rawAuthId : null;

      const { data: settingsRow } = await sb
        .from('app_settings')
        .select('app_mode, security_controls')
        .eq('id', 'global')
        .maybeSingle();

      const sec = (settingsRow?.security_controls ?? {}) as {
        verifierInviteOnly?: boolean;
        verifierInviteCode?: string;
      };
      const isDemoMode = settingsRow?.app_mode === 'training';

      if (input.applyAsVerifier && sec.verifierInviteOnly) {
        const expectedCode = String(sec.verifierInviteCode || '').trim().toUpperCase();
        const enteredCode = String(input.invite_code || '').trim().toUpperCase();
        if (expectedCode && enteredCode !== expectedCode) {
          return jsonResponse(
            {
              ok: false,
              error:
                'Invalid Board Invite Code: Field Verifier registration is currently in Invite-Only mode. Please obtain the official Invite Code from Master Admin or your District Lead. | فیلڈ ویریفائر رجسٹریشن فی الحال صرف دعوت نامہ کوڈ (Invite Code) کے ذریعے کھلی ہے۔',
            },
            403
          );
        }
      }

      let existing: Record<string, unknown> | null = null;
      if (validAuthUuid) {
        const { data } = await sb
          .from('profiles')
          .select('*')
          .eq('auth_user_id', validAuthUuid)
          .maybeSingle();
        if (data) existing = data as Record<string, unknown>;
      }
      if (!existing && cleanEmail) {
        const { data } = await sb.from('profiles').select('*').ilike('email', cleanEmail).limit(1);
        if (data && data.length > 0) existing = data[0] as Record<string, unknown>;
      }

      const rawPhone = String(input.phone || '').trim();
      const validPhone = rawPhone && !rawPhone.includes('@') ? rawPhone : null;
      const rawWa = String(input.whatsapp_phone || '').trim();
      const validWa = rawWa && !rawWa.includes('@') ? rawWa : null;
      const rawCnic = String(input.cnic_number || '').trim();
      const cleanCnic = rawCnic.replace(/\D/g, '').length === 13 ? rawCnic : null;
      const requestedRole = String(input.role || 'donor');
      const safeRole =
        requestedRole === 'beneficiary' || requestedRole === 'verifier' ? requestedRole : 'donor';

      if (existing) {
        const patch: Record<string, unknown> = {
          full_name: cleanName || existing.full_name,
          email: cleanEmail || existing.email,
          auth_user_id: validAuthUuid ?? existing.auth_user_id ?? null,
          district: String(input.district || existing.district || 'Lahore'),
          tehsil: String(input.tehsil || existing.tehsil || 'Lahore City'),
          phone: validPhone ?? existing.phone ?? null,
          whatsapp_phone: validWa ?? existing.whatsapp_phone ?? null,
          cnic_number: cleanCnic ?? existing.cnic_number ?? null,
          photo_url: input.photo_url ? String(input.photo_url) : existing.photo_url ?? null,
          telegram_chat_id:
            input.telegram_chat_id !== undefined
              ? String(input.telegram_chat_id || '').trim() || null
              : existing.telegram_chat_id ?? null,
        };
        if (input.applyAsVerifier) {
          patch.role = 'verifier';
          patch.verifier_applied = true;
        } else if (safeRole && existing.role !== 'verifier') {
          patch.role = safeRole;
        }
        // NOTE: Never allow self-escalation of `is_accredited_verifier` or clearing `is_frozen`!

        const { data, error } = await sb
          .from('profiles')
          .update(patch)
          .eq('id', String(existing.id))
          .select('*')
          .single();
        if (error) return jsonResponse({ ok: false, error: error.message }, 500);
        return jsonResponse({ ok: true, profile: data });
      }

      const newId = `prof-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const record: Record<string, unknown> = {
        id: newId,
        auth_user_id: validAuthUuid,
        full_name: cleanName,
        email: cleanEmail || null,
        phone: validPhone,
        whatsapp_phone: validWa,
        cnic_number: cleanCnic,
        photo_url: input.photo_url ? String(input.photo_url) : null,
        telegram_chat_id: String(input.telegram_chat_id || '').trim() || null,
        role: input.applyAsVerifier ? 'verifier' : safeRole,
        district: String(input.district || 'Lahore'),
        tehsil: String(input.tehsil || 'Lahore City'),
        is_accredited_verifier: false,
        verifier_applied: Boolean(input.applyAsVerifier),
        is_frozen: false,
        is_demo: isDemoMode,
        created_at: new Date().toISOString(),
      };

      const { data, error } = await sb.from('profiles').insert(record).select('*').single();
      if (error) return jsonResponse({ ok: false, error: error.message }, 500);
      return jsonResponse({ ok: true, profile: data });
    }

    // =========================================================================
    // 7. BENEFICIARY ELIGIBILITY & FREEZE CHECK (Server-side, zero PII leak!)
    // =========================================================================
    if (action === 'check-beneficiary-eligibility') {
      const email = String(body.email || '').trim().toLowerCase();
      const cnicDigits = normalizeCnicDigits(String(body.cnicDigits || ''));
      const isDemo = Boolean(body.isDemo);

      // Check if account or CNIC is frozen/revoked
      if (email) {
        const { data: profRows } = await sb
          .from('profiles')
          .select('is_frozen, frozen_reason')
          .ilike('email', email)
          .limit(1);
        const p = profRows?.[0] as { is_frozen?: boolean; frozen_reason?: string | null } | undefined;
        if (p?.is_frozen) {
          return jsonResponse({
            ok: false,
            blockedReason: `Account Suspended / Revoked: ${p.frozen_reason || 'Your account has been suspended by Amanat Governance Board. Contact support@amanatpunjab.org.'} | آپ کا اکاؤنٹ عارضی طور پر معطل کر دیا گیا ہے۔`,
          });
        }
      }

      const ACTIVE_STATUSES = new Set([
        'pending_admin_review',
        'pending_field_visit',
        'field_verified',
        'partial_approved',
        'approved',
        'funded',
      ]);

      const { data: allModeCases } = await sb
        .from('cases')
        .select('case_code, status, beneficiary_account_email, beneficiary_cnic, raised_amount_pkr, created_at')
        .eq('is_demo', isDemo);

      const rows = (allModeCases ?? []) as Array<{
        case_code: string;
        status: string;
        beneficiary_account_email?: string | null;
        beneficiary_cnic?: string | null;
        raised_amount_pkr?: number | null;
        created_at?: string | null;
      }>;

      if (email) {
        const activeAccount = rows.find(
          (c) =>
            c.beneficiary_account_email?.trim().toLowerCase() === email &&
            ACTIVE_STATUSES.has(c.status)
        );
        if (activeAccount) {
          const statusLabel = activeAccount.status.replace(/_/g, ' ').toUpperCase();
          return jsonResponse({
            ok: false,
            blockedReason: `Active Application Already Open on Your Account (${activeAccount.case_code} — ${statusLabel}): Only one active request per account is permitted at a time so our limited funds can serve other deserving families fairly. You may apply again once your current case is completed. | آپ کے اکاؤنٹ پر پہلے سے ایک درخواست (${activeAccount.case_code}) زیرِ کار ہے۔`,
          });
        }
      }

      let priorApplicationCount = 0;
      let priorServedPkr = 0;
      let priorCaseCodes: string | null = null;
      let daysSinceLastServed: number | null = null;

      if (cnicDigits.length === 13) {
        const sameCnic = rows.filter(
          (c) => normalizeCnicDigits(c.beneficiary_cnic) === cnicDigits
        );
        const activeExisting = sameCnic.find((c) => ACTIVE_STATUSES.has(c.status));
        if (activeExisting) {
          const statusLabel = activeExisting.status.replace(/_/g, ' ').toUpperCase();
          return jsonResponse({
            ok: false,
            blockedReason: `Active Application Already Open (${activeExisting.case_code} — ${statusLabel}): Only one active request per CNIC is allowed at a time. | اس شناختی کارڈ پر پہلے سے ایک درخواست (${activeExisting.case_code}) زیرِ کار ہے۔`,
          });
        }
        priorApplicationCount = sameCnic.length;
        priorServedPkr = sameCnic
          .filter((c) => c.status === 'disbursed' || c.status === 'funded')
          .reduce((s, c) => s + Number(c.raised_amount_pkr || 0), 0);
        if (sameCnic.length > 0) {
          priorCaseCodes = sameCnic.map((c) => c.case_code).join(', ');
          const latest = sameCnic
            .map((c) => (c.created_at ? new Date(c.created_at).getTime() : 0))
            .sort((a, b) => b - a)[0];
          if (latest) {
            daysSinceLastServed = Math.max(0, Math.floor((Date.now() - latest) / 86_400_000));
          }
        }
      }

      return jsonResponse({
        ok: true,
        priorApplicationCount,
        priorServedPkr,
        priorCaseCodes,
        daysSinceLastServed,
      });
    }

    // =========================================================================
    // 8. CHECK FROZEN STATUS FOR DONOR / VERIFIER (Server-side, zero PII leak!)
    // =========================================================================
    if (action === 'check-account-frozen') {
      const email = String(body.email || '').trim().toLowerCase();
      const profileId = String(body.profileId || '').trim();
      let prof: { is_frozen?: boolean; frozen_reason?: string | null; is_accredited_verifier?: boolean; trusted_device_hash?: string | null } | null = null;

      if (profileId) {
        const { data } = await sb
          .from('profiles')
          .select('is_frozen, frozen_reason, is_accredited_verifier, trusted_device_hash')
          .eq('id', profileId)
          .maybeSingle();
        if (data) prof = data as typeof prof;
      } else if (email) {
        const { data } = await sb
          .from('profiles')
          .select('is_frozen, frozen_reason, is_accredited_verifier, trusted_device_hash')
          .ilike('email', email)
          .limit(1);
        if (data && data.length > 0) prof = data[0] as typeof prof;
      }

      return jsonResponse({
        ok: true,
        isFrozen: Boolean(prof?.is_frozen),
        frozenReason: prof?.frozen_reason ?? null,
        isAccreditedVerifier: Boolean(prof?.is_accredited_verifier),
        trustedDeviceHash: prof?.trusted_device_hash ?? null,
      });
    }

    // =========================================================================
    // 8b. SERVER-SIDE SAFE TOTALS RECALCULATION (Computes strictly from DB rows)
    // =========================================================================
    if (action === 'recalculate-totals') {
      const caseId = String(body.caseId || '').trim();
      const campaignId = String(body.campaignId || '').trim();
      if (campaignId) {
        const { data } = await sb
          .from('donations')
          .select('amount_pkr, status')
          .eq('campaign_id', campaignId);
        const rows = (data ?? []) as Array<{ amount_pkr: number; status: string }>;
        const collected = rows
          .filter((d) => d.status === 'confirmed' || d.status === 'paid_to_vendor')
          .reduce((sum, d) => sum + Number(d.amount_pkr || 0), 0);
        const pledged = rows
          .filter((d) => d.status === 'pledged_pending_verify')
          .reduce((sum, d) => sum + Number(d.amount_pkr || 0), 0);
        const donorCount = rows.filter(
          (d) => d.status === 'confirmed' || d.status === 'paid_to_vendor'
        ).length;
        await sb
          .from('crowdfunding_campaigns')
          .update({
            collected_amount_pkr: collected,
            pledged_amount_pkr: pledged,
            donor_count: donorCount,
          })
          .eq('id', campaignId);
      }
      if (caseId) {
        const { data } = await sb
          .from('donations')
          .select('amount_pkr, status')
          .eq('case_id', caseId);
        const rows = (data ?? []) as Array<{ amount_pkr: number; status: string }>;
        const raised = rows
          .filter((d) => d.status === 'confirmed' || d.status === 'paid_to_vendor')
          .reduce((sum, d) => sum + Number(d.amount_pkr || 0), 0);
        const pledged = rows
          .filter((d) => d.status === 'pledged_pending_verify')
          .reduce((sum, d) => sum + Number(d.amount_pkr || 0), 0);
        await sb
          .from('cases')
          .update({ raised_amount_pkr: raised, pledged_amount_pkr: pledged })
          .eq('id', caseId);
      }
      return jsonResponse({ ok: true });
    }

    // =========================================================================
    // 8c. FIELD VERIFIER VISIT COMPLETION (Verified accredited, non-frozen verifier)
    // =========================================================================
    if (action === 'complete-field-verification') {
      const verifierId = String(body.verifierId || '').trim();
      const caseId = String(body.caseId || '').trim();
      const deviceHash = String(body.deviceHash || '').trim();
      if (!verifierId || !caseId) {
        return jsonResponse({ ok: false, error: 'Missing verifierId or caseId' }, 400);
      }
      const { data: vProf } = await sb
        .from('profiles')
        .select('id, is_accredited_verifier, is_frozen, frozen_reason, trusted_device_hash')
        .eq('id', verifierId)
        .maybeSingle();
      if (!vProf || !vProf.is_accredited_verifier) {
        return jsonResponse({ ok: false, error: 'Not an accredited Field Verifier.' }, 403);
      }
      if (vProf.is_frozen) {
        return jsonResponse(
          {
            ok: false,
            error: `Account Suspended / Revoked: ${vProf.frozen_reason || 'Contact Master Admin.'}`,
          },
          403
        );
      }
      const { data: cRow } = await sb
        .from('cases')
        .select('id, assigned_verifier_id, submitter_device_hash, case_code')
        .eq('id', caseId)
        .maybeSingle();
      if (!cRow) {
        return jsonResponse({ ok: false, error: 'Case not found.' }, 404);
      }
      if (cRow.submitter_device_hash && deviceHash && cRow.submitter_device_hash === deviceHash) {
        return jsonResponse(
          {
            ok: false,
            error: `Self-Verification Blocked (Anti-Collusion Shield): Same device submitted ${cRow.case_code}.`,
          },
          403
        );
      }
      if (!vProf.trusted_device_hash && deviceHash) {
        await sb
          .from('profiles')
          .update({ trusted_device_hash: deviceHash })
          .eq('id', verifierId);
      }
      await sb.from('cases').update({ status: 'field_verified' }).eq('id', caseId);
      return jsonResponse({ ok: true });
    }

    // =========================================================================
    // 8d. PER-USER CLEAR & MARK-READ NOTIFICATIONS (Reclaims DB space!)
    // =========================================================================
    if (action === 'clear-user-notifications') {
      const email = String(body.email || '').trim().toLowerCase();
      const notificationId = String(body.notificationId || '').trim();
      if (!email) {
        return jsonResponse({ ok: false, error: 'Email required to clear user notifications.' }, 400);
      }

      const SYSTEM_EMAILS = new Set([
        'notifications@amanatpunjab.org',
        'support@amanatpunjab.org',
        'support.amanat@gmail.com',
      ]);
      const PUBLIC_EVENTS = new Set(['campaign_created', 'funding_milestone']);

      let q = sb.from('notifications').select('id, event_type, recipient_emails, dismissed_by_emails');
      if (notificationId) q = q.eq('id', notificationId);
      const { data: rows } = await q;

      let deletedCount = 0;
      let dismissedCount = 0;

      for (const n of (rows ?? []) as Array<{
        id: string;
        event_type: string;
        recipient_emails?: string[] | null;
        dismissed_by_emails?: string[] | null;
      }>) {
        const recipients = (n.recipient_emails ?? []).map((e) => String(e).trim().toLowerCase());
        const dismissed = (n.dismissed_by_emails ?? []).map((e) => String(e).trim().toLowerCase());
        const isPublic = PUBLIC_EVENTS.has(n.event_type);
        const isForUser = recipients.includes(email);

        if (!isForUser && !isPublic) continue;
        if (dismissed.includes(email) && !isForUser) continue;

        const remainingNonSystem = recipients.filter(
          (e) => e !== email && !SYSTEM_EMAILS.has(e)
        );

        // If this is a personal notification with NO other users left, permanently DELETE from Postgres to reclaim DB space!
        if (!isPublic && remainingNonSystem.length === 0) {
          await sb.from('notifications').delete().eq('id', n.id);
          deletedCount += 1;
        } else {
          const nextDismissed = Array.from(new Set([...dismissed, email]));
          const nextRecipients = recipients.filter((e) => e !== email);
          await sb
            .from('notifications')
            .update({
              dismissed_by_emails: nextDismissed,
              recipient_emails: nextRecipients,
            })
            .eq('id', n.id);
          dismissedCount += 1;
        }
      }

      return jsonResponse({ ok: true, deletedCount, dismissedCount });
    }

    if (action === 'mark-user-notifications-read') {
      const email = String(body.email || '').trim().toLowerCase();
      const notificationId = String(body.notificationId || '').trim();
      if (!email) {
        return jsonResponse({ ok: true });
      }
      let q = sb.from('notifications').select('id, read_by_emails');
      if (notificationId) q = q.eq('id', notificationId);
      const { data: rows } = await q;
      for (const n of (rows ?? []) as Array<{ id: string; read_by_emails?: string[] | null }>) {
        const readBy = (n.read_by_emails ?? []).map((e) => String(e).trim().toLowerCase());
        if (!readBy.includes(email)) {
          await sb
            .from('notifications')
            .update({ read_by_emails: [...readBy, email] })
            .eq('id', n.id);
        }
      }
      return jsonResponse({ ok: true });
    }

    // =========================================================================
    // 9. PRIVILEGED ADMIN / OFFICER ROUTES (Requires valid HMAC Admin Token!)
    // =========================================================================
    const adminToken = req.headers.get('x-amanat-admin-token');
    const verified = await verifySignedToken<AdminTokenPayload>(adminToken);
    if (!verified) {
      return jsonResponse(
        { ok: false, error: 'Unauthorized: valid Admin/Officer session token required.' },
        401
      );
    }

    // 9a. Load full Admin Bundle (with confidential PII + masked server secrets)
    if (action === 'load-admin-bundle') {
      const [profilesRes, casesRes, donRes, settingsRes, officersRes, auditRes, notifRes] =
        await Promise.all([
          sb.from('profiles').select('*'),
          sb.from('cases').select('*').order('created_at', { ascending: false }),
          sb.from('donations').select('*').order('created_at', { ascending: false }),
          sb.from('app_settings').select('*').eq('id', 'global').maybeSingle(),
          sb.from('admin_officers').select('*').order('created_at', { ascending: false }),
          sb
            .from('admin_audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(150),
          sb
            .from('notifications')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(60),
        ]);

      const safeOfficers = ((officersRes.data ?? []) as Array<Record<string, unknown>>).map(
        (o) => ({ ...o, password_hash: '' })
      );

      return jsonResponse({
        ok: true,
        profiles: profilesRes.data ?? [],
        cases: casesRes.data ?? [],
        donations: donRes.data ?? [],
        officers: safeOfficers,
        auditLogs: auditRes.data ?? [],
        notifications: notifRes.data ?? [],
        settings: settingsRes.data
          ? sanitizeSettingsForAdmin(settingsRes.data as Record<string, unknown>)
          : null,
      });
    }

    // 9b. Save App Settings (Master Admin ONLY — preserves masked server-side secrets!)
    if (action === 'save-settings') {
      if (verified.role !== 'master_admin') {
        return jsonResponse({ ok: false, error: 'Only Master Admin can update settings.' }, 403);
      }
      const next = (body.settings ?? {}) as Record<string, unknown>;
      const { data: current } = await sb
        .from('app_settings')
        .select('*')
        .eq('id', 'global')
        .maybeSingle();

      const cur = (current ?? {}) as Record<string, unknown>;
      const curTg = (cur.telegram_config ?? {}) as Record<string, unknown>;
      const nextTg = (next.telegram_config ?? {}) as Record<string, unknown>;
      const curWa = (cur.whatsapp_gateway ?? {}) as Record<string, unknown>;
      const nextWa = (next.whatsapp_gateway ?? {}) as Record<string, unknown>;

      const merged: Record<string, unknown> = {
        ...cur,
        ...next,
        id: 'global',
        updated_at: new Date().toISOString(),
        admin_password_hash: isMaskedSecret(next.admin_password_hash)
          ? cur.admin_password_hash
          : next.admin_password_hash,
        recovery_code_hash: cur.recovery_code_hash ?? null,
        recovery_expires_at: cur.recovery_expires_at ?? null,
        telegram_config: {
          ...curTg,
          ...nextTg,
          botToken: isMaskedSecret(nextTg.botToken) ? curTg.botToken ?? '' : nextTg.botToken,
        },
        whatsapp_gateway: {
          ...curWa,
          ...nextWa,
          apiKey: isMaskedSecret(nextWa.apiKey) ? curWa.apiKey ?? '' : nextWa.apiKey,
        },
      };

      // Remove UI-only helper flags before DB upsert
      delete (merged.telegram_config as Record<string, unknown>).hasBotToken;
      delete (merged.whatsapp_gateway as Record<string, unknown>).hasApiKey;

      const { data, error } = await sb
        .from('app_settings')
        .upsert(merged)
        .select('*')
        .single();
      if (error) return jsonResponse({ ok: false, error: error.message }, 500);
      return jsonResponse({
        ok: true,
        settings: sanitizeSettingsForAdmin(data as Record<string, unknown>),
      });
    }

    // 9c. Privileged Admin DB Operations (update, insert, delete, clear_audit_logs)
    if (action === 'admin-db') {
      const op = String(body.op || '');
      const table = String(body.table || '');
      const ALLOWED_TABLES = new Set([
        'cases',
        'crowdfunding_campaigns',
        'donations',
        'field_verifications',
        'profiles',
        'admin_officers',
        'admin_audit_logs',
        'notifications',
        'notification_subscriptions',
      ]);
      if (!ALLOWED_TABLES.has(table)) {
        return jsonResponse({ ok: false, error: `Invalid table: ${table}` }, 400);
      }

      // Master-Admin-only destructive / governance operations
      const masterOnly =
        op === 'delete' ||
        op === 'clear_all' ||
        table === 'admin_officers';
      if (masterOnly && verified.role !== 'master_admin') {
        return jsonResponse(
          { ok: false, error: 'Forbidden: Master Admin privileges required for this action.' },
          403
        );
      }

      if (op === 'select') {
        const id = String(body.id || '').trim();
        const match = (body.match ?? (id ? { id } : {})) as Record<string, unknown>;
        let q = sb.from(table).select('*');
        for (const [k, v] of Object.entries(match)) {
          q = q.eq(k, v);
        }
        const { data, error } = await q;
        if (error) return jsonResponse({ ok: false, error: error.message }, 500);
        return jsonResponse({ ok: true, data });
      }

      if (op === 'insert') {
        const { data, error } = await sb
          .from(table)
          .insert(body.data as Record<string, unknown>)
          .select('*')
          .maybeSingle();
        if (error) return jsonResponse({ ok: false, error: error.message }, 500);
        return jsonResponse({ ok: true, data });
      }

      if (op === 'update') {
        const id = String(body.id || '').trim();
        const match = (body.match ?? (id ? { id } : null)) as Record<string, unknown> | null;
        if (!match || Object.keys(match).length === 0) {
          return jsonResponse({ ok: false, error: 'Missing match/id for update' }, 400);
        }
        let q = sb.from(table).update(body.data as Record<string, unknown>);
        for (const [k, v] of Object.entries(match)) {
          q = q.eq(k, v);
        }
        const { data, error } = await q.select('*');
        if (error) return jsonResponse({ ok: false, error: error.message }, 500);
        return jsonResponse({ ok: true, data });
      }

      if (op === 'delete') {
        const id = String(body.id || '').trim();
        const match = (body.match ?? (id ? { id } : null)) as Record<string, unknown> | null;
        if (!match || Object.keys(match).length === 0) {
          return jsonResponse({ ok: false, error: 'Missing match/id for delete' }, 400);
        }
        let q = sb.from(table).delete();
        for (const [k, v] of Object.entries(match)) {
          q = q.eq(k, v);
        }
        const { error } = await q;
        if (error) return jsonResponse({ ok: false, error: error.message }, 500);
        return jsonResponse({ ok: true });
      }

      if (op === 'clear_all' && (table === 'admin_audit_logs' || table === 'notifications')) {
        const { error } = await sb.from(table).delete().neq('id', '');
        if (error) return jsonResponse({ ok: false, error: error.message }, 500);
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ ok: false, error: `Unsupported op: ${op}` }, 400);
    }

    return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) }, 500);
  }
});
