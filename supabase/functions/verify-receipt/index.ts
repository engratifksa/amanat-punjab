// Supabase Edge Function (Deno) — Amanat Shield Smart Receipt Intelligence Engine
// Inspects uploaded donor payment screenshots using Gemini 2.5 Flash Free Vision API
// (when GEMINI_API_KEY secret is configured) to detect:
//   - Genuine Pakistani bank/Raast/IBFT/JazzCash/EasyPaisa receipt vs random photo/selfie/meme
//   - Transaction status (Successful/Completed vs Pending/Failed/Cancelled)
//   - Cross-check of printed PKR amount, Transaction Ref, Receiver IBAN/Title, and Date
//   - Obvious tampering signals
// Gracefully returns `{ ok: true, mode: 'heuristic_fallback' }` when GEMINI_API_KEY is unset
// so the client's local forensic engine still protects the form at $0 cost.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface VerifyReceiptRequest {
  documentType?: 'donor_receipt' | 'beneficiary_invoice' | 'verifier_portrait';
  imageDataUrl: string;
  declaredAmountPkr?: number;
  declaredTxRef?: string;
  expectedIban?: string;
  expectedAccountTitle?: string;
  expectedChannel?: string;
  allExpectedAccounts?: Array<{ value: string; accountTitle: string }>;
  vendorName?: string;
  caseCategory?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as VerifyReceiptRequest;
    const geminiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();

    if (!body.imageDataUrl || !body.imageDataUrl.startsWith('data:image/')) {
      return new Response(
        JSON.stringify({
          ok: true,
          mode: 'ai_vision',
          is_payment_receipt: false,
          transaction_status: 'unknown',
          trust_score: 0,
          verdict: 'blocked',
          reason_en: 'Attachment must be a valid image of your payment receipt.',
          reason_ur: 'ادائیگی کی رسید کی درست تصویر اپ لوڈ کرنا لازمی ہے۔',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!geminiKey) {
      return new Response(
        JSON.stringify({ ok: true, mode: 'heuristic_fallback' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const match = body.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return new Response(
        JSON.stringify({ ok: true, mode: 'heuristic_fallback' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const mimeType = match[1];
    const base64Data = match[2];

    const isBeneficiaryInvoice = body.documentType === 'beneficiary_invoice';
    const isVerifierPortrait = body.documentType === 'verifier_portrait';
    const declaredAmount = Number(body.declaredAmountPkr ?? 0);
    const officialAccountsText =
      Array.isArray(body.allExpectedAccounts) && body.allExpectedAccounts.length > 0
        ? body.allExpectedAccounts
            .map((a) => `${a.accountTitle || 'Amanat'} (${a.value})`)
            .join(' | ')
        : `${body.expectedAccountTitle || 'Amanat'} (${body.expectedIban || 'Amanat Escrow'})`;

    const prompt = isVerifierPortrait
      ? `You are a strict identity portrait validator for Amanat Direct Welfare Escrow Field Verifier ID cards.
Inspect the attached image and decide whether it is a clear, real human portrait / headshot photograph suitable for an official volunteer ID badge.

STRICT RULES:
- "is_payment_receipt": set TRUE ONLY if the image clearly shows a real human person's face/headshot (passport-style or clear selfie).
- MUST set FALSE for QR codes, barcodes, logos, cartoons, illustrations, anime, animals, landscapes, blank images, bank receipts, CNIC cards, documents, memes, or blurry/obscured non-face photos.

Return ONLY valid JSON with these exact keys:
{
  "is_payment_receipt": boolean,
  "transaction_status": "successful",
  "extracted_amount_pkr": null,
  "extracted_tx_ref": null,
  "extracted_receiver": null,
  "extracted_date": null,
  "amount_matches": true,
  "receiver_mismatch": false,
  "tamper_signals": string[],
  "short_summary": string
}`
      : isBeneficiaryInvoice
      ? `You are a Pakistani welfare case document inspector for Amanat Direct Welfare Escrow.
Inspect the attached image and compare it against the applicant's declared request:
- Requested Amount: PKR ${declaredAmount}
- Case Category: ${body.caseCategory || 'welfare'}
- Named Vendor / Hospital / Institution: ${body.vendorName || 'not provided'}

Return ONLY valid JSON with these exact keys:
{
  "is_payment_receipt": boolean, // true ONLY if this is genuinely a hospital quotation, medical prescription, pharmacy bill, school/university fee challan, utility bill, rent agreement, or vendor quotation/invoice. false for selfies, landscapes, memes, blank images, or unrelated photos.
  "transaction_status": "successful",
  "extracted_amount_pkr": number | null,
  "extracted_tx_ref": string | null,
  "extracted_receiver": string | null,
  "extracted_date": string | null,
  "amount_matches": boolean,
  "receiver_mismatch": false,
  "tamper_signals": string[],
  "short_summary": string
}`
      : `You are a strict Pakistani banking & digital wallet payment receipt fraud inspector for Amanat Direct Welfare Escrow.
Inspect the attached image carefully and compare it against the donor's declared details:
- Declared Amount: PKR ${declaredAmount}
- Declared Transaction Ref: ${body.declaredTxRef || 'not provided'}
- Official Amanat Escrow Receiver Accounts (transfer to ANY of these is valid): ${officialAccountsText}
- Selected Payment Channel: ${body.expectedChannel || 'Bank/Raast/Wallet'}

CRITICAL RULES:
1. "is_payment_receipt": true ONLY for a completed bank/Raast/IBFT/JazzCash/EasyPaisa/SadaPay/NayaPay/Alfa/Meezan transfer receipt. MUST be false for bank app home screens, "Account Selection", "Add New Account", IBAN info cards, balance screens, selfies, or unrelated photos.
2. "extracted_amount_pkr": extract the exact numeric transfer amount in PKR (e.g. 100 for "PKR 100" or "Rs. 100.00"). Do NOT confuse account balance or fee with transfer amount.
3. "amount_matches": true ONLY if extracted_amount_pkr equals ${declaredAmount} (within +/- 1 PKR).
4. "receiver_mismatch": set false if the receiver ("To" / "transferred to") matches ANY of the official Amanat escrow accounts above — ALLOWING masked account digits (e.g. "*******9003" matching "0305-6299003", or "***********7277" matching "PK91MEZN0098430105967277") and minor Pakistani phonetic spelling variations (e.g. "KASHIF RAFEEQ" matching "Kashif Rafique"). Set true ONLY if the money was clearly sent to an unrelated person/account.

Return ONLY valid JSON with these exact keys:
{
  "is_payment_receipt": boolean,
  "transaction_status": "successful" | "pending" | "failed" | "unknown",
  "extracted_amount_pkr": number | null,
  "extracted_tx_ref": string | null,
  "extracted_receiver": string | null,
  "extracted_date": string | null,
  "amount_matches": boolean,
  "receiver_mismatch": boolean,
  "tamper_signals": string[],
  "short_summary": string
}`;

    const MODELS = [
      'gemini-2.5-flash',
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
    ];
    let aiRes: Response | null = null;
    let usedModel = '';
    for (const model of MODELS) {
      try {
        const attempt = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey,
            },
            signal: AbortSignal.timeout(7000),
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inline_data: { mime_type: mimeType, data: base64Data } },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.1,
              },
            }),
          }
        );
        if (attempt.ok) {
          aiRes = attempt;
          usedModel = model;
          break;
        }
        console.warn(`Gemini Vision ${model} HTTP ${attempt.status}`);
        aiRes = attempt;
      } catch (attemptErr) {
        console.warn(`Gemini Vision ${model} timeout/error:`, attemptErr);
      }
    }

    if (!aiRes || !aiRes.ok) {
      return new Response(
        JSON.stringify({ ok: true, mode: 'heuristic_fallback', fallback_status: aiRes?.status ?? 500 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    console.log(`Gemini Vision verified with ${usedModel}`);

    const aiJson = await aiRes.json();
    const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(rawText) as {
      is_payment_receipt?: boolean;
      transaction_status?: 'successful' | 'pending' | 'failed' | 'unknown';
      extracted_amount_pkr?: number | null;
      extracted_tx_ref?: string | null;
      extracted_receiver?: string | null;
      extracted_date?: string | null;
      amount_matches?: boolean;
      receiver_mismatch?: boolean;
      tamper_signals?: string[];
      short_summary?: string;
    };

    const isReceipt = Boolean(parsed.is_payment_receipt);
    const txStatus = parsed.transaction_status ?? 'unknown';
    const tampers = Array.isArray(parsed.tamper_signals) ? parsed.tamper_signals : [];

    // Hard block non-receipts / non-headshots & failed/cancelled screens immediately
    if (!isReceipt) {
      return new Response(
        JSON.stringify({
          ok: true,
          mode: 'ai_vision',
          is_payment_receipt: false,
          transaction_status: txStatus,
          trust_score: 5,
          verdict: 'blocked',
          reason_en: isVerifierPortrait
            ? 'Please upload a clear portrait headshot of your real face. QR codes, logos, documents, or non-portrait images cannot be used on Official Verifier ID Cards.'
            : isBeneficiaryInvoice
            ? 'This image does not look like a valid hospital bill, prescription, fee challan, or vendor quotation. Please upload a clear photo of the document.'
            : 'This image does not look like a valid bank, Raast, JazzCash, or EasyPaisa payment receipt. Please upload your official transfer screenshot.',
          reason_ur: isVerifierPortrait
            ? 'براہِ کرم اپنے چہرے کی واضح پورٹریٹ تصویر اپ لوڈ کریں۔ کیو آر کوڈ، لوگو یا دیگر تصاویر فیلڈ ویریفائر کارڈ کے لیے قابلِ قبول نہیں ہیں۔'
            : isBeneficiaryInvoice
            ? 'یہ تصویر اسپتال کے بل یا وینڈر کوٹیشن کی نہیں لگتی۔ براہِ کرم درست دستاویز اپ لوڈ کریں۔'
            : 'یہ تصویر کسی بینک، راست، جاز کیش یا ایزی پیسہ کی ادائیگی کی رسید نہیں لگتی۔ براہِ کرم اصل ٹرانزیکشن اسکرین شاٹ اپ لوڈ کریں۔',
          short_summary: parsed.short_summary || (isVerifierPortrait ? 'Not a human portrait headshot.' : 'Not a payment receipt.'),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (isVerifierPortrait) {
      return new Response(
        JSON.stringify({
          ok: true,
          mode: 'ai_vision',
          is_payment_receipt: true,
          transaction_status: 'successful',
          trust_score: 95,
          verdict: 'high_trust',
          short_summary: parsed.short_summary || 'Verified clear human portrait headshot.',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (txStatus === 'failed') {
      return new Response(
        JSON.stringify({
          ok: true,
          mode: 'ai_vision',
          is_payment_receipt: true,
          transaction_status: 'failed',
          trust_score: 10,
          verdict: 'blocked',
          reason_en:
            'This receipt shows a FAILED or CANCELLED transaction. Please upload a completed/successful payment receipt.',
          reason_ur:
            'یہ رسید ناکام (Failed) ٹرانزیکشن دکھا رہی ہے۔ براہِ کرم مکمل اور کامیاب ادائیگی کی رسید اپ لوڈ کریں۔',
          short_summary: parsed.short_summary || 'Failed transaction receipt.',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Hard block explicit Amount Mismatch on donor receipts (e.g. receipt shows PKR 100 but donor typed PKR 500)
    if (
      !isBeneficiaryInvoice &&
      typeof parsed.extracted_amount_pkr === 'number' &&
      parsed.extracted_amount_pkr > 0 &&
      Math.abs(parsed.extracted_amount_pkr - declaredAmount) > 1
    ) {
      const recAmt = Math.round(parsed.extracted_amount_pkr).toLocaleString('en-PK');
      const decAmt = Math.round(declaredAmount).toLocaleString('en-PK');
      return new Response(
        JSON.stringify({
          ok: true,
          mode: 'ai_vision',
          is_payment_receipt: true,
          transaction_status: txStatus,
          extracted_amount_pkr: parsed.extracted_amount_pkr,
          extracted_tx_ref: parsed.extracted_tx_ref ?? null,
          extracted_receiver: parsed.extracted_receiver ?? null,
          trust_score: 12,
          verdict: 'blocked',
          reason_en: `Amount Mismatch: Your receipt shows PKR ${recAmt}, but you entered PKR ${decAmt}. Please enter the exact amount shown on your payment receipt.`,
          reason_ur: `رقم میں فرق: آپ کی رسید پر ${recAmt} روپے درج ہیں جبکہ آپ نے ${decAmt} روپے لکھے ہیں۔ براہِ کرم رسید کے مطابق درست رقم درج کریں۔`,
          short_summary: `Blocked: Receipt shows PKR ${recAmt} vs declared PKR ${decAmt}.`,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Hard block if money was clearly transferred to an unrelated non-Amanat account
    if (!isBeneficiaryInvoice && parsed.receiver_mismatch === true && parsed.extracted_receiver) {
      return new Response(
        JSON.stringify({
          ok: true,
          mode: 'ai_vision',
          is_payment_receipt: true,
          transaction_status: txStatus,
          extracted_amount_pkr: parsed.extracted_amount_pkr ?? null,
          extracted_tx_ref: parsed.extracted_tx_ref ?? null,
          extracted_receiver: parsed.extracted_receiver,
          trust_score: 15,
          verdict: 'blocked',
          reason_en: `Receiver Mismatch: This receipt shows transfer to "${parsed.extracted_receiver}" rather than Amanat's official escrow account. Please verify the receiver account and upload the correct receipt.`,
          reason_ur: `وصول کنندہ اکاؤنٹ مختلف ہے: یہ رسید امانت کے سرکاری ایسکرو اکاؤنٹ کے بجائے "${parsed.extracted_receiver}" پر ادائیگی دکھا رہی ہے۔ براہِ کرم درست رسید اپ لوڈ کریں۔`,
          short_summary: `Blocked: Transfer receiver "${parsed.extracted_receiver}" does not match official Amanat escrow.`,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Compute 0-100 Trust Score
    let score = 55;
    if (txStatus === 'successful') score += 20;
    else if (txStatus === 'pending') score -= 15;

    if (parsed.amount_matches) score += 15;
    else if (
      typeof parsed.extracted_amount_pkr === 'number' &&
      Math.abs(parsed.extracted_amount_pkr - declaredAmount) > 1
    ) {
      score -= 25;
    }

    const normDeclared = (body.declaredTxRef || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const normExtracted = (parsed.extracted_tx_ref || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (normDeclared && normExtracted && (normExtracted.includes(normDeclared) || normDeclared.includes(normExtracted))) {
      score += 10;
    }

    if (parsed.receiver_mismatch) score -= 30;
    if (tampers.length > 0) score -= 25;

    score = Math.max(0, Math.min(100, score));
    const verdict =
      score >= 80 ? 'high_trust' : score >= 50 ? 'needs_review' : 'quarantined';

    return new Response(
      JSON.stringify({
        ok: true,
        mode: 'ai_vision',
        is_payment_receipt: true,
        transaction_status: txStatus,
        extracted_amount_pkr: parsed.extracted_amount_pkr ?? null,
        extracted_tx_ref: parsed.extracted_tx_ref ?? null,
        extracted_receiver: parsed.extracted_receiver ?? null,
        extracted_date: parsed.extracted_date ?? null,
        tamper_signals: tampers,
        trust_score: score,
        verdict,
        short_summary: parsed.short_summary || `AI Vision Score ${score}% (${verdict})`,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.warn('verify-receipt fallback:', err);
    return new Response(
      JSON.stringify({ ok: true, mode: 'heuristic_fallback' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
