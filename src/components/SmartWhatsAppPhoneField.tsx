import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Phone,
  AlertCircle,
} from 'lucide-react';
import type { WhatsAppGatewayConfig } from '@/types/amanat';
import { callWhatsAppProxy } from '@/lib/adminAuth';
import { cn } from '@/lib/utils';

type CheckState = 'idle' | 'checking' | 'available' | 'unavailable' | 'offline';

const COUNTRY_CODES = [
  { code: '92', label: 'PK +92', placeholder: '305-6299003' },
  { code: '966', label: 'SA +966', placeholder: '532537626' },
  { code: '971', label: 'AE +971', placeholder: '501234567' },
  { code: '44', label: 'UK +44', placeholder: '7700900123' },
  { code: '1', label: 'US/CA +1', placeholder: '4155550199' },
  { code: '974', label: 'QA +974', placeholder: '55123456' },
  { code: '965', label: 'KW +965', placeholder: '50123456' },
  { code: '968', label: 'OM +968', placeholder: '91234567' },
  { code: '973', label: 'BH +973', placeholder: '33123456' },
  { code: '61', label: 'AU +61', placeholder: '412345678' },
  { code: '49', label: 'DE +49', placeholder: '15123456789' },
  { code: '90', label: 'TR +90', placeholder: '5321234567' },
  { code: '60', label: 'MY +60', placeholder: '123456789' },
  { code: 'other', label: 'Other (+)', placeholder: '+33612345678' },
] as const;

interface SmartWhatsAppPhoneFieldProps {
  label?: string;
  phone: string;
  onPhoneChange: (val: string) => void;
  whatsappPhone: string;
  onWhatsAppPhoneChange: (val: string) => void;
  gatewayConfig?: WhatsAppGatewayConfig;
  allowInternational?: boolean;
  required?: boolean;
  placeholder?: string;
  compact?: boolean;
}

function formatPakPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  if (digits.startsWith('03') && digits.length > 4) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 11)}`;
  }
  return digits;
}

function buildInternationalDigits(countryCode: string, localRaw: string): string {
  const clean = localRaw.replace(/\D/g, '');
  if (!clean) return '';
  if (countryCode === 'other') return clean;
  const trimmed = clean.replace(/^0+/, '');
  if (trimmed.startsWith(countryCode) && trimmed.length >= countryCode.length + 7) {
    return trimmed;
  }
  return `${countryCode}${trimmed}`;
}

function isCheckablePhone(digits: string, allowInternational: boolean): boolean {
  const d = digits.replace(/\D/g, '');
  if (!allowInternational) {
    return (d.startsWith('03') && d.length === 11) || (d.startsWith('923') && d.length === 12);
  }
  return d.length >= 10 && d.length <= 15;
}

async function queryWhatsAppAvailability(
  phoneDigits: string,
  gatewayConfig?: WhatsAppGatewayConfig
): Promise<CheckState> {
  if (!gatewayConfig?.enabled) return 'offline';

  try {
    const data = await callWhatsAppProxy<{ ok?: boolean; available?: boolean | null }>(
      { action: 'check-number', phone: phoneDigits },
      false
    );
    if (data.available === true) return 'available';
    if (data.available === false) return 'unavailable';
    return 'offline';
  } catch {
    return 'offline';
  }
}

export function SmartWhatsAppPhoneField({
  label = 'Mobile Number (Auto-Checks WhatsApp)',
  phone,
  onPhoneChange,
  whatsappPhone,
  onWhatsAppPhoneChange,
  gatewayConfig,
  allowInternational = false,
  required = false,
  placeholder,
  compact = false,
}: SmartWhatsAppPhoneFieldProps) {
  const { i18n } = useTranslation();
  const isUr = i18n.language === 'ur';
  const [countryCode, setCountryCode] = useState<string>('92');
  const [localInput, setLocalInput] = useState<string>(phone);
  const [altCountryCode, setAltCountryCode] = useState<string>('92');
  const [altLocalInput, setAltLocalInput] = useState<string>('');
  const [primaryStatus, setPrimaryStatus] = useState<CheckState>('idle');
  const [hasAltWhatsApp, setHasAltWhatsApp] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const [altStatus, setAltStatus] = useState<CheckState>('idle');
  const lastCheckedPrimary = useRef<string>('');
  const lastCheckedAlt = useRef<string>('');

  const activeCountry =
    COUNTRY_CODES.find((c) => c.code === countryCode) ?? COUNTRY_CODES[0];

  const handlePrimaryInputChange = (val: string) => {
    if (!allowInternational) {
      const formatted = formatPakPhone(val);
      setLocalInput(formatted);
      onPhoneChange(formatted);
      return;
    }
    const clean = countryCode === 'other' ? val.replace(/[^0-9+]/g, '').slice(0, 16) : val.replace(/\D/g, '').slice(0, 13);
    setLocalInput(clean);
    const fullDigits = buildInternationalDigits(countryCode, clean);
    onPhoneChange(fullDigits ? `+${fullDigits}` : '');
  };

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    setPrimaryStatus('idle');
    lastCheckedPrimary.current = '';
    if (localInput.trim()) {
      const fullDigits = buildInternationalDigits(nextCode, localInput);
      onPhoneChange(fullDigits ? `+${fullDigits}` : '');
    }
  };

  const handleAltInputChange = (val: string) => {
    if (!allowInternational) {
      const formatted = formatPakPhone(val);
      setAltLocalInput(formatted);
      onWhatsAppPhoneChange(formatted);
      return;
    }
    const clean = altCountryCode === 'other' ? val.replace(/[^0-9+]/g, '').slice(0, 16) : val.replace(/\D/g, '').slice(0, 13);
    setAltLocalInput(clean);
    const fullDigits = buildInternationalDigits(altCountryCode, clean);
    onWhatsAppPhoneChange(fullDigits ? `+${fullDigits}` : '');
  };

  // Auto-check primary mobile number
  useEffect(() => {
    const fullDigits = allowInternational
      ? buildInternationalDigits(countryCode, localInput)
      : phone.replace(/\D/g, '');
    if (!isCheckablePhone(fullDigits, allowInternational)) {
      setPrimaryStatus('idle');
      lastCheckedPrimary.current = '';
      return;
    }
    if (fullDigits === lastCheckedPrimary.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPrimaryStatus('checking');
      const result = await queryWhatsAppAvailability(fullDigits, gatewayConfig);
      if (cancelled) return;
      lastCheckedPrimary.current = fullDigits;
      setPrimaryStatus(result);
      const formattedOut = allowInternational ? `+${fullDigits}` : phone;
      if (result === 'available') {
        onWhatsAppPhoneChange(formattedOut);
        setHasAltWhatsApp('unknown');
      } else if (result === 'offline' && !whatsappPhone) {
        onWhatsAppPhoneChange(formattedOut);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, localInput, countryCode, allowInternational, gatewayConfig?.enabled, gatewayConfig?.gatewayUrl]);

  // Auto-check alternate WhatsApp number if user answered "Yes"
  useEffect(() => {
    if (hasAltWhatsApp !== 'yes') return;
    const fullDigits = allowInternational
      ? buildInternationalDigits(altCountryCode, altLocalInput)
      : whatsappPhone.replace(/\D/g, '');
    if (!isCheckablePhone(fullDigits, allowInternational)) {
      setAltStatus('idle');
      lastCheckedAlt.current = '';
      return;
    }
    if (fullDigits === lastCheckedAlt.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setAltStatus('checking');
      const result = await queryWhatsAppAvailability(fullDigits, gatewayConfig);
      if (cancelled) return;
      lastCheckedAlt.current = fullDigits;
      setAltStatus(result);
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whatsappPhone, altLocalInput, altCountryCode, hasAltWhatsApp, allowInternational, gatewayConfig?.enabled, gatewayConfig?.gatewayUrl]);

  return (
    <div className="space-y-2">
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-emerald-700" />
            <span>{label}</span>
            {required && <span className="text-rose-600">*</span>}
          </label>
          {primaryStatus === 'checking' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              {isUr ? 'واٹس ایپ چیک ہو رہا ہے...' : 'Checking WhatsApp...'}
            </span>
          )}
          {primaryStatus === 'available' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
              {isUr ? 'واٹس ایپ دستیاب ہے' : 'WhatsApp Available'}
            </span>
          )}
          {primaryStatus === 'unavailable' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
              <AlertCircle className="h-3 w-3 text-amber-600" />
              {isUr ? 'واٹس ایپ پر موجود نہیں' : 'Not on WhatsApp'}
            </span>
          )}
        </div>
      )}

      {/* Modern Country Code + Phone Input Box */}
      <div
        className={cn(
          'flex items-center overflow-hidden rounded-xl border bg-white transition-all focus-within:ring-2',
          primaryStatus === 'available'
            ? 'border-emerald-500 ring-emerald-500/20 bg-emerald-50/25'
            : primaryStatus === 'unavailable'
            ? 'border-amber-400 ring-amber-400/20'
            : 'border-slate-200 focus-within:border-emerald-700 focus-within:ring-emerald-700/15'
        )}
      >
        {allowInternational ? (
          <select
            value={countryCode}
            onChange={(e) => handleCountryChange(e.target.value)}
            aria-label="Country code"
            className="border-r border-slate-200 bg-slate-50 px-2.5 py-2.5 font-mono text-xs font-extrabold text-slate-700 focus:outline-none shrink-0"
          >
            {COUNTRY_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        ) : (
          <div className="flex items-center gap-1.5 border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-slate-700 shrink-0 select-none">
            <span>🇵🇰</span>
            <span className="font-mono">+92</span>
          </div>
        )}
        <input
          type="tel"
          required={required}
          value={allowInternational ? localInput : phone}
          onChange={(e) => handlePrimaryInputChange(e.target.value)}
          placeholder={
            placeholder || (allowInternational ? activeCountry.placeholder : '0305-6299003')
          }
          className={cn(
            'w-full bg-transparent px-3 font-mono text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none',
            compact ? 'py-2 text-xs' : 'py-2.5'
          )}
        />
        {primaryStatus === 'available' && (
          <div className="pr-3 text-emerald-600 shrink-0" title="WhatsApp Verified">
            <MessageCircle className="h-4 w-4 fill-emerald-100" />
          </div>
        )}
      </div>

      {/* Smart Follow-Up Prompt when Primary Number is NOT on WhatsApp */}
      {primaryStatus === 'unavailable' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-amber-950">
              {isUr
                ? 'یہ نمبر واٹس ایپ پر موجود نہیں ہے۔ کیا آپ کسی اور نمبر پر واٹس ایپ استعمال کرتے ہیں؟'
                : "This number isn't on WhatsApp. Do you use WhatsApp on another number?"}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHasAltWhatsApp('yes')}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors',
                  hasAltWhatsApp === 'yes'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-white border border-amber-300 text-amber-950 hover:bg-amber-100'
                )}
              >
                {isUr ? 'جی ہاں، واٹس ایپ شامل کریں' : 'Yes, add WhatsApp'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHasAltWhatsApp('no');
                  setAltLocalInput('');
                  onWhatsAppPhoneChange('');
                }}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors',
                  hasAltWhatsApp === 'no'
                    ? 'bg-slate-800 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                )}
              >
                {isUr ? 'واٹس ایپ نہیں ہے' : 'No WhatsApp'}
              </button>
            </div>
          </div>

          {hasAltWhatsApp === 'yes' && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-emerald-950">
                  Your WhatsApp Number
                </label>
                {altStatus === 'checking' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    Checking...
                  </span>
                )}
                {altStatus === 'available' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    WhatsApp Available
                  </span>
                )}
                {altStatus === 'unavailable' && (
                  <span className="text-[10px] font-bold text-rose-700">
                    Also not found on WhatsApp — double check digits
                  </span>
                )}
              </div>
              <div
                className={cn(
                  'flex items-center overflow-hidden rounded-xl border bg-white transition-all',
                  altStatus === 'available'
                    ? 'border-emerald-500 bg-emerald-50/30'
                    : 'border-emerald-300'
                )}
              >
                {allowInternational ? (
                  <select
                    value={altCountryCode}
                    onChange={(e) => {
                      setAltCountryCode(e.target.value);
                      setAltStatus('idle');
                      lastCheckedAlt.current = '';
                    }}
                    className="border-r border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs font-extrabold text-slate-700 focus:outline-none"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="border-r border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs font-extrabold text-slate-700">
                    🇵🇰 +92
                  </span>
                )}
                <input
                  type="tel"
                  value={allowInternational ? altLocalInput : whatsappPhone}
                  onChange={(e) => handleAltInputChange(e.target.value)}
                  placeholder={allowInternational ? 'Phone without leading 0' : '03XX-XXXXXXX'}
                  className="w-full bg-transparent px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:outline-none"
                />
              </div>
            </div>
          )}

          {hasAltWhatsApp === 'no' && (
            <p className="text-[11px] text-slate-600">
              No problem — you will still receive instant updates via Email &amp; Telegram.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
