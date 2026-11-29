// Supabase Edge Function (Deno) — Cloudflare Turnstile Server-Side Token Verifier ($0/month)
// Verifies Turnstile tokens against Cloudflare siteverify API when TURNSTILE_SECRET_KEY is configured.
// Returns `{ ok: true, mode: 'unconfigured' }` gracefully until secret key is added.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as { token?: string };
    const secret = (Deno.env.get('TURNSTILE_SECRET_KEY') ?? '').trim();

    if (!secret) {
      return new Response(
        JSON.stringify({ ok: true, mode: 'unconfigured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = (body.token ?? '').trim();
    if (!token) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Please complete the human verification check before submitting.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const formData = new URLSearchParams();
    formData.append('secret', secret);
    formData.append('response', token);

    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });
    const verifyJson = (await verifyRes.json()) as { success?: boolean; 'error-codes'?: string[] };

    if (!verifyJson.success) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Bot verification failed or expired. Please refresh the check and try again.',
          codes: verifyJson['error-codes'] ?? [],
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ ok: true, mode: 'verified' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: String(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
