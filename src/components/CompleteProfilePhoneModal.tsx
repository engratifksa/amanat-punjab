import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  LogOut,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import type { AuthUserSession, WhatsAppGatewayConfig } from '@/types/amanat';
import { SmartWhatsAppPhoneField } from './SmartWhatsAppPhoneField';
import { Badge, Button } from './ui/primitives';

interface CompleteProfilePhoneModalProps {
  isOpen: boolean;
  user: AuthUserSession | null;
  whatsappGateway?: WhatsAppGatewayConfig;
  onSaveContact: (payload: { phone: string; whatsapp_phone: string | null }) => Promise<void>;
  onSignOut: () => void;
}

export function CompleteProfilePhoneModal({
  isOpen,
  user,
  whatsappGateway,
  onSaveContact,
  onSignOut,
}: CompleteProfilePhoneModalProps) {
  const [phone, setPhone] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !user) return null;

  const isDonor = user.role === 'donor';
  const roleLabel =
    user.role === 'donor'
      ? 'Donor'
      : user.role === 'beneficiary'
      ? 'Beneficiary'
      : 'Field Verifier';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = phone.replace(/\D/g, '');
    if (isDonor) {
      if (digits.length < 10 || digits.length > 15) {
        setError(
          'Please select your country code and enter a valid mobile number (10–15 digits).'
        );
        return;
      }
    } else {
      const validPk =
        (digits.startsWith('03') && digits.length === 11) ||
        (digits.startsWith('923') && digits.length === 12);
      if (!validPk) {
        setError(
          'Please enter a valid 11-digit Pakistani mobile number (e.g. 0305-6299003).'
        );
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveContact({
        phone: phone.trim(),
        whatsapp_phone: whatsappPhone.trim() || null,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save your contact number. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-emerald-950/80 p-3 sm:p-4 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Complete Contact & WhatsApp Verification"
    >
      <div className="my-auto w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl border border-emerald-900/20">
        {/* Executive Emerald Header */}
        <div className="relative bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-950 px-6 py-5 text-white overflow-hidden">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gold-400/15 blur-2xl" />
          <div className="relative space-y-2">
            <Badge
              variant="gold"
              className="bg-gold-500/20 text-gold-200 border-gold-400/35"
            >
              <Sparkles className="h-3.5 w-3.5" />
              One Last Step · {roleLabel} Account
            </Badge>
            <h2 className="text-lg font-extrabold tracking-tight">
              Verify Your Mobile &amp; WhatsApp
            </h2>
            <p className="text-xs text-emerald-100/85 leading-relaxed">
              Welcome, <strong>{user.full_name}</strong> ({user.email}). Add your mobile number once
              so Amanat can send instant escrow receipts, verification updates, and WhatsApp alerts.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <SmartWhatsAppPhoneField
            label={
              isDonor
                ? 'Your Mobile Number (Worldwide — Auto-Checks WhatsApp)'
                : 'Your Pakistani Mobile Number (Auto-Checks WhatsApp)'
            }
            phone={phone}
            onPhoneChange={setPhone}
            whatsappPhone={whatsappPhone}
            onWhatsAppPhoneChange={setWhatsappPhone}
            gatewayConfig={whatsappGateway}
            allowInternational={isDonor}
            required
          />

          <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/50 px-3.5 py-2.5 text-[11px] text-emerald-950 flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              <strong>100% Private:</strong> Your contact number is never displayed publicly on
              campaigns or donor feeds. Asked only once per account.
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900 flex items-start gap-1.5">
              <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={saving}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{saving ? 'Saving Contact...' : 'Save Contact & Continue'}</span>
          </Button>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-rose-700"
            >
              <LogOut className="h-3 w-3" />
              <span>Sign out &amp; switch Google account</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
