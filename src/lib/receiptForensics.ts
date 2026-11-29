// Amanat Shield — Phase 1 Client-Side Receipt Forensics + Hybrid AI Vision Gate ($0/month)
// 1. Computes a 64-bit Perceptual Image Hash (dHash) via HTML5 Canvas to catch cropped / resized /
//    re-screenshotted duplicate receipts even when exact SHA-256 differs.
// 2. Validates minimum resolution & non-blank visual entropy (blocks solid colors / tiny icons).
// 3. Calls Supabase Edge Function `verify-receipt` (Gemini 2.5 Flash Vision when configured),
//    falling back gracefully to local document-structure heuristics when GEMINI_API_KEY is unset.

export type ReceiptVerdict = 'high_trust' | 'needs_review' | 'quarantined' | 'blocked';

export interface ReceiptForensicResult {
  dhash: string | null;
  trust_score: number;
  verdict: ReceiptVerdict;
  summary: string;
  blocked_reason?: string;
  mode: 'ai_vision' | 'local_forensic';
}

const SUPABASE_FUNCTIONS_BASE = 'https://lizwbjvngqdqntqhnude.supabase.co/functions/v1';

/** Compute 64-bit difference hash (dHash, 16 hex chars) + image dimensions + contrast variance */
export async function analyzeReceiptImageLocally(imageDataUrl: string): Promise<{
  dhash: string | null;
  width: number;
  height: number;
  stdDev: number;
}> {
  if (typeof window === 'undefined' || !imageDataUrl.startsWith('data:image/')) {
    return { dhash: null, width: 0, height: 0, stdDev: 0 };
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;

        // 1. 9x8 grayscale canvas for 64-bit dHash
        const canvas = document.createElement('canvas');
        canvas.width = 9;
        canvas.height = 8;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dhash: null, width, height, stdDev: 0 });
          return;
        }
        ctx.drawImage(img, 0, 0, 9, 8);
        const pixels = ctx.getImageData(0, 0, 9, 8).data;

        const grays: number[] = [];
        for (let i = 0; i < pixels.length; i += 4) {
          grays.push(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
        }

        // Standard deviation to catch completely blank/solid color fake images
        const mean = grays.reduce((a, b) => a + b, 0) / grays.length;
        const variance =
          grays.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / grays.length;
        const stdDev = Math.sqrt(variance);

        let bits = '';
        for (let row = 0; row < 8; row++) {
          for (let col = 0; col < 8; col++) {
            const left = grays[row * 9 + col];
            const right = grays[row * 9 + col + 1];
            bits += left > right ? '1' : '0';
          }
        }

        // Convert 64-bit binary string into 16-char hex string
        let hex = '';
        for (let i = 0; i < 64; i += 4) {
          hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
        }

        resolve({ dhash: hex, width, height, stdDev });
      } catch {
        resolve({ dhash: null, width: 0, height: 0, stdDev: 0 });
      }
    };
    img.onerror = () => resolve({ dhash: null, width: 0, height: 0, stdDev: 0 });
    img.src = imageDataUrl;
  });
}

/** Hamming distance between two 16-char hex dHashes (0 = identical, <= 6 = cropped/re-saved duplicate) */
export function dhashHammingDistance(a?: string | null, b?: string | null): number {
  if (!a || !b || a.length !== 16 || b.length !== 16) return 64;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/** Run full Hybrid Receipt Inspection (Local Forensics + Server Gemini Vision AI when available) */
export async function inspectPaymentReceipt(params: {
  imageDataUrl: string;
  declaredAmountPkr: number;
  declaredTxRef: string;
  expectedIban?: string;
  expectedAccountTitle?: string;
  expectedChannel?: string;
}): Promise<ReceiptForensicResult> {
  const local = await analyzeReceiptImageLocally(params.imageDataUrl);

  // Instant local hard-block for blank/solid-color or tiny icon uploads
  if (local.width > 0 && (local.width < 160 || local.height < 160)) {
    return {
      dhash: local.dhash,
      trust_score: 0,
      verdict: 'blocked',
      summary: `Image too small (${local.width}x${local.height}px) to be a legible payment receipt.`,
      blocked_reason:
        'Uploaded image is too small or low-resolution to be a readable bank/Raast receipt. Please upload a clear full screenshot. | تصویر بہت چھوٹی ہے، براہِ کرم ادائیگی کی واضح رسید اپ لوڈ کریں۔',
      mode: 'local_forensic',
    };
  }

  if (local.width > 0 && local.stdDev < 6) {
    return {
      dhash: local.dhash,
      trust_score: 0,
      verdict: 'blocked',
      summary: 'Blank or solid-color image detected.',
      blocked_reason:
        'This image appears blank or solid-colored and is not a valid payment receipt. Please upload your official transfer screenshot. | یہ خالی تصویر ہے، براہِ کرم اصل ادائیگی کی رسید اپ لوڈ کریں۔',
      mode: 'local_forensic',
    };
  }

  // Try server-side Gemini 2.5 Flash Vision Edge Function
  try {
    const res = await fetch(`${SUPABASE_FUNCTIONS_BASE}/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'ai_vision' | 'heuristic_fallback';
        trust_score?: number;
        verdict?: ReceiptVerdict;
        reason_en?: string;
        reason_ur?: string;
        short_summary?: string;
      };
      if (data.ok && data.mode === 'ai_vision' && data.verdict) {
        return {
          dhash: local.dhash,
          trust_score: data.trust_score ?? 50,
          verdict: data.verdict,
          summary: data.short_summary || `AI Vision: ${data.verdict}`,
          blocked_reason:
            data.verdict === 'blocked'
              ? `${data.reason_en || 'Attachment does not appear to be a valid payment receipt.'}${data.reason_ur ? ` | ${data.reason_ur}` : ''}`
              : undefined,
          mode: 'ai_vision',
        };
      }
    }
  } catch {
    // Gracefully fall back to local forensics
  }

  // Local Forensic Fallback Scoring (when GEMINI_API_KEY is not configured yet)
  let score = 68;
  const notes: string[] = [];
  const normRef = params.declaredTxRef.replace(/[^a-z0-9]/gi, '');
  if (normRef.length >= 8) {
    score += 12;
    notes.push('Valid Tx Ref structure');
  } else if (normRef.length < 5) {
    score -= 22;
    notes.push('Unusually short Tx Ref');
  }

  if (local.height >= local.width) {
    score += 8;
    notes.push('Mobile receipt aspect ratio');
  }

  if (local.stdDev >= 18) {
    score += 4;
    notes.push('Clear document contrast');
  }

  score = Math.max(0, Math.min(100, score));
  const verdict: ReceiptVerdict =
    score >= 80 ? 'high_trust' : score >= 50 ? 'needs_review' : 'quarantined';

  return {
    dhash: local.dhash,
    trust_score: score,
    verdict,
    summary: `Forensic Check (${score}%): ${notes.join(' · ') || 'Awaiting Admin bank verification'}`,
    mode: 'local_forensic',
  };
}

/** Inspect Beneficiary Hospital Quotation / Medical Prescription / Vendor Invoice */
export async function inspectBeneficiaryInvoice(params: {
  imageDataUrl: string;
  declaredAmountPkr: number;
  vendorName: string;
  caseCategory: string;
}): Promise<{
  trust_score: number;
  verdict: ReceiptVerdict;
  summary: string;
  blocked_reason?: string;
}> {
  if (!params.imageDataUrl.startsWith('data:image/')) {
    return { trust_score: 70, verdict: 'needs_review', summary: 'External document link attached' };
  }
  const local = await analyzeReceiptImageLocally(params.imageDataUrl);
  if (local.width > 0 && (local.width < 160 || local.height < 160)) {
    return {
      trust_score: 0,
      verdict: 'blocked',
      summary: 'Invoice image too small.',
      blocked_reason:
        'Uploaded invoice/prescription image is too small to read. Please upload a clear photo of the official bill. | بل یا نسخے کی واضح تصویر اپ لوڈ کریں۔',
    };
  }
  if (local.width > 0 && local.stdDev < 6) {
    return {
      trust_score: 0,
      verdict: 'blocked',
      summary: 'Blank invoice image detected.',
      blocked_reason:
        'This image appears blank. Please upload a clear photo of your hospital quotation, prescription, or vendor bill. | یہ خالی تصویر ہے، براہِ کرم اصل بل کی تصویر اپ لوڈ کریں۔',
    };
  }

  try {
    const res = await fetch(`${SUPABASE_FUNCTIONS_BASE}/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentType: 'beneficiary_invoice',
        imageDataUrl: params.imageDataUrl,
        declaredAmountPkr: params.declaredAmountPkr,
        declaredTxRef: '',
        vendorName: params.vendorName,
        caseCategory: params.caseCategory,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'ai_vision' | 'heuristic_fallback';
        trust_score?: number;
        verdict?: ReceiptVerdict;
        reason_en?: string;
        reason_ur?: string;
        short_summary?: string;
      };
      if (data.ok && data.mode === 'ai_vision' && data.verdict) {
        return {
          trust_score: data.trust_score ?? 65,
          verdict: data.verdict,
          summary: data.short_summary || `Invoice AI Check: ${data.verdict}`,
          blocked_reason:
            data.verdict === 'blocked'
              ? `${data.reason_en || 'Uploaded image does not appear to be a valid bill or prescription.'}${data.reason_ur ? ` | ${data.reason_ur}` : ''}`
              : undefined,
        };
      }
    }
  } catch {
    // Graceful local fallback
  }

  return {
    trust_score: 76,
    verdict: 'needs_review',
    summary: 'Document contrast & dimensions verified locally (awaiting Field Verifier inspection)',
  };
}

/** Verify Cloudflare Turnstile token server-side (graceful no-op when siteKey is not configured) */
export async function verifyTurnstileToken(
  token: string | null,
  siteKey?: string | null
): Promise<void> {
  if (!siteKey?.trim()) return;
  if (!token?.trim()) {
    throw new Error(
      'Please complete the human verification check (Cloudflare Turnstile) before submitting.'
    );
  }
  const res = await fetch(`${SUPABASE_FUNCTIONS_BASE}/verify-turnstile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: token.trim() }),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Bot verification failed. Please retry the check.');
  }
}
