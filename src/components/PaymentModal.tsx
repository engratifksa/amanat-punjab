import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import confetti from 'canvas-confetti';
import { QRCodeCanvas } from 'qrcode.react';
import {
  X,
  Copy,
  Check,
  FileText,
  Download,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building2,
  Share2,
  Sparkles,
  Loader2,
  Pencil,
  Lock,
} from 'lucide-react';
import type {
  Donation,
  DonationTarget,
  EscrowAccounts,
  PaymentChannel,
  WhatsAppGatewayConfig,
} from '@/types/amanat';
import { ESCROW_PAYMENT_CHANNELS, makeInvoiceDataUrl } from '@/lib/seedData';
import { formatPKR, getPublicAppUrl, cn } from '@/lib/utils';
import { downloadAmanatCertificatePDF } from '@/lib/pdfReceipt';
import { Badge, Button, Input } from './ui/primitives';
import { SmartImageCapture } from './SmartImageCapture';
import { TelegramGuideModal } from './TelegramGuideModal';
import { TurnstileWidget } from './TurnstileWidget';
import { SmartWhatsAppPhoneField } from './SmartWhatsAppPhoneField';
import { verifyTurnstileToken } from '@/lib/receiptForensics';

interface PaymentModalProps {
  target: DonationTarget | null;
  language: 'en' | 'ur';
  escrowAccounts?: EscrowAccounts;
  defaultDonorEmail?: string;
  defaultDonorTelegramId?: string;
  defaultDonorWhatsApp?: string;
  whatsappGateway?: WhatsAppGatewayConfig;
  turnstileSiteKey?: string;
  onClose: () => void;
  onShareTarget?: () => void;
  onSubmitPledge: (payload: {
    case_id: string | null;
    campaign_id: string | null;
    target_code: string;
    amount_pkr: number;
    payment_channel: PaymentChannel;
    transaction_ref: string;
    payment_proof_url: string | null;
    donor_email?: string;
    donor_telegram_id?: string;
    donor_whatsapp_phone?: string;
  }) => Promise<Donation>;
  existingDonation?: Donation | null;
}

const CHANNELS: PaymentChannel[] = [
  'raast',
  'jazzcash',
  'easypaisa',
  'bank_transfer',
  'international_wire',
];

export function PaymentModal({
  target,
  language,
  escrowAccounts,
  defaultDonorEmail = '',
  defaultDonorTelegramId = '',
  defaultDonorWhatsApp = '',
  whatsappGateway,
  turnstileSiteKey = '',
  onClose,
  onShareTarget,
  onSubmitPledge,
  existingDonation = null,
}: PaymentModalProps) {
  const activeAccounts = escrowAccounts ?? ESCROW_PAYMENT_CHANNELS;
  const { t } = useTranslation();
  const [channel, setChannel] = useState<PaymentChannel>('raast');
  const [amount, setAmount] = useState<string>('25000');
  const [txRef, setTxRef] = useState<string>('');
  const [donorEmail, setDonorEmail] = useState<string>(defaultDonorEmail);
  const [donorTelegramId, setDonorTelegramId] = useState<string>(defaultDonorTelegramId);
  const [donorWhatsApp, setDonorWhatsApp] = useState<string>(defaultDonorWhatsApp);
  const [donorPhoneRaw, setDonorPhoneRaw] = useState<string>(defaultDonorWhatsApp);
  const [editingWhatsApp, setEditingWhatsApp] = useState<boolean>(!defaultDonorWhatsApp);
  const [editingTelegram, setEditingTelegram] = useState<boolean>(!defaultDonorTelegramId);
  const [showTelegramGuide, setShowTelegramGuide] = useState(false);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitStepIdx, setSubmitStepIdx] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const openedAtRef = useRef<number>(Date.now());
  const [completedDonation, setCompletedDonation] = useState<Donation | null>(
    existingDonation
  );
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (target) openedAtRef.current = Date.now();
  }, [target]);

  useEffect(() => {
    if (defaultDonorEmail) setDonorEmail(defaultDonorEmail);
  }, [defaultDonorEmail]);

  useEffect(() => {
    if (defaultDonorWhatsApp) {
      setDonorWhatsApp(defaultDonorWhatsApp);
      setDonorPhoneRaw(defaultDonorWhatsApp);
      setEditingWhatsApp(false);
    } else {
      setEditingWhatsApp(true);
    }
  }, [defaultDonorWhatsApp]);

  useEffect(() => {
    if (defaultDonorTelegramId) {
      setDonorTelegramId(defaultDonorTelegramId);
      setEditingTelegram(false);
    } else {
      setEditingTelegram(true);
    }
  }, [defaultDonorTelegramId]);

  useEffect(() => {
    if (!submitting) {
      setSubmitStepIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setSubmitStepIdx((prev) => (prev < 3 ? prev + 1 : 3));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [submitting]);

  if (!target) return null;

  const activeDonation = completedDonation;
  const remaining = Math.max(
    1000,
    target.target_amount_pkr - target.collected_amount_pkr
  );

  const handleCopy = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Anti-Bot Honeypot & Human Speed Trap
    if (honeypot.trim().length > 0) return;
    if (Date.now() - openedAtRef.current < 2500) {
      setSubmitError('Please take a moment to review your transfer details before submitting.');
      return;
    }
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0 || !txRef.trim()) return;
    if (!proofUrl) {
      setSubmitError(
        'Payment Receipt Attachment Is Mandatory: Please upload a clear screenshot or photo of your transfer receipt so Amanat Shield can verify it. | ادائیگی کی رسید اپ لوڈ کرنا لازمی ہے۔'
      );
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await verifyTurnstileToken(turnstileToken, turnstileSiteKey);
      const created = await onSubmitPledge({
        case_id: target.type === 'case' ? target.id : null,
        campaign_id: target.type === 'campaign' ? target.id : null,
        target_code: target.code,
        amount_pkr: numericAmount,
        payment_channel: channel,
        transaction_ref: txRef.trim(),
        payment_proof_url: proofUrl,
        donor_email: donorEmail.trim() || undefined,
        donor_telegram_id: donorTelegramId.trim() || undefined,
        donor_whatsapp_phone: donorWhatsApp.trim() || undefined,
      });
      setCompletedDonation(created);
      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#064E3B', '#10B981', '#F59E0B', '#FDE68A'],
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not record contribution. Please check your transaction reference and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!activeDonation) return;
    const canvas = qrWrapperRef.current?.querySelector('canvas') ?? null;
    downloadAmanatCertificatePDF(activeDonation, target, canvas);
  };

  const stageIndex = !activeDonation
    ? 2
    : activeDonation.status === 'paid_to_vendor'
    ? 5
    : activeDonation.status === 'confirmed'
    ? 4
    : 3;

  const trackerStages = [
    'Field Verified',
    'Board Audited',
    'Donor Pledge Logged',
    'Escrow Confirmed',
    'Paid to Vendor',
  ];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-emerald-950/60 p-3 sm:p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative my-auto w-full max-w-2xl rounded-2xl sm:rounded-3xl bg-white shadow-glass-lg border border-emerald-900/15 overflow-hidden">
        {/* Executive Fintech Amanat Shield Verification Overlay */}
        {submitting && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-emerald-950/85 backdrop-blur-md p-5 sm:p-8">
            <div className="w-full max-w-md rounded-3xl border border-emerald-400/25 bg-gradient-to-b from-emerald-900/95 via-emerald-950/98 to-slate-950/98 p-6 sm:p-7 text-white shadow-2xl space-y-5">
              {/* Top Live Laser Scanner Preview */}
              <div className="flex flex-col items-center text-center">
                <div className="relative h-28 w-24 rounded-2xl border border-emerald-400/40 bg-slate-900/80 p-1.5 shadow-lg overflow-hidden">
                  {proofUrl ? (
                    <img
                      src={proofUrl}
                      alt="Scanning receipt"
                      className="h-full w-full rounded-xl object-cover opacity-80"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-xl bg-emerald-900/50">
                      <FileText className="h-9 w-9 text-emerald-300/80" />
                    </div>
                  )}
                  {/* Corner Scanner Brackets */}
                  <span className="pointer-events-none absolute left-1.5 top-1.5 h-3 w-3 rounded-tl border-l-2 border-t-2 border-gold-400" />
                  <span className="pointer-events-none absolute right-1.5 top-1.5 h-3 w-3 rounded-tr border-r-2 border-t-2 border-gold-400" />
                  <span className="pointer-events-none absolute left-1.5 bottom-1.5 h-3 w-3 rounded-bl border-l-2 border-b-2 border-gold-400" />
                  <span className="pointer-events-none absolute right-1.5 bottom-1.5 h-3 w-3 rounded-br border-r-2 border-b-2 border-gold-400" />
                  {/* Glowing Animated Laser Scan Beam */}
                  <div className="animate-amanat-scan pointer-events-none absolute left-1 right-1 h-0.5 rounded-full bg-gradient-to-r from-transparent via-gold-300 to-transparent shadow-[0_0_12px_3px_rgba(251,191,36,0.85)]" />
                </div>

                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-gold-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-gold-300" />
                  <span>Amanat Shield AI Verification</span>
                </div>

                <h4 className="mt-2.5 text-base font-extrabold tracking-tight text-white">
                  Verifying Your Escrow Receipt
                </h4>
                <p dir="rtl" className="mt-1 text-xs text-emerald-200/90">
                  امانت شیلڈ آپ کی ادائیگی کی رسید اور رقم کی تصدیق کر رہا ہے — براہِ کرم انتظار کریں
                </p>
              </div>

              {/* Smooth Shimmer Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200/80">
                  <span>Security Inspection Progress</span>
                  <span className="font-mono text-gold-300">
                    {[24, 52, 78, 95][Math.min(submitStepIdx, 3)]}%
                  </span>
                </div>
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="relative h-full rounded-full bg-gradient-to-r from-emerald-400 via-gold-400 to-emerald-300 transition-all duration-700 ease-out overflow-hidden"
                    style={{ width: `${[24, 52, 78, 95][Math.min(submitStepIdx, 3)]}%` }}
                  >
                    <div className="animate-amanat-shimmer absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent" />
                  </div>
                </div>
              </div>

              {/* Clean 4-Step Fintech Verification Stepper */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-2.5">
                {[
                  'Checking duplicate fingerprint & bot shield',
                  'Cross-checking PKR amount, TID & official escrow account',
                  'Sealing escrow pledge & generating QR certificate',
                  'Sending Primary Inbox email & Telegram alert',
                ].map((label, idx) => {
                  const isDone = idx < submitStepIdx;
                  const isCurrent = idx === submitStepIdx;
                  return (
                    <div
                      key={label}
                      className={cn(
                        'flex items-center gap-2.5 text-xs transition-all duration-300',
                        isDone
                          ? 'text-emerald-300 font-semibold'
                          : isCurrent
                          ? 'text-white font-bold'
                          : 'text-emerald-100/35'
                      )}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="h-4 w-4 animate-spin text-gold-300 shrink-0" />
                      ) : (
                        <span className="h-4 w-4 flex items-center justify-center shrink-0">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-100/30" />
                        </span>
                      )}
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>

              <p className="text-center text-[10px] font-medium text-emerald-200/60">
                Please do not refresh or close this window until your QR certificate appears.
              </p>
            </div>
          </div>
        )}

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 bg-emerald-950 px-6 py-5 text-white">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-gold-300 bg-white/10 px-2 py-0.5 rounded">
                {target.code}
              </span>
              <Badge variant="gold" className="bg-gold-500/20 text-gold-200 border-gold-400/30">
                {t(`funding.${target.funding_type}`)}
              </Badge>
            </div>
            <h3 className="mt-2 text-lg font-extrabold">
              {language === 'ur' ? target.title_ur : target.title_en}
            </h3>
            <p className="text-xs text-emerald-100/80 flex items-center gap-1.5 mt-1">
              <Building2 className="h-3.5 w-3.5 text-gold-300" />
              {target.vendor_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[78vh] overflow-y-auto p-6 space-y-6">
          {!activeDonation ? (
            <>
              {/* Verified Vendor Pro-Forma Invoice Preview */}
              <div className="rounded-2xl border border-emerald-900/10 bg-emerald-50/40 p-4">
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-emerald-900">
                  <span className="flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-emerald-700" />
                    {t('payment.proForma')}
                  </span>
                  <span className="text-slate-600">
                    Remaining: {formatPKR(remaining)}
                  </span>
                </div>
                <img
                  src={
                    target.vendor_invoice_url && target.vendor_invoice_url.trim().length > 0
                      ? target.vendor_invoice_url
                      : makeInvoiceDataUrl(
                          target.title_en,
                          target.vendor_name,
                          target.target_amount_pkr,
                          `INV-${target.code}`
                        )
                  }
                  alt={`Pro-forma invoice for ${target.vendor_name}`}
                  className="w-full max-h-44 object-contain rounded-xl border border-slate-200 bg-white"
                />
              </div>

              {/* 1-Tap Copy Payment Channels */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {t('payment.channelLabel')}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CHANNELS.map((ch) => {
                    const info = activeAccounts[ch];
                    const selected = channel === ch;
                    return (
                      <div
                        key={ch}
                        onClick={() => setChannel(ch)}
                        className={cn(
                          'cursor-pointer rounded-xl border p-3 transition-all',
                          selected
                            ? 'border-emerald-700 bg-emerald-50/80 ring-2 ring-emerald-600/20'
                            : 'border-slate-200 bg-white hover:border-emerald-300'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-emerald-950">
                            {info.label}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(ch, info.value);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-900/10 px-2 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-900/20"
                          >
                            {copiedKey === ch ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-700" />
                                {t('payment.copied')}
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                {t('payment.copy')}
                              </>
                            )}
                          </button>
                        </div>
                        <p className="mt-0.5 text-[11px] font-semibold text-emerald-800">
                          {info.accountTitle}
                        </p>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-slate-700 break-all">
                          {info.value}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pledge Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700">
                      {t('payment.amountLabel')}
                    </label>
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="e.g. 500"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[500, 1000, 5000, 25000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmount(String(preset))}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-emerald-100 hover:text-emerald-900"
                        >
                          {preset.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700">
                      {t('payment.refLabel')}
                    </label>
                    <Input
                      type="text"
                      required
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="e.g. RAAST-9920418"
                    />
                  </div>
                </div>

                {/* Optional 3-Channel Milestone Notification Opt-In */}
                <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-extrabold text-emerald-950">
                      Receive 25% / 50% / 75% / 100% Milestone &amp; Paid Vendor Receipt Updates (Optional)
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowTelegramGuide(true)}
                      className="text-[11px] font-extrabold text-sky-700 hover:text-sky-900 underline"
                    >
                      How to get Telegram ID?
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Input
                      type="email"
                      value={donorEmail}
                      onChange={(e) => setDonorEmail(e.target.value)}
                      placeholder="Your Email (sent from notifications@amanatpunjab.org)"
                    />
                    {!editingWhatsApp && Boolean(defaultDonorWhatsApp) ? (
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <Input
                            type="tel"
                            value={donorWhatsApp}
                            disabled
                            className="font-mono bg-slate-100 text-slate-600 cursor-not-allowed pr-20"
                          />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                            <Lock className="h-2.5 w-2.5" />
                            WhatsApp
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingWhatsApp(true)}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-900/20 bg-white px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-50 shrink-0"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    ) : (
                      <div className="sm:col-span-2">
                        <SmartWhatsAppPhoneField
                          label="WhatsApp / Mobile Number (Worldwide — Auto-Checks WhatsApp)"
                          phone={donorPhoneRaw}
                          onPhoneChange={(val) => {
                            setDonorPhoneRaw(val);
                            setDonorWhatsApp(val);
                          }}
                          whatsappPhone={donorWhatsApp}
                          onWhatsAppPhoneChange={setDonorWhatsApp}
                          gatewayConfig={whatsappGateway}
                          allowInternational
                          compact
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 sm:col-span-2">
                      <div className="relative flex-1">
                        <Input
                          type="text"
                          value={donorTelegramId}
                          disabled={!editingTelegram && Boolean(defaultDonorTelegramId)}
                          onChange={(e) => setDonorTelegramId(e.target.value.replace(/\D/g, ''))}
                          placeholder="Telegram Chat ID (e.g. 987654321)"
                          className={cn(
                            'font-mono',
                            !editingTelegram &&
                              Boolean(defaultDonorTelegramId) &&
                              'bg-slate-100 text-slate-600 cursor-not-allowed pr-16'
                          )}
                        />
                        {!editingTelegram && Boolean(defaultDonorTelegramId) && (
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                            <Lock className="h-2.5 w-2.5" />
                            Saved
                          </span>
                        )}
                      </div>
                      {Boolean(defaultDonorTelegramId) && (
                        <button
                          type="button"
                          onClick={() => setEditingTelegram((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-900/20 bg-white px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-50 shrink-0"
                          title={editingTelegram ? 'Keep saved Telegram ID' : 'Edit saved Telegram ID'}
                        >
                          <Pencil className="h-3 w-3" />
                          <span>{editingTelegram ? 'Lock' : 'Edit'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Invisible Anti-Bot Honeypot */}
                <input
                  type="text"
                  name="website_hp"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />

                <SmartImageCapture
                  label={`${t('payment.proofLabel')} *`}
                  value={proofUrl}
                  onChange={(val) => {
                    setProofUrl(val);
                    setSubmitError(null);
                  }}
                  helperText="Compulsory: Upload a clear screenshot/photo of your Raast, IBFT, JazzCash, or EasyPaisa receipt (Amanat Shield auto-inspects receipt authenticity & perceptual duplicates)"
                />

                <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} />

                {submitError && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900 leading-relaxed">
                    {submitError}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="gold"
                  size="lg"
                  className="w-full"
                  disabled={submitting || !proofUrl}
                >
                  {submitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-5 w-5" />
                  )}
                  <span>{submitting ? 'Verifying with Amanat Shield...' : t('payment.submit')}</span>
                </Button>
              </form>
            </>
          ) : (
            /* Post-Donation 5-Stage Fund Tracker & QR PDF Certificate */
            <div className="space-y-6">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-base font-extrabold text-emerald-950">
                    {t('payment.successTitle')}
                  </h4>
                  <p className="text-xs text-emerald-900/80 mt-0.5">
                    {t('payment.successSub')}
                  </p>
                </div>
              </div>

              {/* 5-Stage End-to-End Fund Tracker */}
              <div>
                <h5 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  {t('payment.trackerTitle')}
                </h5>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                  {trackerStages.map((label, i) => {
                    const done = i < stageIndex;
                    const current = i === stageIndex - 1;
                    return (
                      <div
                        key={label}
                        className={cn(
                          'rounded-xl border p-2.5 text-center',
                          done
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                        )}
                      >
                        <div className="mb-1 flex justify-center">
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 text-gold-400" />
                          ) : (
                            <Clock className="h-4 w-4" />
                          )}
                        </div>
                        <p className="text-[11px] font-bold leading-tight">{label}</p>
                        {current && (
                          <span className="mt-1 inline-block rounded bg-gold-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                            ACTIVE
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* QR & Certificate Card */}
              <div className="flex flex-col sm:flex-row items-center gap-5 rounded-2xl border border-emerald-900/15 bg-alabaster p-5">
                <div
                  ref={qrWrapperRef}
                  className="rounded-2xl bg-white p-3 shadow-sm border border-slate-200 shrink-0"
                >
                  <QRCodeCanvas
                    value={`${getPublicAppUrl()}/?verify=${activeDonation.receipt_qr_hash}&ref=${encodeURIComponent(activeDonation.transaction_ref)}&pkr=${activeDonation.amount_pkr}`}
                    size={126}
                    fgColor="#064E3B"
                    level="M"
                  />
                </div>
                <div className="space-y-1.5 text-xs flex-1">
                  <p className="font-mono text-xs font-extrabold text-emerald-900">
                    QR HASH: {activeDonation.receipt_qr_hash}
                  </p>
                  <p className="text-slate-700">
                    <strong>Amount:</strong> {formatPKR(activeDonation.amount_pkr)}
                  </p>
                  <p className="text-slate-700">
                    <strong>Reference:</strong> {activeDonation.transaction_ref} (
                    {activeDonation.payment_channel.toUpperCase()})
                  </p>
                  <p className="text-slate-700">
                    <strong>Escrow Status:</strong>{' '}
                    <span className="font-bold text-gold-700">
                      {activeDonation.status.replace(/_/g, ' ').toUpperCase()}
                    </span>
                  </p>
                  <div className="pt-2 flex flex-wrap gap-2">
                    <Button variant="primary" size="md" onClick={handleDownloadPdf}>
                      <Download className="h-4 w-4" />
                      <span>{t('payment.downloadCert')}</span>
                    </Button>
                    <Button variant="outline" size="md" onClick={onClose}>
                      Close
                    </Button>
                  </div>
                </div>
              </div>

              {/* Post-Donation Multiply Your Reward (Sadaqah Jariyah) Share Prompt */}
              {onShareTarget && (
                <div className="rounded-2xl border border-gold-300 bg-gradient-to-r from-gold-50 via-amber-50/70 to-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-gold-600 shrink-0" />
                      JazakAllah Khair! Multiply Your Reward (Sadaqah Jariyah)
                    </p>
                    <p className="text-[11px] text-slate-700 leading-relaxed">
                      Share this verified drive on WhatsApp or Social Media with a ready-to-post
                      English &amp; Urdu message and poster so friends and family can also help.
                    </p>
                  </div>
                  <Button
                    variant="gold"
                    size="md"
                    type="button"
                    onClick={onShareTarget}
                    className="shrink-0"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>Share Drive</span>
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <TelegramGuideModal
        isOpen={showTelegramGuide}
        onClose={() => setShowTelegramGuide(false)}
      />
    </div>
  );
}
