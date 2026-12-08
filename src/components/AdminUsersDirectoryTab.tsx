import React, { useMemo, useState } from 'react';
import {
  Users,
  Search,
  Ban,
  CheckCircle2,
  Trash2,
  Download,
  Mail,
  Phone,
  MessageCircle,
  Send,
  ShieldAlert,
  MapPin,
} from 'lucide-react';
import type { Donation, Profile, WelfareCase } from '@/types/amanat';
import { cn, formatPKR, maskCnic } from '@/lib/utils';
import { Badge, Button, Card, Input } from './ui/primitives';
import { adminConfirm, adminPrompt } from './AdminActionDialog';

interface AdminUsersDirectoryTabProps {
  profiles: Profile[];
  donations: Donation[];
  cases: WelfareCase[];
  onToggleFreeze: (profileId: string, frozen: boolean, reason?: string) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
  onLogAudit: (entry: {
    actor_name: string;
    actor_role: 'master_admin' | 'officer_partial' | 'officer_full';
    action: string;
    target_code: string;
    details?: string;
  }) => Promise<void>;
  actorName: string;
  onNotice: (msg: string) => void;
}

type RoleFilter = 'all' | 'donor' | 'beneficiary' | 'verifier' | 'frozen';

export function AdminUsersDirectoryTab({
  profiles,
  donations,
  cases,
  onToggleFreeze,
  onDeleteProfile,
  onLogAudit,
  actorName,
  onNotice,
}: AdminUsersDirectoryTabProps) {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    return {
      all: profiles.length,
      donor: profiles.filter((p) => p.role === 'donor').length,
      beneficiary: profiles.filter((p) => p.role === 'beneficiary').length,
      verifier: profiles.filter((p) => p.role === 'verifier').length,
      frozen: profiles.filter((p) => Boolean(p.is_frozen)).length,
    };
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles.filter((p) => {
      if (roleFilter === 'frozen' && !p.is_frozen) return false;
      if (roleFilter !== 'all' && roleFilter !== 'frozen' && p.role !== roleFilter) return false;
      if (!q) return true;
      const hay = [
        p.full_name,
        p.email,
        p.phone,
        p.whatsapp_phone,
        p.telegram_chat_id,
        p.cnic_number,
        p.district,
        p.tehsil,
        p.role,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [profiles, roleFilter, query]);

  const exportUsersCsv = () => {
    const headers = [
      'Name',
      'Role',
      'Status',
      'Email',
      'Phone',
      'WhatsApp',
      'Telegram ID',
      'CNIC',
      'District',
      'Tehsil',
    ];
    const rows = filtered.map((p) => [
      p.full_name,
      p.role,
      p.is_frozen ? 'REVOKED/FROZEN' : 'ACTIVE',
      p.email || '',
      p.phone || '',
      p.whatsapp_phone || '',
      p.telegram_chat_id || '',
      p.cnic_number || '',
      p.district || '',
      p.tehsil || '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Amanat-Users-Subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
            <Users className="h-5 w-5 text-emerald-700" />
            All Users &amp; Subscribers Directory ({profiles.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete directory of every signed-up Donor, Beneficiary, and Field Verifier — revoke
            access or permanently delete accounts from the backend database.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={filtered.length === 0}
          onClick={exportUsersCsv}
        >
          <Download className="h-3.5 w-3.5" />
          Export Users CSV
        </Button>
      </div>

      {/* Role Filter Pills + Instant Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', `All (${counts.all})`],
              ['donor', `Donors (${counts.donor})`],
              ['beneficiary', `Beneficiaries (${counts.beneficiary})`],
              ['verifier', `Field Verifiers (${counts.verifier})`],
              ['frozen', `Revoked / Frozen (${counts.frozen})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRoleFilter(id)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-extrabold transition-colors border',
                roleFilter === id
                  ? id === 'frozen'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, WhatsApp, CNIC..."
            className="pl-8 h-9 text-xs"
          />
        </div>
      </div>

      {/* Users List */}
      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
          No users match the current filter.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
          {filtered.map((u) => {
            const emailLower = (u.email || '').toLowerCase();
            const userDons = emailLower
              ? donations.filter((d) => (d.donor_email || '').toLowerCase() === emailLower)
              : [];
            const confirmedSum = userDons
              .filter((d) => d.status === 'confirmed' || d.status === 'paid_to_vendor')
              .reduce((sum, d) => sum + d.amount_pkr, 0);
            const userCases = emailLower
              ? cases.filter(
                  (c) => (c.beneficiary_account_email || '').toLowerCase() === emailLower
                )
              : [];

            return (
              <div
                key={u.id}
                className={cn(
                  'rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all',
                  u.is_frozen
                    ? 'border-rose-300 bg-rose-50/60'
                    : 'border-slate-200 bg-white hover:border-emerald-200'
                )}
              >
                <div className="flex items-start gap-3 min-w-0">
                  {u.photo_url ? (
                    <img
                      src={u.photo_url}
                      alt={u.full_name}
                      className="h-11 w-11 rounded-xl object-cover border border-emerald-200 shrink-0"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-900/10 text-emerald-900 font-extrabold text-xs shrink-0">
                      {u.full_name
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-slate-900 text-sm">{u.full_name}</span>
                      <Badge
                        variant={
                          u.role === 'verifier'
                            ? 'emerald'
                            : u.role === 'beneficiary'
                            ? 'gold'
                            : 'slate'
                        }
                      >
                        {u.role.toUpperCase()}
                      </Badge>
                      {u.is_accredited_verifier && (
                        <Badge variant="emerald">Accredited</Badge>
                      )}
                      {u.is_frozen ? (
                        <Badge variant="rose">
                          <ShieldAlert className="h-3 w-3" />
                          REVOKED / FROZEN
                        </Badge>
                      ) : (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          ACTIVE
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                      {u.email && (
                        <span className="inline-flex items-center gap-1 font-semibold text-sky-900">
                          <Mail className="h-3 w-3 text-sky-600" />
                          {u.email}
                        </span>
                      )}
                      {u.phone && u.phone !== u.email && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {u.phone}
                        </span>
                      )}
                      {u.whatsapp_phone && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                          <MessageCircle className="h-3 w-3 text-emerald-600" />
                          WA: {u.whatsapp_phone}
                        </span>
                      )}
                      {u.telegram_chat_id && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-800">
                          <Send className="h-2.5 w-2.5 text-sky-600" />
                          TG: {u.telegram_chat_id}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-emerald-700" />
                        {u.district} · {u.tehsil}
                      </span>
                      {u.cnic_number && (
                        <span className="font-mono">CNIC: {maskCnic(u.cnic_number)}</span>
                      )}
                      {userDons.length > 0 && (
                        <span className="font-bold text-emerald-800">
                          {userDons.length} Donation(s) · {formatPKR(confirmedSum)} Confirmed
                        </span>
                      )}
                      {userCases.length > 0 && (
                        <span className="font-bold text-amber-900">
                          {userCases.length} Aid Request(s)
                        </span>
                      )}
                    </div>

                    {u.is_frozen && u.frozen_reason && (
                      <p className="text-[11px] font-semibold text-rose-800">
                        Revoke Reason: {u.frozen_reason}
                      </p>
                    )}
                  </div>
                </div>

                {/* Master Admin Revoke & Delete Controls */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant={u.is_frozen ? 'primary' : 'outline'}
                    size="sm"
                    className={
                      u.is_frozen
                        ? ''
                        : 'border-amber-300 text-amber-900 hover:bg-amber-50'
                    }
                    onClick={async () => {
                      if (!u.is_frozen) {
                        const reason = await adminPrompt(
                          `Revoke / Freeze access for ${u.full_name} (${u.email || u.role})? Enter reason:`,
                          'Access revoked by Master Admin',
                          { title: 'Revoke User Access', confirmLabel: 'Revoke Access', variant: 'warning' }
                        );
                        if (reason === null) return;
                        await onToggleFreeze(u.id, true, reason);
                        await onLogAudit({
                          actor_name: actorName,
                          actor_role: 'master_admin',
                          action: 'USER_ACCESS_REVOKED',
                          target_code: u.email || u.full_name,
                          details: reason || 'Revoked by Master Admin',
                        });
                        onNotice(`Revoked access for ${u.full_name}.`);
                      } else {
                        await onToggleFreeze(u.id, false);
                        await onLogAudit({
                          actor_name: actorName,
                          actor_role: 'master_admin',
                          action: 'USER_ACCESS_REACTIVATED',
                          target_code: u.email || u.full_name,
                          details: 'Account reactivated by Master Admin',
                        });
                        onNotice(`Reactivated access for ${u.full_name}.`);
                      }
                    }}
                  >
                    {u.is_frozen ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Reactivate
                      </>
                    ) : (
                      <>
                        <Ban className="h-3.5 w-3.5" />
                        Revoke
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    title={`Permanently delete ${u.full_name}`}
                    onClick={async () => {
                      if (
                        !(await adminConfirm(
                          `Permanently delete user "${u.full_name}" (${u.email || u.role}) from the backend database?`,
                          { title: 'Delete User Profile', confirmLabel: 'Delete Permanently', variant: 'danger' }
                        ))
                      )
                        return;
                      await onDeleteProfile(u.id);
                      await onLogAudit({
                        actor_name: actorName,
                        actor_role: 'master_admin',
                        action: 'DELETED_USER_PROFILE',
                        target_code: u.email || u.full_name,
                        details: `Role: ${u.role} · District: ${u.district}`,
                      });
                      onNotice(`Permanently deleted user ${u.full_name} from backend.`);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
