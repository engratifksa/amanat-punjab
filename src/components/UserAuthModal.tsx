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
} from 'lucide-react';
import type { AuthUserSession } from '@/types/amanat';
import { PUNJAB_DISTRICTS } from '@/lib/seedData';
import { supabase } from '@/lib/dataClient';
import { Badge, Button, Input, Select } from './ui/primitives';
import { TurnstileWidget } from './TurnstileWidget';
import { verifyTurnstileToken } from '@/lib/receiptForensics';

export const PENDING_OAUTH_KEY = 'amanat_pending_oauth_role_v1';
const EMAIL_OTP_ENDPOINT = 'https://lizwbjvngqdqntqhnude.supabase.co/functions/v1/email-otp';

interface UserAuthModalProps {
  isOpen: boolean;
  defaultRole: 'donor' | 'beneficiary' | 'verifier';
  turnstileSiteKey?: string;
  onClose: () => void;
  onSuccess: (session: AuthUserSession) => Promise<void>;
}

export function UserAuthModal({
  isOpen,
  defaultRole,
  turnstileSiteKey = '',
  onClose,
  onSuccess,
}: UserAuthModalProps) {
  const [role, setRole] = useState<'donor' | 'beneficiary' | 'verifier'>(defaultRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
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
        JSON.stringify({ role, district, tehsil, fullName: fullName.trim() })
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
    if (Date.now() - openedAtRef.current < 1800) {
      setOtpError('Please review your name and email before requesting a code.');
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
        `6-digit verification code sent from notifications@amanatpunjab.org to ${cleanEmail}. Check your inbox!`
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
      });
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-emerald-950/70 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Amanat Sign In"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-glass-lg border border-emerald-900/20"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between bg-emerald-950 px-6 py-5 text-white">
          <div>
            <Badge
              variant="gold"
              className="mb-2 bg-gold-500/20 text-gold-200 border-gold-400/30"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Amanat Shield · Verified Access Only
            </Badge>
            <h2 className="text-lg font-extrabold">Sign In / Create Account</h2>
            <p className="mt-0.5 text-xs text-emerald-100/80">
              {role === 'donor'
                ? 'Verified Google or Email OTP sign-in unlocks your Zakat & Receipt Dashboard.'
                : role === 'beneficiary'
                ? 'Verified sign-in to submit confidential, CNIC-protected requests.'
                : 'Sign in with Google first, then submit your Portrait Photo & 13-digit CNIC for Admin approval.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sign In"
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-alabaster text-[11px] font-extrabold">
          {(
            [
              ['donor', 'Donor', UserCheck],
              ['beneficiary', 'Beneficiary', HeartHandshake],
              ['verifier', 'Field Verifier', ClipboardCheck],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setRole(id);
                setOtpStep('idle');
                setOtpError(null);
              }}
              className={`flex items-center justify-center gap-1 py-3 transition ${
                role === id
                  ? 'bg-emerald-50 text-emerald-950 border-b-2 border-emerald-700'
                  : 'text-slate-500 hover:text-emerald-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <form
          onSubmit={otpStep === 'code_sent' ? handleVerifyEmailOtp : handleSendEmailOtp}
          className="p-6 space-y-4"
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

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Full Name</label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={otpStep === 'code_sent'}
                placeholder={
                  role === 'verifier'
                    ? 'e.g. Haji Muhammad Tariq (accredited) or your name'
                    : 'Your full name'
                }
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Google / Email Address
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={otpStep === 'code_sent'}
                placeholder="you@gmail.com"
              />
            </div>

            {role === 'verifier' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Coverage District
                  </label>
                  <Select
                    value={district}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                  >
                    {Object.keys(PUNJAB_DISTRICTS).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Coverage Tehsil
                  </label>
                  <Select value={tehsil} onChange={(e) => setTehsil(e.target.value)}>
                    {(PUNJAB_DISTRICTS[district] ?? [district]).map((th) => (
                      <option key={th} value={th}>
                        {th}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            )}

            {otpStep === 'code_sent' && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
                <p className="text-[11px] font-bold text-emerald-950 flex items-center gap-1.5">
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
                    placeholder="e.g. 482910"
                    className="font-mono text-center text-base tracking-[0.35em] font-extrabold"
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
                  className="text-[11px] font-bold text-emerald-800 underline"
                >
                  Change email or resend code
                </button>
              </div>
            )}
          </div>

          {otpStep === 'idle' && (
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

          {/* Primary Google Sign-In Button */}
          {otpStep === 'idle' && (
            <Button
              type="button"
              variant="primary"
              size="lg"
              className="w-full"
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
                  ? 'Signing in...'
                  : `Continue with Google as ${role.charAt(0).toUpperCase() + role.slice(1)}`}
              </span>
            </Button>
          )}

          {role !== 'verifier' && (
            <Button
              type="submit"
              variant={otpStep === 'code_sent' ? 'gold' : 'outline'}
              size="md"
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
