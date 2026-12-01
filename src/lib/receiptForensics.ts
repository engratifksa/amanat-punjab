// Amanat Shield — Hybrid Receipt & Invoice Forensics Engine ($0/month)
// 1. 64-bit Perceptual Image Hash (dHash) via Canvas catches cropped/resized/re-screenshotted duplicates.
// 2. Server-side Gemini Vision AI (`verify-receipt` Edge Function) inspects Pakistani transfer slips.
// 3. Real In-Browser OCR Fallback (lazy-loaded `tesseract.js`) reads actual screenshot text whenever
//    Gemini Vision is momentarily busy — strictly blocking non-receipt bank screens ("Account Selection",
//    "Add New Account", "Borrow Money", "Available Balance") and cross-checking declared PKR & Tx Ref!
// 4. NEVER fakes "High Trust" if neither Vision AI nor OCR verified real transaction details.

export type ReceiptVerdict = 'high_trust' | 'needs_review' | 'quarantined' | 'blocked';

export interface ReceiptForensicResult {
  dhash: string | null;
  trust_score: number;
  verdict: ReceiptVerdict;
  summary: string;
  blocked_reason?: string;
  extracted_tx_ref?: string | null;
  tx_ref_verified_on_image?: boolean;
  mode: 'ai_vision' | 'local_ocr' | 'local_forensic';
}

const SUPABASE_FUNCTIONS_BASE = 'https://lizwbjvngqdqntqhnude.supabase.co/functions/v1';

const NON_RECEIPT_BANK_SCREEN_PHRASES = [
  'account selection',
  'add new account',
  'borrow money',
  'search or ask',
  'digital account number',
  'upgrade your account',
  'my account',
  'available balance',
  'mini statement',
  'home screen',
];

const COMPLETED_TRANSFER_KEYWORDS = [
  'successful',
  'successfully',
  'money sent',
  'amount sent',
  'transferred',
  'transfer receipt',
  'transaction receipt',
  'payment successful',
  'fund transfer',
  'transaction id',
  'trx id',
  'tid',
  'rrn',
  'stan',
  'raast',
  'ibft',
  'paid to',
  'sent to',
  'beneficiary',
  'receiver',
  'credited',
];

const FAILED_TRANSFER_KEYWORDS = [
  'transaction failed',
  'payment failed',
  'transfer failed',
  'declined',
  'unsuccessful',
  'cancelled',
  'canceled',
  'insufficient balance',
];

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

/** Lazy-loaded in-browser Tesseract.js OCR with strict 14s timeout */
async function extractTextViaLocalOcr(imageDataUrl: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const Tesseract = await import('tesseract.js');
    const ocrPromise = Tesseract.recognize(imageDataUrl, 'eng').then((r) => r?.data?.text ?? '');
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 14000));
    const text = await Promise.race([ocrPromise, timeoutPromise]);
    return typeof text === 'string' && text.trim().length > 0 ? text : null;
  } catch {
    return null;
  }
}

/** Run full Hybrid Receipt Inspection (Local Pre-Checks -> Gemini Vision AI -> Real Local OCR) */
export async function inspectPaymentReceipt(params: {
  imageDataUrl: string;
  declaredAmountPkr: number;
  declaredTxRef: string;
  expectedIban?: string;
  expectedAccountTitle?: string;
  expectedChannel?: string;
  allExpectedAccounts?: Array<{ value: string; accountTitle: string }>;
}): Promise<ReceiptForensicResult> {
  const local = await analyzeReceiptImageLocally(params.imageDataUrl);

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

  // 1. Try server-side Gemini Vision AI Edge Function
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
        extracted_tx_ref?: string | null;
        reason_en?: string;
        reason_ur?: string;
        short_summary?: string;
      };
      if (data.ok && data.mode === 'ai_vision' && data.verdict) {
        const normDecl = (params.declaredTxRef || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
        const normDeclDigits = (params.declaredTxRef || '').replace(/\D/g, '');
        const normExt = (data.extracted_tx_ref || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
        const normExtDigits = (data.extracted_tx_ref || '').replace(/\D/g, '');
        const refVerifiedOnImage = Boolean(
          (normDecl.length >= 5 && normExt.length >= 5 && (normExt.includes(normDecl) || normDecl.includes(normExt))) ||
          (normDeclDigits.length >= 5 && normExtDigits.length >= 5 && (normExtDigits.includes(normDeclDigits) || normDeclDigits.includes(normExtDigits)))
        );
        return {
          dhash: local.dhash,
          trust_score: data.trust_score ?? 50,
          verdict: data.verdict,
          summary: data.short_summary || `AI Vision: ${data.verdict}`,
          blocked_reason:
            data.verdict === 'blocked'
              ? `${data.reason_en || 'Attachment does not appear to be a valid payment receipt.'}${data.reason_ur ? ` | ${data.reason_ur}` : ''}`
              : undefined,
          extracted_tx_ref: data.extracted_tx_ref ?? null,
          tx_ref_verified_on_image: refVerifiedOnImage,
          mode: 'ai_vision',
        };
      }
    }
  } catch {
    // Proceed to real local OCR fallback
  }

  // 2. Real In-Browser OCR Fallback (reads actual text on the screenshot at $0!)
  const ocrText = await extractTextViaLocalOcr(params.imageDataUrl);
  if (ocrText) {
    const lower = ocrText.toLowerCase();
    const compact = lower.replace(/[^a-z0-9]/g, '');

    const hitNonReceiptScreen = NON_RECEIPT_BANK_SCREEN_PHRASES.filter((p) => lower.includes(p));
    const hitTransferWords = COMPLETED_TRANSFER_KEYWORDS.filter((k) => lower.includes(k));
    const hitFailedWords = FAILED_TRANSFER_KEYWORDS.filter((k) => lower.includes(k));

    // Hard block failed/declined slips
    if (hitFailedWords.length > 0) {
      return {
        dhash: local.dhash,
        trust_score: 5,
        verdict: 'blocked',
        summary: `OCR detected failed/declined transaction (${hitFailedWords[0]}).`,
        blocked_reason:
          'This screenshot shows a FAILED or DECLINED transaction. Please upload a completed/successful payment receipt. | یہ رسید ناکام ٹرانزیکشن دکھا رہی ہے، براہِ کرم کامیاب ادائیگی کی رسید اپ لوڈ کریں۔',
        mode: 'local_ocr',
      };
    }

    // Hard block bank home screens / Account Selection / IBAN info pages / Balance screens!
    if (hitNonReceiptScreen.length > 0 && hitTransferWords.length === 0) {
      return {
        dhash: local.dhash,
        trust_score: 8,
        verdict: 'blocked',
        summary: `OCR detected non-receipt bank screen (${hitNonReceiptScreen.join(', ')}).`,
        blocked_reason:
          'This looks like a bank app home, balance, or Account/IBAN info screen — NOT a completed transfer receipt. Please upload your official payment confirmation receipt showing Transaction ID and Amount Paid. | یہ اکاؤنٹ یا بیلنس اسکرین ہے، مکمل ادائیگی کی رسید نہیں۔ براہِ کرم کامیاب ٹرانزیکشن کی رسید اپ لوڈ کریں۔',
        mode: 'local_ocr',
      };
    }

    // Hard block random non-receipt images (selfies, memes, unrelated docs with 0 transfer signals)
    if (hitTransferWords.length === 0) {
      return {
        dhash: local.dhash,
        trust_score: 12,
        verdict: 'blocked',
        summary: 'OCR found no completed bank/Raast/wallet transfer confirmation text.',
        blocked_reason:
          'Amanat Shield could not detect a completed bank, Raast, JazzCash, or EasyPaisa payment receipt in this image. Please upload a clear screenshot of your transfer confirmation receipt. | اس تصویر میں ادائیگی کی تصدیقی رسید کا کوئی ثبوت نہیں ملا۔ براہِ کرم اصل ٹرانزیکشن رسید اپ لوڈ کریں۔',
        mode: 'local_ocr',
      };
    }

    // Genuine transfer keywords found — now cross-check Amount & Transaction Ref!
    const amtStr = String(Math.round(params.declaredAmountPkr));
    const amtComma = Math.round(params.declaredAmountPkr).toLocaleString('en-US');
    const amountFound =
      lower.includes(amtStr) ||
      lower.includes(amtComma) ||
      compact.includes(amtStr);

    // Strict Amount Mismatch Hard Block in Local OCR:
    // If receipt explicitly prints a PKR/Rs. amount (e.g. "PKR 100" / "Rs. 100.00") that does NOT match declared amount!
    if (!amountFound) {
      const currencyMatches = Array.from(
        ocrText.matchAll(/(?:pkr|rs\.?|rupees?)\s*[:.]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi)
      );
      const parsedAmounts = currencyMatches
        .map((m) => Number((m[1] || '').replace(/,/g, '')))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (
        parsedAmounts.length > 0 &&
        !parsedAmounts.some((n) => Math.abs(n - params.declaredAmountPkr) <= 1)
      ) {
        const recAmt = Math.round(parsedAmounts[0]).toLocaleString('en-PK');
        const decAmt = Math.round(params.declaredAmountPkr).toLocaleString('en-PK');
        return {
          dhash: local.dhash,
          trust_score: 12,
          verdict: 'blocked',
          summary: `OCR Blocked: Receipt shows PKR ${recAmt} vs declared PKR ${decAmt}.`,
          blocked_reason: `Amount Mismatch: Your receipt shows PKR ${recAmt}, but you entered PKR ${decAmt}. Please enter the exact amount shown on your payment receipt. | رقم میں فرق: آپ کی رسید پر ${recAmt} روپے درج ہیں جبکہ آپ نے ${decAmt} روپے لکھے ہیں۔ براہِ کرم رسید کے مطابق درست رقم درج کریں۔`,
          mode: 'local_ocr',
        };
      }
    }

    const refDigits = params.declaredTxRef.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const refDigitsOnly = params.declaredTxRef.replace(/\D/g, '');
    const refFound =
      (refDigits.length >= 5 && compact.includes(refDigits)) ||
      (refDigitsOnly.length >= 5 && compact.includes(refDigitsOnly));

    // Dynamic Receiver Check against live app_settings.escrow_accounts (handles masked IBANs/numbers)
    const candidateAccounts = [
      ...(params.allExpectedAccounts ?? []),
      ...(params.expectedIban || params.expectedAccountTitle
        ? [{ value: params.expectedIban ?? '', accountTitle: params.expectedAccountTitle ?? '' }]
        : []),
    ];
    let receiverMatched = false;
    for (const acc of candidateAccounts) {
      const accCompact = (acc.value || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const accDigits = (acc.value || '').replace(/\D/g, '');
      const last4 = accDigits.length >= 4 ? accDigits.slice(-4) : '';
      const last7 = accDigits.length >= 7 ? accDigits.slice(-7) : '';
      const titleWords = (acc.accountTitle || '')
        .toLowerCase()
        .split(/\s+/)
        .map((w) => w.replace(/[^a-z]/g, ''))
        .filter((w) => w.length >= 4 && !['amanat', 'direct', 'welfare', 'escrow', 'bank', 'account'].includes(w));

      if (
        (accCompact.length >= 8 && compact.includes(accCompact)) ||
        (last7 && compact.includes(last7)) ||
        (last4 && (compact.includes(last4) || lower.includes(last4))) ||
        (titleWords.length > 0 && titleWords.some((w) => lower.includes(w)))
      ) {
        receiverMatched = true;
        break;
      }
    }

    let score = 40;
    const notes: string[] = [`OCR matched ${hitTransferWords.slice(0, 2).join(', ')}`];
    if (receiverMatched) {
      score += 20;
      notes.push('Receiver Verified (Official Escrow)');
    } else if (candidateAccounts.length > 0) {
      notes.push('Official Escrow Receiver NOT detected');
    }
    if (amountFound) {
      score += 20;
      notes.push(`PKR ${amtComma} verified`);
    } else {
      notes.push(`PKR ${amtComma} not detected`);
    }
    if (refFound) {
      score += 15;
      notes.push('Tx Ref matched');
    } else {
      notes.push('Tx Ref not detected');
    }
    if (hitTransferWords.length >= 3) score += 5;

    // Never allow High Trust or Review-75% if official receiver OR declared PKR amount is NOT detected on the slip
    if (!receiverMatched && candidateAccounts.length > 0) {
      score = Math.min(score, 45);
    }
    if (!amountFound) {
      score = Math.min(score, 45);
    }

    score = Math.max(0, Math.min(95, score));
    const verdict: ReceiptVerdict =
      score >= 80 ? 'high_trust' : score >= 55 ? 'needs_review' : 'quarantined';

    const ocrRefMatch = ocrText.match(
      /(?:ref\s*#?|tid|trx\s*id|transaction\s*id|rrn|stan)\s*[:#-]?\s*([a-z0-9-]{5,24})/i
    );
    const ocrExtractedRef = ocrRefMatch?.[1]?.trim() || (refFound ? params.declaredTxRef.trim() : null);

    return {
      dhash: local.dhash,
      trust_score: score,
      verdict,
      summary: `OCR Shield (${score}%): ${notes.join(' · ')}`,
      extracted_tx_ref: ocrExtractedRef,
      tx_ref_verified_on_image: refFound,
      mode: 'local_ocr',
    };
  }

  // 3. Conservative Fallback: NEVER fake High Trust if neither AI Vision nor OCR read the receipt!
  return {
    dhash: local.dhash,
    trust_score: 45,
    verdict: 'quarantined',
    summary: 'Manual Check Required (45%): AI/OCR could not read image text — verify on bank statement',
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
    trust_score: 60,
    verdict: 'needs_review',
    summary: 'Document dimensions verified locally (awaiting Field Verifier inspection)',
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

/**
 * Validate Field Verifier Official Portrait Photo (blocks QR codes, logos, documents, non-face images).
 * Layer 1: Gemini Vision AI (`documentType: 'verifier_portrait'`).
 * Layer 2: Local browser FaceDetector API + Canvas monochrome/QR/skin-tone heuristic fallback.
 */
export async function inspectVerifierPortrait(imageDataUrl: string): Promise<{
  ok: boolean;
  reason?: string;
}> {
  if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
    return {
      ok: false,
      reason: 'Please upload a valid portrait photograph of your face.',
    };
  }

  const local = await analyzeReceiptImageLocally(imageDataUrl);
  if (local.width > 0 && (local.width < 120 || local.height < 120)) {
    return {
      ok: false,
      reason:
        'Portrait photo is too small or low-resolution. Please upload a clear headshot of your face.',
    };
  }
  if (local.width > 0 && local.stdDev < 8) {
    return {
      ok: false,
      reason: 'Blank or solid-color image detected. Please upload a clear portrait of your face.',
    };
  }

  // 1. Server-side Gemini Vision AI Portrait Check
  try {
    const res = await fetch(`${SUPABASE_FUNCTIONS_BASE}/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentType: 'verifier_portrait',
        imageDataUrl,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'ai_vision' | 'heuristic_fallback';
        verdict?: ReceiptVerdict;
        reason_en?: string;
        reason_ur?: string;
      };
      if (data.ok && data.mode === 'ai_vision') {
        if (data.verdict === 'blocked') {
          return {
            ok: false,
            reason: `${data.reason_en || 'Please upload a clear human headshot portrait (no QR codes, logos, or documents).'}${data.reason_ur ? ` | ${data.reason_ur}` : ''}`,
          };
        }
        return { ok: true };
      }
    }
  } catch {
    // Fall through to local face / QR heuristic
  }

  // 2. Local Fallback: Browser FaceDetector API + Canvas QR/Monochrome/Skin-Tone Check
  if (typeof window !== 'undefined') {
    const checkResult = await new Promise<{ ok: boolean; reason?: string }>((resolve) => {
      const img = new Image();
      img.onload = async () => {
        try {
          const WinFaceDetector = (
            window as unknown as {
              FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
                detect: (src: HTMLImageElement) => Promise<unknown[]>;
              };
            }
          ).FaceDetector;
          if (WinFaceDetector) {
            try {
              const detector = new WinFaceDetector({ fastMode: true, maxDetectedFaces: 3 });
              const faces = await detector.detect(img);
              if (Array.isArray(faces) && faces.length === 0) {
                resolve({
                  ok: false,
                  reason:
                    'No human face detected in this image. Please upload a clear front-facing headshot of yourself (QR codes, logos, and documents are not allowed). | اس تصویر میں انسانی چہرہ واضح نہیں ہے۔ براہِ کرم اپنی واضح پورٹریٹ تصویر اپ لوڈ کریں۔',
                });
                return;
              }
            } catch {
              // Continue to canvas pixel check
            }
          }

          const cw = 96;
          const ch = 96;
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ ok: true });
            return;
          }
          ctx.drawImage(img, 0, 0, cw, ch);
          const data = ctx.getImageData(0, 0, cw, ch).data;
          let total = 0;
          let bwExtreme = 0;
          let skinPixels = 0;

          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            total += 1;
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
            if (sat < 0.08 && (maxC > 225 || maxC < 45)) {
              bwExtreme += 1;
            }
            const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
            const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
            if (
              r > 65 &&
              g > 40 &&
              b > 20 &&
              r > g &&
              r > b &&
              cb >= 75 &&
              cb <= 130 &&
              cr >= 130 &&
              cr <= 178
            ) {
              skinPixels += 1;
            }
          }

          const bwRatio = bwExtreme / Math.max(1, total);
          const skinRatio = skinPixels / Math.max(1, total);

          if (bwRatio > 0.62 || skinRatio < 0.03) {
            resolve({
              ok: false,
              reason:
                'This image does not appear to be a real human portrait photo (QR codes, logos, and black-and-white documents are blocked). Please upload a clear headshot of your face. | یہ تصویر حقیقی پورٹریٹ نہیں لگتی۔ براہِ کرم اپنے چہرے کی واضح تصویر اپ لوڈ کریں۔',
            });
            return;
          }
          resolve({ ok: true });
        } catch {
          resolve({ ok: true });
        }
      };
      img.onerror = () => resolve({ ok: false, reason: 'Could not read image file.' });
      img.src = imageDataUrl;
    });
    return checkResult;
  }

  return { ok: true };
}
