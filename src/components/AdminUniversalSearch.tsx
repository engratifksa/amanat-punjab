import { useMemo, useState } from 'react';
import { Search, X, ArrowRight, Filter } from 'lucide-react';
import type {
  AdminAuditLog,
  AdminOfficer,
  CrowdfundingCampaign,
  Donation,
  FieldVerification,
  Profile,
  WelfareCase,
} from '@/types/amanat';
import { formatPKR, cn } from '@/lib/utils';
import { Badge, Card, Input } from './ui/primitives';

export type SearchScopeKey = 'all' | 'crowdfunding' | 'cases_donations' | 'officers_audit';

interface AdminUniversalSearchProps {
  isMasterAdmin: boolean;
  canViewVerifiers: boolean;
  campaigns: CrowdfundingCampaign[];
  cases: WelfareCase[];
  donations: Donation[];
  verifications: FieldVerification[];
  verifiers: Profile[];
  officers: AdminOfficer[];
  auditLogs: AdminAuditLog[];
  onJumpToTab: (tab: 'crowdfunding' | 'audit' | 'officers') => void;
}

function matchesQuery(q: string, fields: Array<string | number | null | undefined>): boolean {
  return fields.some((f) =>
    f !== null && f !== undefined && String(f).toLowerCase().includes(q)
  );
}

export function AdminUniversalSearch({
  isMasterAdmin,
  canViewVerifiers,
  campaigns,
  cases,
  donations,
  verifications,
  verifiers,
  officers,
  auditLogs,
  onJumpToTab,
}: AdminUniversalSearchProps) {
  const [query, setQuery] = useState('');
  const [scopes, setScopes] = useState<Record<Exclude<SearchScopeKey, 'all'>, boolean>>({
    crowdfunding: true,
    cases_donations: true,
    officers_audit: true,
  });

  const allSelected =
    (isMasterAdmin ? scopes.crowdfunding && scopes.officers_audit : true) &&
    scopes.cases_donations;

  const toggleAll = () => {
    setScopes({
      crowdfunding: true,
      cases_donations: true,
      officers_audit: true,
    });
  };

  const toggleScope = (key: Exclude<SearchScopeKey, 'all'>) => {
    setScopes((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.crowdfunding && !next.cases_donations && !next.officers_audit) {
        return { ...prev, [key]: true };
      }
      return next;
    });
  };

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!q) {
      return {
        campaigns: [] as CrowdfundingCampaign[],
        cases: [] as WelfareCase[],
        donations: [] as Donation[],
        verifiers: [] as Profile[],
        officers: [] as AdminOfficer[],
        auditLogs: [] as AdminAuditLog[],
      };
    }

    const matchedCampaigns =
      isMasterAdmin && scopes.crowdfunding
        ? campaigns.filter((c) =>
            matchesQuery(q, [
              c.campaign_code,
              c.title_en,
              c.title_ur,
              c.summary_en,
              c.district,
              c.vendor_name,
              c.category,
              c.status,
              c.target_amount_pkr,
              c.video_url,
            ])
          )
        : [];

    const matchedCases = scopes.cases_donations
      ? cases.filter((c) => {
          const ver = verifications.find((v) => v.case_id === c.id);
          return matchesQuery(q, [
            c.case_code,
            c.beneficiary_name,
            c.beneficiary_cnic,
            c.beneficiary_phone,
            c.beneficiary_account_email,
            c.beneficiary_address_note,
            c.district,
            c.tehsil,
            c.vendor_name,
            c.category,
            c.status,
            c.anonymized_story_en,
            c.target_amount_pkr,
            c.visit_handshake_pin,
            ver?.visit_notes,
            ver?.recommendation,
            ver?.gps_tehsil_tag,
          ]);
        })
      : [];

    const matchedDonations = scopes.cases_donations
      ? donations.filter((d) =>
          matchesQuery(q, [
            d.transaction_ref,
            d.normalized_tx_ref,
            d.receipt_qr_hash,
            d.donor_email,
            d.payment_channel,
            d.status,
            d.amount_pkr,
            d.receipt_ai_verdict,
            d.receipt_ai_summary,
            d.rejection_reason,
          ])
        )
      : [];

    const matchedVerifiers =
      canViewVerifiers && scopes.cases_donations
        ? verifiers.filter((v) =>
            matchesQuery(q, [
              v.full_name,
              v.email,
              v.cnic_number,
              v.phone,
              v.district,
              v.tehsil,
              v.telegram_chat_id,
              v.verifier_badge_title,
            ])
          )
        : [];

    const matchedOfficers =
      isMasterAdmin && scopes.officers_audit
        ? officers.filter((o) =>
            matchesQuery(q, [
              o.full_name,
              o.username,
              o.email,
              o.cnic_number,
              o.phone,
              o.district_scope,
              o.permission_tier,
              o.telegram_chat_id,
            ])
          )
        : [];

    const matchedAudit =
      isMasterAdmin && scopes.officers_audit
        ? auditLogs.filter((l) =>
            matchesQuery(q, [l.actor_name, l.actor_role, l.action, l.target_code, l.details])
          )
        : [];

    return {
      campaigns: matchedCampaigns,
      cases: matchedCases,
      donations: matchedDonations,
      verifiers: matchedVerifiers,
      officers: matchedOfficers,
      auditLogs: matchedAudit,
    };
  }, [
    q,
    isMasterAdmin,
    canViewVerifiers,
    scopes,
    campaigns,
    cases,
    donations,
    verifications,
    verifiers,
    officers,
    auditLogs,
  ]);

  const totalHits =
    results.campaigns.length +
    results.cases.length +
    results.donations.length +
    results.verifiers.length +
    results.officers.length +
    results.auditLogs.length;

  return (
    <Card className="p-4 space-y-3 border-emerald-900/15 bg-white">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Universal Search: Name, CNIC, Case/Campaign Code, Tx Ref, QR Hash, Email, Phone, District, Verifier Notes, Officer, Audit..."
            className="pl-10 pr-9 text-xs sm:text-sm"
            aria-label="Universal Admin Board Search"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear Search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            Scope:
          </span>
          <label
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 transition',
              allSelected
                ? 'border-emerald-800 bg-emerald-900 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50'
            )}
          >
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="h-3 w-3 accent-gold-400"
            />
            <span>All</span>
          </label>
          {isMasterAdmin && (
            <label
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 transition',
                scopes.crowdfunding
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                  : 'border-slate-200 bg-white text-slate-500'
              )}
            >
              <input
                type="checkbox"
                checked={scopes.crowdfunding}
                onChange={() => toggleScope('crowdfunding')}
                className="h-3 w-3 accent-emerald-700"
              />
              <span>Crowdfunding Drives</span>
            </label>
          )}
          <label
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 transition',
              scopes.cases_donations
                ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                : 'border-slate-200 bg-white text-slate-500'
            )}
          >
            <input
              type="checkbox"
              checked={scopes.cases_donations}
              onChange={() => toggleScope('cases_donations')}
              className="h-3 w-3 accent-emerald-700"
            />
            <span>Individual Cases &amp; Donations</span>
          </label>
          {isMasterAdmin && (
            <label
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 transition',
                scopes.officers_audit
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                  : 'border-slate-200 bg-white text-slate-500'
              )}
            >
              <input
                type="checkbox"
                checked={scopes.officers_audit}
                onChange={() => toggleScope('officers_audit')}
                className="h-3 w-3 accent-emerald-700"
              />
              <span>Officers &amp; Audit</span>
            </label>
          )}
        </div>
      </div>

      {q && (
        <div className="rounded-2xl border border-emerald-900/15 bg-alabaster p-3.5 space-y-3 max-h-[380px] overflow-y-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="font-extrabold text-emerald-950">
              Search Results for &ldquo;{query.trim()}&rdquo; — {totalHits} match
              {totalHits === 1 ? '' : 'es'}
            </span>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[11px] font-bold text-emerald-800 hover:underline"
            >
              Close results
            </button>
          </div>

          {totalHits === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No matching records found in the selected categories.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {results.campaigns.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Crowdfunding Drives ({results.campaigns.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToTab('crowdfunding')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                    >
                      Open Drives <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {results.campaigns.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-emerald-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-extrabold text-emerald-900 mr-2">
                          {c.campaign_code}
                        </span>
                        <span className="font-bold text-slate-900">{c.title_en}</span>
                        <p className="text-[11px] text-slate-500">
                          {c.district} · Vendor: {c.vendor_name} · {formatPKR(c.collected_amount_pkr)}{' '}
                          / {formatPKR(c.target_amount_pkr)}
                        </p>
                      </div>
                      <Badge variant="emerald">{c.status.toUpperCase()}</Badge>
                    </div>
                  ))}
                </div>
              )}

              {results.cases.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Individual Cases ({results.cases.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToTab('audit')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                    >
                      Open Cases &amp; Donations <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {results.cases.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-emerald-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-extrabold text-emerald-900 mr-2">
                          {c.case_code}
                        </span>
                        <span className="font-bold text-slate-900">
                          {c.beneficiary_name || 'Confidential Applicant'}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {c.district} · CNIC: {c.beneficiary_cnic || '—'} ·{' '}
                          {c.beneficiary_account_email || '—'} · {formatPKR(c.target_amount_pkr)}
                        </p>
                      </div>
                      <Badge variant="gold">{c.status.replace(/_/g, ' ').toUpperCase()}</Badge>
                    </div>
                  ))}
                </div>
              )}

              {results.donations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Donations ({results.donations.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToTab('audit')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                    >
                      Open Cases &amp; Donations <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {results.donations.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl border border-gold-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-extrabold text-emerald-950 mr-2">
                          {formatPKR(d.amount_pkr)}
                        </span>
                        <span className="font-mono font-bold text-slate-700">
                          {d.payment_channel.toUpperCase()} · {d.transaction_ref}
                        </span>
                        <p className="text-[11px] text-slate-500 font-mono">
                          QR: {d.receipt_qr_hash} {d.donor_email ? `· ${d.donor_email}` : ''}
                        </p>
                      </div>
                      <Badge variant={d.status === 'confirmed' ? 'emerald' : 'gold'}>
                        {d.status.replace(/_/g, ' ').toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {results.verifiers.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Field Verifiers ({results.verifiers.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToTab('audit')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                    >
                      Open Verifiers <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {results.verifiers.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{v.full_name}</span>
                        <p className="text-[11px] text-slate-500">
                          {v.district} · {v.tehsil} · {v.email || 'No email'} · CNIC:{' '}
                          {v.cnic_number || 'Pending'} · {v.phone || '—'}
                        </p>
                      </div>
                      <Badge variant={v.is_accredited_verifier ? 'emerald' : 'gold'}>
                        {v.is_accredited_verifier ? 'ACCREDITED' : 'PENDING'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {results.officers.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Board Officers ({results.officers.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToTab('officers')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                    >
                      Open Officers <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {results.officers.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{o.full_name}</span>{' '}
                        <span className="font-mono text-emerald-800">(@{o.username})</span>
                        <p className="text-[11px] text-slate-500">
                          {o.email} · {o.district_scope} · CNIC: {o.cnic_number}
                        </p>
                      </div>
                      <Badge variant={o.is_active ? 'emerald' : 'rose'}>
                        {o.is_active ? o.permission_tier.replace(/_/g, ' ').toUpperCase() : 'SUSPENDED'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {results.auditLogs.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Audit Activity Logs ({results.auditLogs.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToTab('officers')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                    >
                      Open Audit Log <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  {results.auditLogs.slice(0, 8).map((l) => (
                    <div
                      key={l.id}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold text-emerald-900">{l.action}</span> ·{' '}
                        <span className="font-bold text-slate-800">{l.target_code}</span>
                        <p className="text-[11px] text-slate-500">
                          By {l.actor_name} · {l.details}
                        </p>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {new Date(l.created_at).toLocaleString('en-GB')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
