// Supabase Edge Function (Deno) — Zero-Cost Stateless Email 6-Digit OTP Verification
// Prevents bots and fake email sign-ups by requiring real inbox ownership before session creation.
// Uses HMAC-SHA256 signed challenge tokens (stateless across Deno isolates) + Resend Primary / Gmail fallback.

import nodemailer from 'npm:nodemailer@6.9.16';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return toHex(sig);
}

async function sha256(message: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
  return toHex(digest);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as {
      action: 'send' | 'verify';
      email?: string;
      code?: string;
      challengeToken?: string;
      role?: string;
    };

    const resendApiKey = (Deno.env.get('RESEND_API_KEY') ?? '').trim();
    const gmailUser = (Deno.env.get('GMAIL_USER') ?? 'support.amanat@gmail.com').trim();
    const gmailAppPassword = (Deno.env.get('GMAIL_APP_PASSWORD') ?? '').trim();
    const signingSecret =
      Deno.env.get('OTP_SIGNING_SECRET') ||
      resendApiKey ||
      gmailAppPassword ||
      'amanat-punjab-otp-secret-2026';

    const cleanEmail = (body.email ?? '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return new Response(JSON.stringify({ ok: false, error: 'Please enter a valid email address.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.action === 'send') {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      const code = String(100000 + (arr[0] % 900000));
      const expiresAt = Date.now() + 10 * 60 * 1000;
      const codeHash = await sha256(`${cleanEmail}:${code}`);
      const payloadStr = `${cleanEmail}|${codeHash}|${expiresAt}`;
      const sig = await hmacSha256(signingSecret, payloadStr);
      const challengeToken = btoa(`${payloadStr}|${sig}`);

      const subject = `Amanat Verification Code: ${code}`;
      const plainText = `Assalam-o-Alaikum,\n\nYour Amanat Punjab verification code is: ${code}\nIt expires in 10 minutes. Never share this code with anyone.\n\nالسلام علیکم، آپ کا امانت پنجاب تصدیقی کوڈ: ${code} (10 منٹ تک کارآمد)\n\nhttps://www.amanatpunjab.org`;
      const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F3F7F5;font-family:'Segoe UI',Arial,sans-serif;color:#0F172A;">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #D1FAE5;">
      <tr><td style="background:#064E3B;padding:20px 24px;color:#FFFFFF;border-bottom:3px solid #D97706;">
        <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#FDE68A;font-weight:700;">Amanat Shield · Account Verification</div>
        <div style="font-size:18px;font-weight:800;margin-top:4px;">Amanat (امانت) — Direct Welfare Escrow</div>
      </td></tr>
      <tr><td style="padding:26px 24px;text-align:center;">
        <p style="margin:0 0 12px 0;font-size:14px;color:#334155;">Assalam-o-Alaikum! Enter this 6-digit code to verify your email address on Amanat Punjab:</p>
        <div style="display:inline-block;margin:10px 0 16px 0;padding:14px 28px;background:#ECFDF5;border:2px solid #059669;border-radius:14px;font-size:30px;font-weight:900;letter-spacing:8px;color:#064E3B;font-family:monospace;">${code}</div>
        <p style="margin:0;font-size:12px;color:#64748B;">Valid for 10 minutes. If you did not request this code, you may safely ignore this email.</p>
        <p dir="rtl" style="margin:14px 0 0 0;font-size:13px;color:#065F46;">آپ کا 6 ہندسوں والا تصدیقی کوڈ: <strong>${code}</strong> (10 منٹ تک کارآمد)</p>
      </td></tr>
      <tr><td style="padding:14px 24px;background:#F8FAF9;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;text-align:center;">
        Official Verification · Amanat Direct Welfare (amanatpunjab.org)
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

      let delivered = false;
      if (resendApiKey) {
        try {
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: 'Amanat Direct Welfare <notifications@amanatpunjab.org>',
              to: [cleanEmail],
              reply_to: 'support@amanatpunjab.org',
              subject,
              text: plainText,
              html,
            }),
          });
          if (res.ok) delivered = true;
        } catch (err) {
          console.warn('Resend OTP send error, trying Gmail fallback:', err);
        }
      }

      if (!delivered && gmailAppPassword) {
        try {
          const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: { user: gmailUser, pass: gmailAppPassword },
          });
          await transporter.sendMail({
            from: `"Amanat Direct Welfare" <${gmailUser}>`,
            to: cleanEmail,
            replyTo: 'support@amanatpunjab.org',
            subject,
            text: plainText,
            html,
          });
          delivered = true;
        } catch (err) {
          console.error('Gmail OTP fallback error:', err);
        }
      }

      if (!delivered) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Could not deliver verification email right now. Please try Google Sign-In.' }),
          { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ ok: true, challengeToken }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.action === 'verify') {
      const enteredCode = (body.code ?? '').trim();
      const token = (body.challengeToken ?? '').trim();
      if (!/^\d{6}$/.test(enteredCode) || !token) {
        return new Response(JSON.stringify({ ok: false, error: 'Please enter the exact 6-digit code.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      let decoded = '';
      try {
        decoded = atob(token);
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid verification session. Please request a new code.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const parts = decoded.split('|');
      if (parts.length !== 4) {
        return new Response(JSON.stringify({ ok: false, error: 'Malformed verification token.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const [tokEmail, tokCodeHash, tokExpiresStr, tokSig] = parts;
      const expectedSig = await hmacSha256(signingSecret, `${tokEmail}|${tokCodeHash}|${tokExpiresStr}`);
      if (tokSig !== expectedSig || tokEmail !== cleanEmail) {
        return new Response(JSON.stringify({ ok: false, error: 'Verification token mismatch. Please request a new code.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (Date.now() > Number(tokExpiresStr)) {
        return new Response(JSON.stringify({ ok: false, error: 'Code expired (10-minute limit). Please request a new code.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const enteredHash = await sha256(`${cleanEmail}:${enteredCode}`);
      if (enteredHash !== tokCodeHash) {
        return new Response(JSON.stringify({ ok: false, error: 'Incorrect 6-digit code. Please check your inbox and try again.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true, verifiedEmail: cleanEmail }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: false, error: 'Unsupported action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
