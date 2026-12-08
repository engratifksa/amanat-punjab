import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  UserCheck,
  HeartHandshake,
  ClipboardCheck,
  AlertCircle,
  MailCheck,
  KeyRound,
  User,
  Mail,
  MapPin,
  Sparkles,
} from 'lucide-react';
import type { AuthUserSession, WhatsAppGatewayConfig } from '@/types/amanat';
import { PUNJAB_DISTRICTS } from '@/lib/seedData';
import { supabase } from '@/lib/dataClient';
import { cn } from '@/lib/utils';
import { Badge, Button, Input, Select } from './ui/primitives';
import { TurnstileWidget } from './TurnstileWidget';
import { SmartWhatsAppPhoneField } from './SmartWhatsAppPhoneField';
import { verifyTurnstileToken } from '@/lib/receiptForensics';

export const PENDING_OAUTH_KEY = 'amanat_pending_oauth_role_v1';
const EMAIL_OTP_ENDPOINT = 'https://lizwbjvngqdqntqhnude.supabase.co/functions/v1/email-otp';

interface UserAuthModalProps {
  isOpen: boolean;
  defaultRole: 'donor' | 'beneficiary' | 'verifier';
  turnstileSiteKey?: string;
  whatsappGateway?: WhatsAppGatewayConfig;
  onClose: () => void;
  onSuccess: (session: AuthUserSession) => Promise<void>;
}

const ROLE_META = {
  donor: {
    label: 'Donor',
    icon: UserCheck,
    tagline: 'Track every Zakat & Sadaqah rupee with live QR certificates & WhatsApp alerts.',
  },
  beneficiary: {
    label: 'Beneficiary',
    icon: HeartHandshake,
    tagline: '100% confidential, CNIC-protected assistance settled directly with vendors.',
  },
  verifier: {
    label: 'Field Verifier',
    icon: ClipboardCheck,
    tagline: 'Sign in with Google, then submit your headshot & CNIC for Board accreditation.',
  },
} as const;

export function UserAuthModal({
  isOpen,
  defaultRole,
  turnstileSiteKey = '',
  whatsappGateway,
  onClose,
  onSuccess,
}: UserAuthModalProps) {
  const [role, setRole] = useState<'donor' | 'beneficiary' | 'verifier'>(defaultRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [district, setDistrict] = useState('Lahore');
  const [tehsil, setTehsil] = useState(PUNJAB_DISTRICTS['Lahore'][0]);
  const [submitting, setSubmitting] = useState(false);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);

  // Amanat Shield: 6-digit Email OTP Verification + Honeypot + Human Dwell-Time Trap
  const [otpStep, setOtpStep] = useState<'idle' | 'code_sent'>('idle');
  const [otpCode, setOtpCode] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const openedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (isOpen) {
      setRole(defaultRole);
      setOauthNotice(null);
      setOtpStep('idle');
      setOtpCode('');
      setChallengeToken('');
      setOtpStatus(null);
      setOtpError(null);
      openedAtRef.current = Date.now();
    }
  }, [defaultRole, isOpen]);

  if (!isOpen) return null;

  const activeMeta = ROLE_META[role];

  const handleDistrictChange = (d: string) => {
    setDistrict(d);
    setTehsil(PUNJAB_DISTRICTS[d]?.[0] ?? d);
  };

  const handleRealGoogleOAuth = async () => {
    if (!supabase) {
      setOauthNotice('Live Supabase auth is required for Google OAuth.');
      return;
    }
    setSubmitting(true);
    setOauthNotice(null);
    setOtpError(null);
    try {
      localStorage.setItem(
        PENDING_OAUTH_KEY,
        JSON.stringify({
          role,
          district,
          tehsil,
          fullName: fullName.trim(),
          phone: phone.trim(),
          whatsapp_phone: whatsappPhone.trim(),
        })
      );
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) {
        setOauthNotice(
          `Could not launch Google Sign-In (${error.message}). You can verify your email with a 6-digit code below.`
        );
      }
    } catch (err) {
      setOauthNotice(`Could not start Google OAuth: ${String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) return;
    if (Date.now() - openedAtRef.current < 1500) {
      setOtpError('Please review your details before requesting a verification code.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    if (!cleanName || cleanName.length < 2) {
      setOtpError('Please enter your full name.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setOtpError('Please enter a valid email address (e.g. you@gmail.com).');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (role === 'donor') {
      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        setOtpError('Please select your country code and enter a valid mobile number (10–15 digits).');
        return;
      }
    } else {
      const validPk =
        (phoneDigits.startsWith('03') && phoneDigits.length === 11) ||
        (phoneDigits.startsWith('923') && phoneDigits.length === 12);
      if (!validPk) {
        setOtpError('Please enter a valid 11-digit Pakistani mobile number (e.g. 0305-6299003).');
        return;
      }
    }

    setSubmitting(true);
    setOtpError(null);
    setOtpStatus(null);
    try {
      await verifyTurnstileToken(turnstileToken, turnstileSiteKey);
      const res = await fetch(EMAIL_OTP_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', email: cleanEmail, role }),
      });
      const data = (await res.json()) as { ok?: boolean; challengeToken?: string; error?: string };
      if (!res.ok || !data.ok || !data.challengeToken) {
        throw new Error(data.error || 'Could not send verification code. Please try again.');
      }
      setChallengeToken(data.challengeToken);
      setOtpStep('code_sent');
      setOtpStatus(
        `6-digit code sent from notifications@amanatpunjab.org to ${cleanEmail}.`
      );
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) return;
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setOtpError('Please enter the exact 6-digit code sent to your email.');
      return;
    }

    setSubmitting(true);
    setOtpError(null);
    try {
      const res = await fetch(EMAIL_OTP_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          email: cleanEmail,
          code: cleanCode,
          challengeToken,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; verifiedEmail?: string; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Invalid or expired verification code.');
      }

      await onSuccess({
        id: `usr-${Date.now().toString(36)}`,
        email: cleanEmail,
        full_name: fullName.trim() || 'Amanat User',
        role,
        provider: 'email',
        district,
        tehsil,
        phone: phone.trim() || null,
        whatsapp_phone: whatsappPhone.trim() || null,
      });
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-emerald-950/75 p-3 sm:p-4 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Amanat Sign In"
      onClick={onClose}
    >
      <div
        className="my-auto w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl border border-emerald-900/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Executive Emerald-Gold Header */}
        <div className="relative bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-950 px-6 py-5 text-white overflow-hidden">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gold-400/15 blur-2xl" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <Badge
                variant="gold"
                className="mb-2 bg-gold-500/20 text-gold-200 border-gold-400/35"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Amanat Shield · Zero-Cost Verified Portal
              </Badge>
              <h2 className="text-xl font-extrabold tracking-tight">
                Welcome to Amanat (امانت)
              </h2>
              <p className="mt-1 text-xs text-emerald-100/85 leading-relaxed">
                {activeMeta.tagline}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Sign In"
              className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20 transition-colors shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modern Pill-Segmented Role Switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
            {(['donor', 'beneficiary', 'verifier'] as const).map((id) => {
              const Icon = ROLE_META[id].icon;
              const active = role === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setRole(id);
                    setOtpStep('idle');
                    setOtpError(null);
                  }}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition-all',
                    active
                      ? 'bg-white text-emerald-950 shadow-sm ring-1 ring-emerald-900/10'
                      : 'text-slate-500 hover:text-emerald-900'
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5', active && 'text-emerald-700')} />
                  <span>{ROLE_META[id].label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={otpStep === 'code_sent' ? handleVerifyEmailOtp : handleSendEmailOtp}
          className="max-h-[72vh] overflow-y-auto p-6 pt-4 space-y-4"
        >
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

          {/* Primary 1-Click Google Sign-In Hero */}
          {otpStep === 'idle' && (
            <div className="space-y-3">
              <Button
                type="button"
                variant="primary"
                size="lg"
                className="w-full shadow-md"
                disabled={submitting}
                onClick={handleRealGoogleOAuth}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                  <path
                    fill="#FFFFFF"
                    d="M21.35 11.1H12v2.98h5.35c-.23 1.5-1.74 4.4-5.35 4.4-3.22 0-5.85-2.67-5.85-5.98S8.78 6.52 12 6.52c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.97 14.55 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.8 0-.59-.06-1.04-.15-1.1z"
                  />
                </svg>
                <span>
                  {submitting
                    ? 'Connecting to Google...'
                    : `Continue with Google as ${activeMeta.label}`}
                </span>
              </Button>

              {role !== 'verifier' && (
                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="mx-3 flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    <Sparkles className="h-3 w-3 text-gold-500" />
                    or quick Email OTP + WhatsApp
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>
              )}
            </div>
          )}

          {role !== 'verifier' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Full Name *</label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={otpStep === 'code_sent'}
                      placeholder="Your full name"
                      className="pl-9"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Email Address *
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={otpStep === 'code_sent'}
                      placeholder="you@gmail.com"
                      className="pl-9"
                    />
                  </div>
                </div>
              </div>

              {/* Smart Live WhatsApp Auto-Detecting Phone Field (Worldwide for Donors, PK +92 for Beneficiaries) */}
              {otpStep === 'idle' && (
                <SmartWhatsAppPhoneField
                  label={
                    role === 'donor'
                      ? 'Mobile Number (Worldwide — Auto-Checks WhatsApp)'
                      : 'Mobile Number (Pakistan — Auto-Checks WhatsApp)'
                  }
                  phone={phone}
                  onPhoneChange={setPhone}
                  whatsappPhone={whatsappPhone}
                  onWhatsAppPhoneChange={setWhatsappPhone}
                  gatewayConfig={whatsappGateway}
                  allowInternational={role === 'donor'}
                  required
                />
              )}

              {otpStep === 'code_sent' && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 space-y-3">
                  <p className="text-xs font-bold text-emerald-950 flex items-center gap-2">
                    <MailCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>{otpStatus}</span>
                  </p>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-emerald-950">
                      Enter 6-Digit Email Verification Code
                    </label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="• • • • • •"
                      className="font-mono text-center text-lg tracking-[0.4em] font-extrabold bg-white"
                      autoFocus
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep('idle');
                      setOtpCode('');
                      setOtpError(null);
                    }}
                    className="text-[11px] font-bold text-emerald-800 underline hover:text-emerald-950"
                  >
                    Change email or resend code
                  </button>
                </div>
              )}
            </div>
          )}

          {role === 'verifier' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <p className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-emerald-700" />
                Select Your Punjab Coverage Area (Saved for Google Sign-In)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    District
                  </label>
                  <Select
                    value={district}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    className="bg-white"
                  >
                    {Object.keys(PUNJAB_DISTRICTS).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Tehsil
                  </label>
                  <Select
                    value={tehsil}
                    onChange={(e) => setTehsil(e.target.value)}
                    className="bg-white"
                  >
                    {(PUNJAB_DISTRICTS[district] ?? [district]).map((th) => (
                      <option key={th} value={th}>
                        {th}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          )}

          {otpStep === 'idle' && role !== 'verifier' && (
            <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} />
          )}

          {otpError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900 flex items-start gap-1.5">
              <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{otpError}</span>
            </div>
          )}

          {oauthNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="flex items-start gap-1.5 font-semibold">
                <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{oauthNotice}</span>
              </p>
            </div>
          )}

          {role !== 'verifier' && (
            <Button
              type="submit"
              variant={otpStep === 'code_sent' ? 'gold' : 'outline'}
              size="lg"
              className="w-full"
              disabled={submitting}
            >
              <KeyRound className="h-4 w-4" />
              <span>
                {submitting
                  ? otpStep === 'code_sent'
                    ? 'Verifying Code...'
                    : 'Sending 6-Digit Code...'
                  : otpStep === 'code_sent'
                  ? 'Verify Code & Sign In'
                  : 'Send 6-Digit Verification Code to Email'}
              </span>
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
