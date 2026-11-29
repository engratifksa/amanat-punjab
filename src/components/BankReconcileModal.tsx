import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Upload,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Donation } from '@/types/amanat';
import { formatPKR } from '@/lib/utils';
import { Badge, Button } from './ui/primitives';

interface BankReconcileModalProps {
  isOpen: boolean;
  pendingDonations: Donation[];
  onClose: () => void;
  onConfirmDonation: (donationId: string) => Promise<void>;
  onLogAudit?: (action: string, targetCode: string, details: string) => Promise<void>;
}

interface MatchResult {
  donation: Donation;
  matchType: 'exact' | 'ref_only' | 'amount_only' | 'none';
  matchedLine?: string;
}

function normalizeToken(raw: string): string {
  return raw.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function extractNumbersFromLine(line: string): number[] {
  const matches = line.match(/\b\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?\b|\b\d{3,8}(?:\.\d{1,2})?\b/g) ?? [];
  return matches
    .map((m) => Math.round(Number(m.replace(/,/g, ''))))
    .filter((n) => Number.isFinite(n) && n >= 100);
}

export function BankReconcileModal({
  isOpen,
  pendingDonations,
  onClose,
  onConfirmDonation,
  onLogAudit,
}: BankReconcileModalProps) {
  const [rawText, setRawText] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [confirming, setConfirming] = useState(false);
  const [doneBanner, setDoneBanner] = useState<string | null>(null);

  const lines = useMemo(
    () =>
      rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length >= 4),
    [rawText]
  );

  const matches: MatchResult[] = useMemo(() => {
    if (lines.length === 0) return [];
    return pendingDonations.map((d) => {
      const normRef = normalizeToken(d.transaction_ref);
      const amt = Math.round(d.amount_pkr);

      let bestType: MatchResult['matchType'] = 'none';
      let bestLine: string | undefined;

      for (const line of lines) {
        const normLine = normalizeToken(line);
        const lineNums = extractNumbersFromLine(line);
        const hasRef = normRef.length >= 5 && normLine.includes(normRef);
        const hasAmt = lineNums.includes(amt);

        if (hasRef && hasAmt) {
          bestType = 'exact';
          bestLine = line;
          break;
        }
        if (hasRef && bestType !== 'ref_only') {
          bestType = 'ref_only';
          bestLine = line;
        } else if (hasAmt && bestType === 'none') {
          bestType = 'amount_only';
          bestLine = line;
        }
      }
      return { donation: d, matchType: bestType, matchedLine: bestLine };
    });
  }, [lines, pendingDonations]);

  const exactMatches = matches.filter((m) => m.matchType === 'exact');
  const partialMatches = matches.filter(
    (m) => m.matchType === 'ref_only' || m.matchType === 'amount_only'
  );

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setRawText((prev) => (prev ? `${prev}\n${text}` : text));
    };
    reader.readAsText(file);
  };

  const handleSelectAllExact = () => {
    const next: Record<string, boolean> = {};
    for (const m of exactMatches) {
      next[m.donation.id] = true;
    }
    setSelectedIds(next);
  };

  const selectedList = exactMatches.filter((m) => selectedIds[m.donation.id] !== false);

  const handleBatchConfirm = async () => {
    const toConfirm = matches.filter(
      (m) => m.matchType === 'exact' && (selectedIds[m.donation.id] ?? true)
    );
    if (toConfirm.length === 0) return;
    setConfirming(true);
    setDoneBanner(null);
    let confirmedCount = 0;
    try {
      for (const item of toConfirm) {
        await onConfirmDonation(item.donation.id);
        confirmedCount += 1;
      }
      if (onLogAudit) {
        await onLogAudit(
          'BANK_BATCH_RECONCILED',
          `${confirmedCount}-DONATIONS`,
          `Confirmed ${confirmedCount} exact Bank/SMS-matched pledges via 1-Click Auto-Reconciler.`
        );
      }
      setDoneBanner(
        `Confirmed ${confirmedCount} bank-verified donation${confirmedCount === 1 ? '' : 's'} and dispatched donor receipts!`
      );
      setSelectedIds({});
    } finally {
      setConfirming(false);
    }
  };

  const modal = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-emerald-950/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Bank Statement & SMS Auto-Reconciler"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-glass-lg border border-emerald-900/20"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between bg-emerald-950 px-6 py-5 text-white">
          <div>
            <Badge
              variant="gold"
              className="mb-1.5 bg-gold-500/20 text-gold-200 border-gold-400/30"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              100% Local In-Browser · Zero Bank Data Stored
            </Badge>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-gold-300" />
              <span>1-Click Bank Statement &amp; Raast SMS Auto-Reconciler</span>
            </h2>
            <p className="mt-0.5 text-xs text-emerald-100/80">
              Paste your bank Raast/IBFT SMS alerts or upload a CSV statement to cross-match{' '}
              <strong>{pendingDonations.length} pending pledge(s)</strong> automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Auto-Reconciler"
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {doneBanner && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-extrabold text-emerald-950 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>{doneBanner}</span>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-slate-800">
                Paste Bank / Raast / JazzCash / EasyPaisa SMS Alerts or CSV Rows
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-900/20 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100">
                <Upload className="h-3.5 w-3.5" />
                <span>Load CSV / TXT Statement</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </label>
            </div>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`Example:\nCR PKR 5,000 received via Raast Ref: RAAST-187655 from Meezan Bank\n2026-11-29,IBFT-992144,25000,Credit`}
              className="w-full rounded-2xl border border-slate-300 bg-alabaster px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {lines.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-[11px] font-bold text-emerald-800">Exact Matches (Ref + PKR)</p>
                  <p className="text-2xl font-extrabold text-emerald-950">{exactMatches.length}</p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-[11px] font-bold text-amber-800">Partial (Manual Check)</p>
                  <p className="text-2xl font-extrabold text-amber-950">{partialMatches.length}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-bold text-slate-600">Statement Lines Parsed</p>
                  <p className="text-2xl font-extrabold text-slate-800">{lines.length}</p>
                </div>
              </div>

              {exactMatches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-gold-600" />
                      <span>Bank-Confirmed Exact Matches</span>
                    </h3>
                    <button
                      type="button"
                      onClick={handleSelectAllExact}
                      className="text-[11px] font-bold text-emerald-800 underline"
                    >
                      Select all
                    </button>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {exactMatches.map((m) => {
                      const checked = selectedIds[m.donation.id] ?? true;
                      return (
                        <label
                          key={m.donation.id}
                          className="flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [m.donation.id]: e.target.checked,
                              }))
                            }
                            className="mt-1 h-4 w-4 accent-emerald-700"
                          />
                          <div className="min-w-0 flex-1 text-xs space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-emerald-950">
                                {formatPKR(m.donation.amount_pkr)}
                              </span>
                              <span className="font-mono font-bold text-slate-700">
                                {m.donation.transaction_ref}
                              </span>
                              <Badge variant="emerald">✅ BANK-MATCHED</Badge>
                            </div>
                            <p className="text-[11px] text-slate-600 truncate font-mono">
                              Matched: {m.matchedLine}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <Button
                    type="button"
                    variant="gold"
                    size="lg"
                    className="w-full"
                    disabled={confirming || selectedList.length === 0}
                    onClick={handleBatchConfirm}
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>
                      {confirming
                        ? 'Confirming & Dispatching Receipts...'
                        : `1-Click Confirm ${selectedList.length} Exact Bank Match${selectedList.length === 1 ? '' : 'es'}`}
                    </span>
                  </Button>
                </div>
              )}

              {partialMatches.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                    <span>Partial Matches (Verify Manually Before Confirming)</span>
                  </h3>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {partialMatches.map((m) => (
                      <div
                        key={m.donation.id}
                        className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-amber-950">
                            {formatPKR(m.donation.amount_pkr)}
                          </span>
                          <span className="font-mono text-slate-700">
                            {m.donation.transaction_ref}
                          </span>
                          <Badge variant="gold">
                            {m.matchType === 'ref_only' ? 'Ref Matched · Check PKR' : 'PKR Matched · Check Ref'}
                          </Badge>
                        </div>
                        <p className="text-[10px] font-mono text-slate-600 truncate">
                          Line: {m.matchedLine}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {exactMatches.length === 0 && partialMatches.length === 0 && (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                  No matching Transaction Refs or PKR amounts found in the pasted bank lines for the{' '}
                  {pendingDonations.length} currently pending pledges.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
