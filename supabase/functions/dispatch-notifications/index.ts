// Supabase Edge Function (Deno) — Zero-Cost 3-Channel Notification Dispatcher
// Primary Email: Resend Free Tier (notifications@amanatpunjab.org, Reply-To: support@amanatpunjab.org)
//                with SPF + DKIM + DMARC alignment for Primary Inbox placement.
// Automatic Fallback: Gmail SMTP (support.amanat@gmail.com) if Resend is unconfigured,
//                     domain is still verifying, or daily free quota (100/day) is reached.
// Telegram: Rich HTML cards via free Telegram Bot API.

import nodemailer from 'npm:nodemailer@6.9.16';
import { createClient } from 'npm:@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

async function loadServerMessagingConfig(): Promise<{
  botToken: string;
  waEnabled: boolean;
  waUrl: string;
  waKey: string;
}> {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return { botToken: '', waEnabled: false, waUrl: '', waKey: '' };
  }
  try {
    const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await sb
      .from('app_settings')
      .select('telegram_config, whatsapp_gateway')
      .eq('id', 'global')
      .maybeSingle();
    const tg = (data?.telegram_config ?? {}) as { botToken?: string };
    const wa = (data?.whatsapp_gateway ?? {}) as {
      enabled?: boolean;
      gatewayUrl?: string;
      apiKey?: string;
    };
    return {
      botToken: String(tg.botToken || '').trim(),
      waEnabled: Boolean(wa.enabled),
      waUrl: String(wa.gatewayUrl || '').trim().replace(/\/+$/, ''),
      waKey: String(wa.apiKey || '').trim(),
    };
  } catch {
    return { botToken: '', waEnabled: false, waUrl: '', waKey: '' };
  }
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface DispatchPayload {
  senderEmail?: string;
  recipientEmails: string[];
  emailSubject: string;
  emailHtml: string;
  emailText?: string;
  recipientTelegramIds: string[];
  telegramText: string;
  recipientWhatsAppPhones?: string[];
  whatsappText?: string;
  whatsappGatewayUrl?: string;
  whatsappGatewayKey?: string;
  caseId?: string | null;
  campaignId?: string | null;
  audience?: 'donor' | 'beneficiary' | 'both';
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|tr|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const payload = (await req.json()) as DispatchPayload;
    const resendApiKey = (Deno.env.get('RESEND_API_KEY') ?? '').trim();
    const resendFrom =
      (Deno.env.get('RESEND_FROM_EMAIL') ?? '').trim() ||
      'Amanat Direct Welfare <notifications@amanatpunjab.org>';
    const resendReplyTo =
      (Deno.env.get('RESEND_REPLY_TO') ?? '').trim() || 'support@amanatpunjab.org';

    const gmailUser =
      Deno.env.get('GMAIL_USER') ?? payload.senderEmail ?? 'support.amanat@gmail.com';
    const gmailAppPassword = Deno.env.get('GMAIL_APP_PASSWORD') ?? '';
    const serverCfg = await loadServerMessagingConfig();
    const botToken = (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim() || serverCfg.botToken;

    const results = {
      email: 'skipped' as 'delivered' | 'failed' | 'skipped',
      emailProvider: 'none' as 'resend' | 'gmail' | 'mixed' | 'none',
      telegram: 'skipped' as 'delivered' | 'failed' | 'skipped',
      whatsapp: 'skipped' as 'delivered' | 'failed' | 'skipped',
      emailCount: 0,
      telegramCount: 0,
      whatsappCount: 0,
    };

    const resolvedEmails = [...(payload.recipientEmails ?? [])];
    const resolvedTg = [...(payload.recipientTelegramIds ?? [])];
    const resolvedWa = [...(payload.recipientWhatsAppPhones ?? [])];

    // Server-side recipient resolution (so browser never needs direct PII access to cases/profiles)
    if (SUPABASE_URL && SERVICE_ROLE_KEY && (payload.caseId || payload.campaignId || resolvedEmails.length > 0)) {
      try {
        const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const audience = payload.audience ?? 'both';
        if (payload.campaignId && (audience === 'donor' || audience === 'both')) {
          const { data: dons } = await sb
            .from('donations')
            .select('donor_email')
            .eq('campaign_id', payload.campaignId);
          for (const d of (dons ?? []) as Array<{ donor_email?: string | null }>) {
            if (d.donor_email) resolvedEmails.push(d.donor_email);
          }
        }
        if (payload.caseId) {
          if (audience === 'donor' || audience === 'both') {
            const { data: dons } = await sb
              .from('donations')
              .select('donor_email')
              .eq('case_id', payload.caseId);
            for (const d of (dons ?? []) as Array<{ donor_email?: string | null }>) {
              if (d.donor_email) resolvedEmails.push(d.donor_email);
            }
          }
          if (audience === 'beneficiary' || audience === 'both') {
            const { data: cRow } = await sb
              .from('cases')
              .select('beneficiary_account_email, beneficiary_phone')
              .eq('id', payload.caseId)
              .maybeSingle();
            const cObj = cRow as { beneficiary_account_email?: string | null; beneficiary_phone?: string | null } | null;
            if (cObj?.beneficiary_account_email) resolvedEmails.push(cObj.beneficiary_account_email);
            if (cObj?.beneficiary_phone?.trim()) resolvedWa.push(cObj.beneficiary_phone.trim());
          }
        }
        const lookupEmails = Array.from(
          new Set(
            resolvedEmails
              .map((e) => String(e || '').trim().toLowerCase())
              .filter((e) => e.includes('@'))
          )
        );
        if (lookupEmails.length > 0) {
          const { data: profs } = await sb
            .from('profiles')
            .select('email, telegram_chat_id, whatsapp_phone, phone')
            .in('email', lookupEmails);
          for (const p of (profs ?? []) as Array<{
            telegram_chat_id?: string | null;
            whatsapp_phone?: string | null;
            phone?: string | null;
          }>) {
            if (p.telegram_chat_id?.trim()) resolvedTg.push(p.telegram_chat_id.trim());
            const num = p.whatsapp_phone?.trim() || p.phone?.trim();
            if (num) resolvedWa.push(num);
          }
        }
      } catch (resolveErr) {
        console.warn('Server-side recipient resolve warning:', resolveErr);
      }
    }

    const uniqueRecipients = Array.from(
      new Set(
        resolvedEmails
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e.includes('@'))
      )
    );
    const uniqueTelegramIds = Array.from(
      new Set(resolvedTg.map((t) => String(t || '').trim()).filter(Boolean))
    );

    // 1. Dispatch Transactional Emails (Resend Primary → Gmail SMTP Automatic Fallback)
    if (uniqueRecipients.length > 0 && (resendApiKey || gmailAppPassword)) {
      const plainText =
        payload.emailText?.trim() || stripHtmlToPlainText(payload.emailHtml);

      let resendSent = 0;
      let gmailSent = 0;
      const fallbackRecipients: string[] = [];

      if (resendApiKey) {
        for (const toAddr of uniqueRecipients) {
          try {
            const res = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${resendApiKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                from: resendFrom,
                to: [toAddr],
                reply_to: resendReplyTo,
                subject: payload.emailSubject,
                text: plainText,
                html: payload.emailHtml,
                headers: {
                  'X-Auto-Response-Suppress': 'All',
                },
              }),
            });

            if (res.ok) {
              resendSent += 1;
            } else {
              const errBody = await res.text();
              console.warn(`Resend failed for ${toAddr} (${res.status}), falling back to Gmail SMTP:`, errBody);
              fallbackRecipients.push(toAddr);
            }
          } catch (singleErr) {
            console.warn(`Resend network error for ${toAddr}, falling back to Gmail SMTP:`, singleErr);
            fallbackRecipients.push(toAddr);
          }
        }
      } else {
        fallbackRecipients.push(...uniqueRecipients);
      }

      // Automatic Gmail SMTP fallback for any unsent recipients (zero lost emails)
      if (fallbackRecipients.length > 0 && gmailAppPassword) {
        try {
          const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
              user: gmailUser,
              pass: gmailAppPassword,
            },
          });

          for (const toAddr of fallbackRecipients) {
            try {
              await transporter.sendMail({
                from: `"Amanat Direct Welfare" <${gmailUser}>`,
                to: toAddr,
                replyTo: resendReplyTo || gmailUser,
                subject: payload.emailSubject,
                text: plainText,
                html: payload.emailHtml,
                headers: {
                  'X-Auto-Response-Suppress': 'All',
                },
              });
              gmailSent += 1;
            } catch (singleErr) {
              console.error(`Gmail SMTP error for ${toAddr}:`, singleErr);
            }
          }
        } catch (err) {
          console.error('Gmail SMTP transport error:', err);
        }
      }

      const totalSent = resendSent + gmailSent;
      results.emailCount = totalSent;
      results.email = totalSent > 0 ? 'delivered' : 'failed';
      results.emailProvider =
        resendSent > 0 && gmailSent > 0
          ? 'mixed'
          : resendSent > 0
            ? 'resend'
            : gmailSent > 0
              ? 'gmail'
              : 'none';
    }

    // 2. Dispatch Rich Telegram Card via Free Telegram Bot API
    if (botToken && uniqueTelegramIds.length > 0) {
      let sent = 0;
      for (const chatId of uniqueTelegramIds) {
        try {
          const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: payload.telegramText,
              parse_mode: 'HTML',
            }),
          });
          if (res.ok) sent += 1;
        } catch (err) {
          console.error('Telegram send error:', err);
        }
      }
      results.telegram = sent > 0 ? 'delivered' : 'failed';
      results.telegramCount = sent;
    }

    // 3. Dispatch Bilingual WhatsApp Alert via Self-Hosted Amanat WhatsApp Gateway API (server-side config)
    const waUrl = (
      Deno.env.get('WHATSAPP_GATEWAY_URL') ??
      (serverCfg.waEnabled ? serverCfg.waUrl : '') ??
      payload.whatsappGatewayUrl ??
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    const waKey = (
      Deno.env.get('WHATSAPP_GATEWAY_KEY') ??
      serverCfg.waKey ??
      payload.whatsappGatewayKey ??
      ''
    ).trim();
    const waPhones = Array.from(
      new Set(
        resolvedWa
          .map((p) => String(p || '').trim())
          .filter((p) => p.replace(/\D/g, '').length >= 10)
      )
    );
    const isPublicWaUrl =
      waUrl.startsWith('https://') ||
      (waUrl.startsWith('http://') &&
        !waUrl.includes('localhost') &&
        !waUrl.includes('127.0.0.1'));

    if (isPublicWaUrl && waPhones.length > 0 && payload.whatsappText?.trim()) {
      try {
        const waRes = await fetch(`${waUrl}/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Amanat-WA-Key': waKey,
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            phones: waPhones,
            text: payload.whatsappText.trim(),
          }),
        });
        if (waRes.ok) {
          const waJson = (await waRes.json()) as { deliveredCount?: number };
          const count = waJson.deliveredCount ?? 0;
          results.whatsappCount = count;
          results.whatsapp = count > 0 ? 'delivered' : 'failed';
        } else {
          results.whatsapp = 'failed';
        }
      } catch (waErr) {
        console.warn('WhatsApp Gateway dispatch error (non-blocking):', waErr);
        results.whatsapp = 'failed';
      }
    }

    return new Response(JSON.stringify({ ok: true, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
