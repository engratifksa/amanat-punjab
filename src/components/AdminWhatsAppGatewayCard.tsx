import React, { useEffect, useState } from 'react';
import {
  MessageCircle,
  RefreshCw,
  Send,
  LogOut,
  CheckCircle2,
  QrCode,
  ShieldCheck,
  Save,
  Lock,
  Pencil,
  X,
} from 'lucide-react';
import type { AppSettings, WhatsAppGatewayConfig } from '@/types/amanat';
import { callWhatsAppProxy } from '@/lib/adminAuth';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, Input } from './ui/primitives';
import { adminConfirm } from './AdminActionDialog';

interface GatewayStatus {
  ok: boolean;
  connected: boolean;
  connecting: boolean;
  phone: string | null;
  pushName: string | null;
  qrDataUrl: string | null;
  queueLength?: number;
  sentThisHour?: number;
  maxPerHour?: number;
  lastError?: string | null;
}

interface AdminWhatsAppGatewayCardProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onNotice: (msg: string) => void;
}

export function AdminWhatsAppGatewayCard({
  settings,
  onSaveSettings,
  onNotice,
}: AdminWhatsAppGatewayCardProps) {
  const initial: WhatsAppGatewayConfig = settings.whatsapp_gateway ?? {
    enabled: false,
    gatewayUrl: 'http://localhost:3100',
    apiKey: 'amanat-wa-local-dev-key',
    adminWhatsApp: '',
  };

  const [enabled, setEnabled] = useState<boolean>(initial.enabled);
  const [gatewayUrl, setGatewayUrl] = useState<string>(initial.gatewayUrl || 'http://localhost:3100');
  const [apiKey, setApiKey] = useState<string>(initial.apiKey || 'amanat-wa-local-dev-key');
  const [adminWhatsApp, setAdminWhatsApp] = useState<string>(initial.adminWhatsApp || '');
  const [adminOtpWhatsApp, setAdminOtpWhatsApp] = useState<string>(
    initial.adminOtpWhatsApp || initial.adminWhatsApp || ''
  );
  const [testPhone, setTestPhone] = useState<string>(initial.adminWhatsApp || '');
  const [editingConfig, setEditingConfig] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);

  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const cleanUrl = gatewayUrl.trim().replace(/\/+$/, '');

  const fetchStatus = async (silent = false) => {
    if (!cleanUrl) return;
    if (!silent) {
      setChecking(true);
      setStatusError(null);
    }
    try {
      const isLocal = cleanUrl.includes('localhost') || cleanUrl.includes('127.0.0.1');
      let data: GatewayStatus;
      if (isLocal) {
        const res = await fetch(`${cleanUrl}/status`, {
          headers: { 'X-Amanat-WA-Key': apiKey.trim() },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.error || `Gateway HTTP ${res.status}`);
        }
        data = (await res.json()) as GatewayStatus;
      } else {
        data = await callWhatsAppProxy<GatewayStatus>(
          {
            action: 'status',
            gatewayUrlOverride: editingConfig ? cleanUrl : undefined,
            apiKeyOverride:
              editingConfig && apiKey.trim() && !apiKey.trim().startsWith('••••')
                ? apiKey.trim()
                : undefined,
          },
          true
        );
      }
      setStatus(data);
      setStatusError(null);
    } catch (err) {
      if (!silent) {
        setStatus(null);
        setStatusError(
          err instanceof Error
            ? `Cannot reach WhatsApp Gateway at ${cleanUrl}: ${err.message}`
            : `Cannot reach WhatsApp Gateway at ${cleanUrl}`
        );
      }
    } finally {
      if (!silent) setChecking(false);
    }
  };

  // Auto-check live gateway status once on mount when enabled (surfaces immediate disconnect alerts)
  useEffect(() => {
    if (!enabled || !cleanUrl) return;
    void fetchStatus(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, cleanUrl]);

  // Auto-refresh QR every 4s while QR is displayed & not yet connected
  useEffect(() => {
    if (!status || status.connected || !status.qrDataUrl) return;
    const timer = setInterval(() => {
      void fetchStatus(true);
    }, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.connected, Boolean(status?.qrDataUrl), cleanUrl, apiKey]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const next: AppSettings = {
        ...settings,
        whatsapp_gateway: {
          enabled,
          gatewayUrl: cleanUrl,
          apiKey: apiKey.trim(),
          adminWhatsApp: adminWhatsApp.trim(),
          adminOtpWhatsApp: adminOtpWhatsApp.trim(),
        },
      };
      await onSaveSettings(next);
      setEditingConfig(false);
      onNotice('Saved Amanat WhatsApp Gateway API & 2FA OTP number cleanly!');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEnabled(initial.enabled);
    setGatewayUrl(initial.gatewayUrl || 'http://localhost:3100');
    setApiKey(initial.apiKey || 'amanat-wa-local-dev-key');
    setAdminWhatsApp(initial.adminWhatsApp || '');
    setAdminOtpWhatsApp(initial.adminOtpWhatsApp || initial.adminWhatsApp || '');
    setEditingConfig(false);
  };

  const handleSendTest = async () => {
    const target = testPhone.trim() || adminWhatsApp.trim();
    if (!target) {
      setStatusError('Enter a Pakistani WhatsApp number (e.g. 03056299003) to send a test message.');
      return;
    }
    setSendingTest(true);
    setStatusError(null);
    try {
      const msgText = [
        '🕌 *Amanat (امانت) — WhatsApp Gateway Live!*',
        'Assalam-o-Alaikum! Your self-hosted $0/message Amanat WhatsApp Gateway API is connected and working.',
        '',
        '_السلام علیکم! امانت کا مفت واٹس ایپ گیٹ وے کامیابی سے منسلک ہو گیا ہے۔_',
        '',
        '🌐 www.amanatpunjab.org · support@amanatpunjab.org',
      ].join('\n');
      const isLocal = cleanUrl.includes('localhost') || cleanUrl.includes('127.0.0.1');
      let json: { ok?: boolean; error?: string; results?: Array<{ delivered?: boolean; reason?: string }> };
      if (isLocal) {
        const res = await fetch(`${cleanUrl}/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Amanat-WA-Key': apiKey.trim(),
          },
          body: JSON.stringify({ phone: target, text: msgText }),
        });
        json = (await res.json()) as typeof json;
        if (!res.ok || !json.ok) {
          throw new Error(json.results?.[0]?.reason || json.error || 'Could not send test message');
        }
      } else {
        json = await callWhatsAppProxy<typeof json>(
          { action: 'send', phone: target, text: msgText },
          true
        );
        if (!json.ok) {
          throw new Error(json.results?.[0]?.reason || json.error || 'Could not send test message');
        }
      }
      onNotice(`Test bilingual WhatsApp message delivered to ${target}!`);
      await fetchStatus(true);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Test WhatsApp send failed.');
    } finally {
      setSendingTest(false);
    }
  };

  const handleLogout = async () => {
    if (
      !(await adminConfirm('Unlink current WhatsApp SIM and generate a fresh QR code?', {
        title: 'Unlink WhatsApp SIM',
        confirmLabel: 'Yes, Unlink SIM',
        variant: 'danger',
      }))
    )
      return;
    setChecking(true);
    try {
      const isLocal = cleanUrl.includes('localhost') || cleanUrl.includes('127.0.0.1');
      if (isLocal) {
        await fetch(`${cleanUrl}/logout`, {
          method: 'POST',
          headers: { 'X-Amanat-WA-Key': apiKey.trim() },
        });
      } else {
        await callWhatsAppProxy({ action: 'logout' }, true);
      }
      onNotice('Unlinked WhatsApp device. Refreshing QR code...');
      setTimeout(() => void fetchStatus(false), 1800);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not unlink WhatsApp device.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Card
      className={cn(
        'p-6 space-y-4 border-emerald-900/15 transition-all',
        editingConfig && 'ring-2 ring-gold-400 border-gold-400'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-600" />
            Self-Hosted Amanat WhatsApp Gateway API ($0/msg)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pair a dedicated Amanat WhatsApp SIM once via QR code to send bilingual EN/Urdu alerts at
            zero per-message cost with built-in anti-ban pacing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status?.connected ? (
            <Badge variant="emerald">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Connected: {status.phone || 'Paired'}
            </Badge>
          ) : (
            <Badge variant={enabled ? 'gold' : 'slate'}>
              {enabled ? 'Enabled — Check Status' : 'Disabled'}
            </Badge>
          )}
          {editingConfig ? (
            <div className="flex items-center gap-1.5">
              <Button type="button" variant="primary" size="sm" disabled={saving} onClick={handleSave}>
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save'}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleCancelEdit}>
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingConfig(true)}
            >
              <Lock className="h-3.5 w-3.5 text-slate-500" />
              <Pencil className="h-3.5 w-3.5 text-emerald-700" />
              Edit Config
            </Button>
          )}
        </div>
      </div>

      {/* Enable Toggle + Config Fields (Locked Read-Only by Default) */}
      <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3.5 space-y-3">
        <fieldset disabled={!editingConfig} className={cn('space-y-3', !editingConfig && 'opacity-80')}>
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
            />
            <span className="text-xs font-extrabold text-emerald-950">
              Enable Automatic WhatsApp Notifications (alongside Email &amp; Telegram)
            </span>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Gateway API URL
              </label>
              <Input
                value={gatewayUrl}
                onChange={(e) => setGatewayUrl(e.target.value)}
                placeholder="https://wa.amanatpunjab.org"
                className="font-mono text-xs bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Gateway Secret Key (X-Amanat-WA-Key)
              </label>
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="amanat-wa-secret"
                className="font-mono text-xs bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-emerald-900">
                Master Admin 2FA Login OTP WhatsApp
              </label>
              <Input
                value={adminOtpWhatsApp}
                onChange={(e) => {
                  setAdminOtpWhatsApp(e.target.value);
                  if (!adminWhatsApp) setAdminWhatsApp(e.target.value);
                  if (!testPhone) setTestPhone(e.target.value);
                }}
                placeholder="+9665... or 03056299003"
                className="font-mono text-xs bg-white border-emerald-300"
              />
              <p className="mt-0.5 text-[10px] text-emerald-800/80">
                Receives parallel Admin 2FA OTPs &amp; Officer login alerts.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Admin Test WhatsApp (Optional)
              </label>
              <Input
                value={adminWhatsApp}
                onChange={(e) => {
                  setAdminWhatsApp(e.target.value);
                  if (!testPhone) setTestPhone(e.target.value);
                }}
                placeholder="+9665... or 03056299003"
                className="font-mono text-xs bg-white"
              />
            </div>
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={checking || !cleanUrl}
            onClick={() => fetchStatus(false)}
          >
            <QrCode className="h-3.5 w-3.5 text-emerald-700" />
            {checking ? 'Checking...' : 'Check Status / Load QR'}
          </Button>
          {status?.connected && editingConfig && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-rose-300 text-rose-700 hover:bg-rose-50"
              onClick={handleLogout}
            >
              <LogOut className="h-3.5 w-3.5" />
              Unlink SIM / New QR
            </Button>
          )}
        </div>
      </div>

      {statusError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
          {statusError}
        </div>
      )}

      {enabled && status && !status.connected && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            ⚠️ WhatsApp SIM Disconnected — Automatic WhatsApp alerts are paused until re-linked.
            {status.lastError ? ` (${status.lastError})` : ''}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchStatus(false)}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Load QR to Reconnect
          </Button>
        </div>
      )}

      {/* Live QR Code Pairing Panel (when gateway is running & awaiting SIM scan) */}
      {status && !status.connected && status.qrDataUrl && (
        <div className="rounded-2xl border border-gold-300 bg-amber-50/70 p-4 flex flex-col sm:flex-row items-center gap-5">
          <div className="rounded-2xl bg-white p-3 border border-emerald-200 shadow-sm shrink-0">
            <img
              src={status.qrDataUrl}
              alt="Scan with dedicated Amanat WhatsApp SIM"
              className="h-48 w-48 object-contain"
            />
          </div>
          <div className="space-y-2 text-xs text-amber-950">
            <p className="font-extrabold text-sm flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Pair Your Dedicated Amanat WhatsApp SIM
            </p>
            <ol className="list-decimal pl-4 space-y-1 text-slate-700">
              <li>Open <strong>WhatsApp</strong> on your dedicated Amanat phone (never your personal number).</li>
              <li>Tap <strong>Menu (⋮) → Linked Devices → Link a Device</strong>.</li>
              <li>Scan this QR code — this screen auto-detects connection within 4 seconds!</li>
            </ol>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchStatus(false)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh QR
            </Button>
          </div>
        </div>
      )}

      {/* Connected Status + Live Test Sender */}
      {status?.connected && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="font-extrabold text-emerald-950">
              Paired Device: <span className="font-mono">{status.phone}</span>
              {status.pushName ? ` (${status.pushName})` : ''}
            </p>
            <span className="font-mono text-[11px] text-emerald-800">
              Anti-Ban Meter: {status.sentThisHour ?? 0} / {status.maxPerHour ?? 40} msgs this hour
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <Input
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="Recipient WhatsApp e.g. 03056299003"
              className="font-mono text-xs bg-white flex-1"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={sendingTest}
              onClick={handleSendTest}
            >
              <Send className="h-3.5 w-3.5" />
              {sendingTest ? 'Sending...' : 'Send Test WhatsApp'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
