import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, Info, ShieldAlert, X } from 'lucide-react';
import { Button } from './ui/primitives';
import { cn } from '@/lib/utils';

export type DialogVariant = 'primary' | 'danger' | 'warning';

interface DialogRequest {
  mode: 'confirm' | 'prompt' | 'alert';
  title: string;
  message: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: DialogVariant;
  inputType?: 'text' | 'number' | 'password';
  resolve: (value: boolean | string | null) => void;
}

type Listener = (req: DialogRequest) => void;
let activeListener: Listener | null = null;

function dispatchDialog(req: DialogRequest): void {
  if (activeListener) {
    activeListener(req);
    return;
  }
  // Safe fallback if host is not mounted
  if (req.mode === 'confirm') {
    req.resolve(window.confirm(`${req.title}\n\n${req.message}`));
  } else if (req.mode === 'prompt') {
    req.resolve(window.prompt(`${req.title}\n\n${req.message}`, req.defaultValue ?? ''));
  } else {
    window.alert(`${req.title}\n\n${req.message}`);
    req.resolve(true);
  }
}

export function adminConfirm(
  message: string,
  options?: {
    title?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: DialogVariant;
  }
): Promise<boolean> {
  return new Promise((resolve) => {
    const inferredDanger =
      options?.variant ??
      (/delete|permanently|wipe|clear|revoke|unlink|suspend/i.test(message) ? 'danger' : 'primary');
    dispatchDialog({
      mode: 'confirm',
      title:
        options?.title ??
        (inferredDanger === 'danger' ? 'Confirm Permanent Action' : 'Confirm Action'),
      message,
      confirmLabel:
        options?.confirmLabel ?? (inferredDanger === 'danger' ? 'Yes, Proceed' : 'Confirm'),
      cancelLabel: options?.cancelLabel ?? 'Cancel',
      variant: inferredDanger,
      resolve: (v) => resolve(Boolean(v)),
    });
  });
}

export function adminPrompt(
  message: string,
  defaultValue = '',
  options?: {
    title?: string;
    placeholder?: string;
    confirmLabel?: string;
    variant?: DialogVariant;
    inputType?: 'text' | 'number' | 'password';
  }
): Promise<string | null> {
  return new Promise((resolve) => {
    const inferredVariant =
      options?.variant ??
      (/reject|suspend|freeze|revoke|password/i.test(message) ? 'warning' : 'primary');
    dispatchDialog({
      mode: 'prompt',
      title: options?.title ?? 'Enter Details',
      message,
      defaultValue,
      placeholder: options?.placeholder ?? '',
      confirmLabel: options?.confirmLabel ?? 'Submit',
      cancelLabel: 'Cancel',
      variant: inferredVariant,
      inputType: options?.inputType ?? 'text',
      resolve: (v) => resolve(typeof v === 'string' ? v : null),
    });
  });
}

export function adminAlert(
  message: string,
  options?: { title?: string; variant?: DialogVariant }
): Promise<void> {
  return new Promise((resolve) => {
    dispatchDialog({
      mode: 'alert',
      title: options?.title ?? 'Notice',
      message,
      confirmLabel: 'OK',
      variant: options?.variant ?? 'warning',
      resolve: () => resolve(),
    });
  });
}

export function AdminActionDialogHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  const [inputValue, setInputValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handler: Listener = (next) => {
      setReq(next);
      setInputValue(next.defaultValue ?? '');
    };
    activeListener = handler;
    return () => {
      if (activeListener === handler) activeListener = null;
    };
  }, []);

  useEffect(() => {
    if (!req) return;
    if (req.mode === 'prompt') {
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 40);
      return () => window.clearTimeout(t);
    }
  }, [req]);

  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  if (!req) return null;

  const handleCancel = () => {
    const current = req;
    setReq(null);
    current.resolve(current.mode === 'prompt' ? null : false);
  };

  const handleConfirm = (e?: React.FormEvent) => {
    e?.preventDefault();
    const current = req;
    setReq(null);
    if (current.mode === 'prompt') {
      current.resolve(inputValue);
    } else {
      current.resolve(true);
    }
  };

  const variant = req.variant ?? 'primary';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-emerald-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={req.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl border border-emerald-900/15 animate-in fade-in zoom-in-95 duration-150"
      >
        <div
          className={cn(
            'flex items-center justify-between px-5 py-4 text-white',
            variant === 'danger'
              ? 'bg-gradient-to-r from-rose-800 to-rose-700'
              : variant === 'warning'
              ? 'bg-gradient-to-r from-amber-700 to-amber-600'
              : 'bg-gradient-to-r from-emerald-950 to-emerald-800'
          )}
        >
          <div className="flex items-center gap-2.5">
            {variant === 'danger' ? (
              <ShieldAlert className="h-5 w-5 text-rose-100 shrink-0" />
            ) : variant === 'warning' ? (
              <AlertTriangle className="h-5 w-5 text-amber-100 shrink-0" />
            ) : req.mode === 'alert' ? (
              <Info className="h-5 w-5 text-emerald-200 shrink-0" />
            ) : (
              <HelpCircle className="h-5 w-5 text-gold-300 shrink-0" />
            )}
            <h3 className="text-sm font-extrabold tracking-tight">{req.title}</h3>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close dialog"
            className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm font-medium text-slate-700 leading-relaxed whitespace-pre-line">
            {req.message}
          </p>

          {req.mode === 'prompt' && (
            <input
              ref={inputRef}
              type={req.inputType ?? 'text'}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={req.placeholder || 'Type here...'}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            {req.mode !== 'alert' && (
              <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
                {req.cancelLabel ?? 'Cancel'}
              </Button>
            )}
            <Button
              type="submit"
              variant={variant === 'danger' ? 'outline' : 'primary'}
              size="sm"
              className={cn(
                variant === 'danger' &&
                  'bg-rose-700 border-rose-700 text-white hover:bg-rose-800 hover:text-white'
              )}
            >
              {req.confirmLabel ?? 'Confirm'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
