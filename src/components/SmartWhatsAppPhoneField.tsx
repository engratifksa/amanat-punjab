import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Phone,
  AlertCircle,
} from 'lucide-react';
import type { WhatsAppGatewayConfig } from '@/types/amanat';
import { cn } from '@/lib/utils';

type CheckState = 'idle' | 'checking' | 'available' | 'unavailable' | 'offline';

interface SmartWhatsAppPhoneFieldProps {
  label?: string;
  phone: string;
  onPhoneChange: (val: string) => void;
  whatsappPhone: string;
  onWhatsAppPhoneChange: (val: string) => void;
  gatewayConfig?: WhatsAppGatewayConfig;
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

function isCheckablePhone(raw: string): boolean {
  const d = raw.replace(/\D/g, '');
  return (d.startsWith('03') && d.length === 11) || (d.startsWith('923') && d.length === 12);
}

async function queryWhatsAppAvailability(
  phoneRaw: string,
  gatewayConfig?: WhatsAppGatewayConfig
): Promise<CheckState> {
  const url = (gatewayConfig?.gatewayUrl || '').trim().replace(/\/+$/, '');
  const key = (gatewayConfig?.apiKey || '').trim();
  if (!gatewayConfig?.enabled || !url) return 'offline';

  try {
    const res = await fetch(`${url}/check-number`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Amanat-WA-Key': key,
      },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({ phone: phoneRaw }),
    });
    if (!res.ok) return 'offline';
    const data = (await res.json()) as { available?: boolean | null };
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
  required = false,
  placeholder = '0305-6299003',
  compact = false,
}: SmartWhatsAppPhoneFieldProps) {
  const [primaryStatus, setPrimaryStatus] = useState<CheckState>('idle');
  const [hasAltWhatsApp, setHasAltWhatsApp] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const [altStatus, setAltStatus] = useState<CheckState>('idle');
  const lastCheckedPrimary = useRef<string>('');
  const lastCheckedAlt = useRef<string>('');

  // Auto-check primary mobile number when 11-digit PK number is entered
  useEffect(() => {
    const clean = phone.replace(/\D/g, '');
    if (!isCheckablePhone(clean)) {
      setPrimaryStatus('idle');
      lastCheckedPrimary.current = '';
      return;
    }
    if (clean === lastCheckedPrimary.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPrimaryStatus('checking');
      const result = await queryWhatsAppAvailability(clean, gatewayConfig);
      if (cancelled) return;
      lastCheckedPrimary.current = clean;
      setPrimaryStatus(result);
      if (result === 'available') {
        onWhatsAppPhoneChange(phone);
        setHasAltWhatsApp('unknown');
      } else if (result === 'offline' && !whatsappPhone) {
        onWhatsAppPhoneChange(phone);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, gatewayConfig?.enabled, gatewayConfig?.gatewayUrl]);

  // Auto-check alternate WhatsApp number if user answered "Yes"
  useEffect(() => {
    if (hasAltWhatsApp !== 'yes') return;
    const clean = whatsappPhone.replace(/\D/g, '');
    if (!isCheckablePhone(clean)) {
      setAltStatus('idle');
      lastCheckedAlt.current = '';
      return;
    }
    if (clean === lastCheckedAlt.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setAltStatus('checking');
      const result = await queryWhatsAppAvailability(clean, gatewayConfig);
      if (cancelled) return;
      lastCheckedAlt.current = clean;
      setAltStatus(result);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whatsappPhone, hasAltWhatsApp, gatewayConfig?.enabled, gatewayConfig?.gatewayUrl]);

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
              Checking WhatsApp...
            </span>
          )}
          {primaryStatus === 'available' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
              WhatsApp Available
            </span>
          )}
          {primaryStatus === 'unavailable' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
              <AlertCircle className="h-3 w-3 text-amber-600" />
              Not on WhatsApp
            </span>
          )}
        </div>
      )}

      {/* Modern Flag + +92 Input Box */}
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
        <div className="flex items-center gap-1.5 border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-slate-700 shrink-0 select-none">
          <span>🇵🇰</span>
          <span className="font-mono">+92</span>
        </div>
        <input
          type="tel"
          required={required}
          value={phone}
          onChange={(e) => onPhoneChange(formatPakPhone(e.target.value))}
          placeholder={placeholder}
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
              This number isn&apos;t on WhatsApp. Do you use WhatsApp on another number?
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
                Yes, add WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  setHasAltWhatsApp('no');
                  onWhatsAppPhoneChange('');
                }}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors',
                  hasAltWhatsApp === 'no'
                    ? 'bg-slate-800 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                )}
              >
                No WhatsApp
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
                <span className="border-r border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs font-extrabold text-slate-700">
                  🇵🇰 +92
                </span>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => onWhatsAppPhoneChange(formatPakPhone(e.target.value))}
                  placeholder="03XX-XXXXXXX"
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
