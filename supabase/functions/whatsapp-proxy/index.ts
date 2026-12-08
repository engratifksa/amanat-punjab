// Supabase Edge Function (Deno) — Secure WhatsApp Gateway Proxy
// Keeps `whatsapp_gateway.apiKey` strictly server-side (never exposed to browsers).
// - `action: 'check-number'`: Public lightweight WhatsApp registration check for SmartWhatsAppPhoneField
// - `action: 'status' | 'send' | 'logout'`: Protected by HMAC-SHA256 signed Admin/Officer session token

import { createClient } from 'npm:@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-amanat-admin-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function getAdminClient() {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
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

interface AdminTokenPayload {
  role: 'master_admin' | 'officer';
  actorName: string;
  officerId?: string | null;
  exp: number;
}

async function verifyAdminToken(token: string | null): Promise<AdminTokenPayload | null> {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sigHex] = token.split('.');
  if (!payloadB64 || !sigHex) return null;
  const expected = await hmacSign(payloadB64);
  if (expected !== sigHex) return null;
  try {
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(payloadB64), (c) => c.charCodeAt(0))
    );
    const parsed = JSON.parse(json) as AdminTokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function loadWhatsAppConfig(): Promise<{
  enabled: boolean;
  gatewayUrl: string;
  apiKey: string;
}> {
  const envUrl = (Deno.env.get('WHATSAPP_GATEWAY_URL') ?? '').trim().replace(/\/+$/, '');
  const envKey = (Deno.env.get('WHATSAPP_GATEWAY_KEY') ?? '').trim();

  const sb = getAdminClient();
  const { data } = await sb
    .from('app_settings')
    .select('whatsapp_gateway')
    .eq('id', 'global')
    .maybeSingle();

  const cfg = (data?.whatsapp_gateway ?? {}) as {
    enabled?: boolean;
    gatewayUrl?: string;
    apiKey?: string;
  };

  return {
    enabled: Boolean(cfg.enabled),
    gatewayUrl: (cfg.gatewayUrl || envUrl || '').trim().replace(/\/+$/, ''),
    apiKey: (cfg.apiKey || envKey || '').trim(),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: 'check-number' | 'status' | 'send' | 'logout';
      phone?: string;
      phones?: string[];
      text?: string;
      gatewayUrlOverride?: string;
      apiKeyOverride?: string;
    };

    const action = body.action;
    if (!action) {
      return jsonResponse({ ok: false, error: 'Missing action' }, 400);
    }

    const cfg = await loadWhatsAppConfig();
    const targetUrl = (body.gatewayUrlOverride?.trim() || cfg.gatewayUrl).replace(/\/+$/, '');
    const targetKey = (body.apiKeyOverride?.trim() || cfg.apiKey).trim();

    if (!targetUrl || targetUrl.includes('localhost') || targetUrl.includes('127.0.0.1')) {
      return jsonResponse({ ok: false, available: null, error: 'Public WhatsApp gateway not configured' });
    }

    // 1. Public lightweight WhatsApp registration check
    if (action === 'check-number') {
      if (!cfg.enabled) {
        return jsonResponse({ ok: false, available: null, error: 'WhatsApp gateway disabled' });
      }
      const digits = String(body.phone || '').replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        return jsonResponse({ ok: false, available: null, error: 'Invalid phone digits' }, 400);
      }
      const res = await fetch(`${targetUrl}/check-number`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Amanat-WA-Key': cfg.apiKey,
        },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ phone: digits }),
      });
      if (!res.ok) {
        return jsonResponse({ ok: false, available: null, error: `Gateway HTTP ${res.status}` });
      }
      const data = (await res.json()) as { available?: boolean | null };
      return jsonResponse({ ok: true, available: data.available ?? null });
    }

    // 2. Privileged Admin/Officer actions: status, send, logout
    const adminToken = req.headers.get('x-amanat-admin-token');
    const verified = await verifyAdminToken(adminToken);
    if (!verified) {
      return jsonResponse(
        { ok: false, error: 'Unauthorized: valid Admin session token required.' },
        401
      );
    }

    if (action === 'status') {
      const res = await fetch(`${targetUrl}/status`, {
        headers: { 'X-Amanat-WA-Key': targetKey },
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({}));
      return jsonResponse(data, res.status);
    }

    if (action === 'send') {
      const res = await fetch(`${targetUrl}/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Amanat-WA-Key': targetKey,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          phone: body.phone,
          phones: body.phones,
          text: body.text,
        }),
      });
      const data = await res.json().catch(() => ({}));
      return jsonResponse(data, res.status);
    }

    if (action === 'logout') {
      if (verified.role !== 'master_admin') {
        return jsonResponse({ ok: false, error: 'Only Master Admin can unlink WhatsApp SIM.' }, 403);
      }
      const res = await fetch(`${targetUrl}/logout`, {
        method: 'POST',
        headers: { 'X-Amanat-WA-Key': targetKey },
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({}));
      return jsonResponse(data, res.status);
    }

    return jsonResponse({ ok: false, error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) }, 500);
  }
});
