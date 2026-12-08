import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Wifi,
  WifiOff,
  Database,
  RefreshCw,
  CheckCircle2,
  MapPin,
  ClipboardCheck,
  ShieldCheck,
  Clock,
  Phone,
  User,
  CreditCard,
  ExternalLink,
  Lock,
  Pencil,
} from 'lucide-react';
import type {
  AuthUserSession,
  FieldVerification,
  Profile,
  VerifierRecommendation,
  WelfareCase,
  WhatsAppGatewayConfig,
} from '@/types/amanat';
import { formatCnicInput, formatPKR, maskCnic } from '@/lib/utils';
import { Badge, Button, Card, Input, Select, Textarea } from './ui/primitives';
import {
  LocationPinPicker,
  haversineDistanceKm,
  type GeoCoordinates,
} from './LocationPinPicker';
import { SmartImageCapture } from './SmartImageCapture';
import { VerifierDynamicIdCard } from './DigitalCards';
import { TelegramGuideModal } from './TelegramGuideModal';
import { TurnstileWidget } from './TurnstileWidget';
import { SmartWhatsAppPhoneField } from './SmartWhatsAppPhoneField';
import { inspectVerifierPortrait, verifyTurnstileToken } from '@/lib/receiptForensics';
import { PUNJAB_DISTRICTS } from '@/lib/seedData';

interface VerifierWorkspaceProps {
  currentUser: AuthUserSession | null;
  profiles: Profile[];
  inviteOnly?: boolean;
  turnstileSiteKey?: string;
  whatsappGateway?: WhatsAppGatewayConfig;
  onOpenAuth: () => void;
  onApplyAsVerifier: (payload: {
    district: string;
    tehsil: string;
    cnic_number: string;
    phone: string;
    whatsapp_phone?: string | null;
    photo_url: string;
    telegram_chat_id?: string | null;
    invite_code?: string;
  }) => Promise<void>;
  cases: WelfareCase[];
  verifications: FieldVerification[];
  onSubmitVerification: (payload: {
    case_id: string;
    verifier_id: string;
    visit_notes: string;
    recommendation: VerifierRecommendation;
    household_members: number;
    monthly_income_pkr: number;
    evidence_urls: string[];
    gps_tehsil_tag: string;
    verifier_lat: number | null;
    verifier_lng: number | null;
    distance_from_applicant_km: number | null;
    handshake_pin_verified: boolean;
    isOffline: boolean;
  }) => Promise<void>;
  onSyncOffline: () => Promise<number>;
}

export function VerifierWorkspace({
  currentUser,
  profiles,
  inviteOnly = false,
  turnstileSiteKey = '',
  whatsappGateway,
  onOpenAuth,
  onApplyAsVerifier,
  cases,
  verifications,
  onSubmitVerification,
  onSyncOffline,
}: VerifierWorkspaceProps) {
  const { t } = useTranslation();
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [visitNotes, setVisitNotes] = useState('');
  const [householdMembers, setHouseholdMembers] = useState('5');
  const [monthlyIncome, setMonthlyIncome] = useState('16000');
  const [gpsTag, setGpsTag] = useState('');
  const [verifierCoords, setVerifierCoords] = useState<GeoCoordinates | null>(null);
  const [evidencePhoto, setEvidencePhoto] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [applyDistrict, setApplyDistrict] = useState(currentUser?.district || 'Lahore');
  const [applyTehsil, setApplyTehsil] = useState(
    currentUser?.tehsil || PUNJAB_DISTRICTS['Lahore'][0]
  );
  const matchedProf = currentUser
    ? profiles.find(
        (p) =>
          p.id === currentUser.profile_id ||
          (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase())
      ) ?? null
    : null;
  const savedVerPhone =
    (matchedProf?.phone && !matchedProf.phone.includes('@')
      ? matchedProf.phone
      : currentUser?.phone) || '';
  const savedVerWhatsApp =
    matchedProf?.whatsapp_phone || currentUser?.whatsapp_phone || savedVerPhone;

  const [applyCnic, setApplyCnic] = useState('');
  const [applyPhone, setApplyPhone] = useState(savedVerPhone);
  const [applyWhatsApp, setApplyWhatsApp] = useState(savedVerWhatsApp);
  const [applyPhoto, setApplyPhoto] = useState<string | null>(null);
  const savedVerifierTelegramId =
    (currentUser
      ? profiles.find(
          (p) =>
            p.id === currentUser.profile_id ||
            (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase())
        )?.telegram_chat_id ?? ''
      : '') || '';
  const [applyTelegramId, setApplyTelegramId] = useState(savedVerifierTelegramId);
  const [editingTelegram, setEditingTelegram] = useState(!savedVerifierTelegramId);
  const [applyInviteCode, setApplyInviteCode] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [showTgGuide, setShowTgGuide] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [enteredHandshakePin, setEnteredHandshakePin] = useState('');
  const [recommendation, setRecommendation] =
    useState<VerifierRecommendation>('highly_deserving');
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Match ANY signed-in user against persistent Supabase profiles (never asks to sign in again!)
  const verifierProfile = currentUser
    ? profiles.find(
        (p) =>
          (currentUser.profile_id && p.id === currentUser.profile_id) ||
          (p.auth_user_id && p.auth_user_id === currentUser.id) ||
          (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase()) ||
          p.full_name.toLowerCase() === currentUser.full_name.toLowerCase()
      ) ?? null
    : null;

  const isAccredited = Boolean(verifierProfile?.is_accredited_verifier);
  const hasApplied = Boolean(
    verifierProfile &&
      verifierProfile.verifier_applied &&
      verifierProfile.cnic_number &&
      verifierProfile.photo_url
  );
  const missingCardCredentials = Boolean(
    isAccredited && verifierProfile && (!verifierProfile.photo_url || !verifierProfile.cnic_number)
  );

  // Gate 1: Only ask to Sign In if completely logged out
  if (!currentUser) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card className="p-8 text-center space-y-5 border-emerald-900/15">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-900 text-gold-300 shadow-lg">
            <ClipboardCheck className="h-7 w-7" />
          </div>
          <Badge variant="gold">Google Login + Admin Board Accreditation</Badge>
          <h1 className="text-2xl font-extrabold text-emerald-950">
            Field Verifier Portal (Accredited Volunteers Only)
          </h1>
          <p className="mx-auto max-w-lg text-sm text-slate-600 leading-relaxed">
            Field Verifiers sign in once with <strong>Google</strong> and must be accredited by the
            Amanat Admin Board before accessing confidential household dossiers, GPS locations, or
            their anti-scam Dynamic QR ID Card.
          </p>
          <div className="pt-2">
            <Button variant="primary" size="lg" onClick={onOpenAuth}>
              <ShieldCheck className="h-5 w-5" />
              <span>Continue with Google as Field Verifier</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Gate 2A: Already signed in, hasn't applied as Field Verifier yet -> 1-click apply (NO re-login!)
  if (!isAccredited && !hasApplied) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Card className="p-6 sm:p-8 space-y-6 border-emerald-900/15 shadow-glass-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="space-y-1.5">
              <Badge variant="emerald">Signed in as {currentUser.full_name} ({currentUser.email})</Badge>
              <h1 className="text-2xl font-extrabold text-emerald-950">
                Volunteer Field Verifier Accreditation
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Complete your verified profile below. Your live 60-second anti-scam ID Card unlocks
                immediately upon Board approval.
              </p>
            </div>
            {/* Live Official Verifier ID Card Preview */}
            <div className="shrink-0 w-full sm:w-60 rounded-2xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-950 p-3.5 text-white shadow-md border border-gold-400/35">
              <div className="flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-gold-300">
                <span>Amanat Field ID Preview</span>
                <span>Punjab</span>
              </div>
              <div className="mt-2.5 flex items-center gap-3">
                {applyPhoto ? (
                  <img
                    src={applyPhoto}
                    alt="Portrait preview"
                    className="h-12 w-12 rounded-xl object-cover border-2 border-gold-400 shrink-0"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 border border-white/20 text-gold-200 shrink-0">
                    <User className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-extrabold truncate">{currentUser.full_name}</p>
                  <p className="text-[10px] text-emerald-200 truncate">
                    {applyDistrict} · {applyTehsil}
                  </p>
                  <p className="font-mono text-[9px] text-gold-200/90 mt-0.5">
                    {applyCnic.replace(/\D/g, '').length === 13
                      ? maskCnic(applyCnic)
                      : 'CNIC: 35202-*******-*'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">District *</label>
              <Select
                value={applyDistrict}
                onChange={(e) => {
                  const d = e.target.value;
                  setApplyDistrict(d);
                  setApplyTehsil(PUNJAB_DISTRICTS[d]?.[0] ?? d);
                }}
              >
                {Object.keys(PUNJAB_DISTRICTS).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Tehsil *</label>
              <Select value={applyTehsil} onChange={(e) => setApplyTehsil(e.target.value)}>
                {(PUNJAB_DISTRICTS[applyDistrict] ?? [applyDistrict]).map((th) => (
                  <option key={th} value={th}>
                    {th}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                CNIC Number * (Displayed Masked on ID Card)
              </label>
              <Input
                required
                value={applyCnic}
                onChange={(e) => setApplyCnic(formatCnicInput(e.target.value))}
                placeholder="35202-1234567-1"
                className="font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <SmartWhatsAppPhoneField
                label="Mobile Number (Auto-Checks WhatsApp for Instant Visit Assignments)"
                phone={applyPhone}
                onPhoneChange={setApplyPhone}
                whatsappPhone={applyWhatsApp}
                onWhatsAppPhoneChange={setApplyWhatsApp}
                gatewayConfig={whatsappGateway}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700">
                  Telegram Chat ID (Optional — Instant Visit Assignment Alerts)
                </label>
                <button
                  type="button"
                  onClick={() => setShowTgGuide(true)}
                  className="text-[11px] font-extrabold text-sky-700 hover:underline"
                >
                  How to get Telegram ID?
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Input
                    value={applyTelegramId}
                    disabled={!editingTelegram && Boolean(savedVerifierTelegramId)}
                    onChange={(e) => setApplyTelegramId(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 987654321"
                    className={`font-mono ${
                      !editingTelegram && Boolean(savedVerifierTelegramId)
                        ? 'bg-slate-100 text-slate-600 cursor-not-allowed pr-16'
                        : ''
                    }`}
                  />
                  {!editingTelegram && Boolean(savedVerifierTelegramId) && (
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                      <Lock className="h-2.5 w-2.5" />
                      Saved
                    </span>
                  )}
                </div>
                {Boolean(savedVerifierTelegramId) && (
                  <button
                    type="button"
                    onClick={() => setEditingTelegram((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-900/20 bg-white px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-50 shrink-0"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{editingTelegram ? 'Lock' : 'Edit'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <SmartImageCapture
            label="Official Portrait Photo * (Required for Anti-Scam Verifier ID Card)"
            value={applyPhoto}
            onChange={setApplyPhoto}
            helperText="Take a clear selfie or upload your portrait photo. Families will see this exact Admin-approved photo when scanning your QR at their doorstep."
          />

          {inviteOnly && (
            <div className="rounded-2xl border border-gold-300 bg-amber-50/70 p-4 space-y-2">
              <label className="block text-xs font-extrabold text-amber-950">
                Board Invite Code * (Invite-Only Mode Active)
              </label>
              <Input
                required
                value={applyInviteCode}
                onChange={(e) => setApplyInviteCode(e.target.value.toUpperCase())}
                placeholder="Enter official Board Invite Code (e.g. AMN-2026)"
                className="font-mono font-bold uppercase tracking-wider"
              />
              <p className="text-[11px] text-amber-900/80">
                Ask Master Admin or your District Lead for the active Volunteer Invite Code.
              </p>
            </div>
          )}

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} />

          {applyError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800">
              {applyError}
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={applying}
            onClick={async () => {
              setApplyError(null);
              const digits = applyCnic.replace(/\D/g, '');
              if (digits.length < 13) {
                setApplyError('Please enter a valid 13-digit CNIC number (e.g. 35202-1234567-1).');
                return;
              }
              if (!applyPhone.trim()) {
                setApplyError('Please enter your active mobile number.');
                return;
              }
              if (!applyPhoto) {
                setApplyError('Please take or upload a clear portrait photo for your Official Verifier ID Card.');
                return;
              }
              if (inviteOnly && !applyInviteCode.trim()) {
                setApplyError('Board Invite Code is required while Invite-Only Mode is active.');
                return;
              }
              setApplying(true);
              try {
                await verifyTurnstileToken(turnstileToken, turnstileSiteKey);
                const portraitCheck = await inspectVerifierPortrait(applyPhoto);
                if (!portraitCheck.ok) {
                  setApplyError(
                    portraitCheck.reason ||
                      'Please upload a clear human portrait headshot of your face.'
                  );
                  return;
                }
                await onApplyAsVerifier({
                  district: applyDistrict,
                  tehsil: applyTehsil,
                  cnic_number: applyCnic,
                  phone: applyPhone.trim(),
                  whatsapp_phone: applyWhatsApp.trim() || applyPhone.trim(),
                  photo_url: applyPhoto,
                  telegram_chat_id: applyTelegramId.trim() || null,
                  invite_code: applyInviteCode.trim() || undefined,
                });
              } catch (err) {
                setApplyError(
                  err instanceof Error ? err.message : 'Could not submit verifier application.'
                );
              } finally {
                setApplying(false);
              }
            }}
          >
            <ShieldCheck className="h-5 w-5" />
            <span>{applying ? 'Submitting...' : 'Submit Volunteer Verifier Application'}</span>
          </Button>
        </Card>
        <TelegramGuideModal isOpen={showTgGuide} onClose={() => setShowTgGuide(false)} />
      </div>
    );
  }

  // Gate 2B: Applied, awaiting Admin Board Accreditation
  if (!isAccredited) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card className="p-8 text-center space-y-4 border-gold-300 bg-amber-50/40">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-500 text-white shadow-gold">
            <Clock className="h-7 w-7" />
          </div>
          <Badge variant="gold">Pending Verification Board Approval</Badge>
          <h1 className="text-2xl font-extrabold text-emerald-950">
            Thank You for Volunteering, {currentUser.full_name}!
          </h1>
          <p className="mx-auto max-w-lg text-sm text-slate-700 leading-relaxed">
            Your Field Verifier registration for{' '}
            <strong>
              {verifierProfile?.tehsil || currentUser.tehsil},{' '}
              {verifierProfile?.district || currentUser.district}
            </strong>{' '}
            is saved in Supabase. Your confidential dossier access and live 60-second Dynamic QR ID
            Card will unlock automatically the moment Admin clicks <em>Accredit Verifier</em>.
          </p>
        </Card>
      </div>
    );
  }

  const pendingCases = cases.filter((c) => c.status === 'pending_field_visit');
  const activeCase =
    pendingCases.find((c) => c.id === selectedCaseId) ?? pendingCases[0] ?? null;
  const unsyncedCount = verifications.filter((v) => v.synced === false).length;

  const applicantCoords =
    activeCase?.beneficiary_lat && activeCase?.beneficiary_lng
      ? { lat: activeCase.beneficiary_lat, lng: activeCase.beneficiary_lng }
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !visitNotes.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const distKm =
        verifierCoords && applicantCoords
          ? haversineDistanceKm(verifierCoords, applicantCoords)
          : null;

      const pinMatched = Boolean(
        activeCase.visit_handshake_pin &&
          enteredHandshakePin.trim() === activeCase.visit_handshake_pin.trim()
      );
      await onSubmitVerification({
        case_id: activeCase.id,
        verifier_id: verifierProfile?.id ?? 'prof-ver-1',
        visit_notes: visitNotes,
        recommendation,
        household_members: Number(householdMembers) || 4,
        monthly_income_pkr: Number(monthlyIncome) || 15000,
        evidence_urls: evidencePhoto ? [evidencePhoto] : [],
        gps_tehsil_tag: gpsTag || `${activeCase.district} / ${activeCase.tehsil}`,
        verifier_lat: verifierCoords?.lat ?? null,
        verifier_lng: verifierCoords?.lng ?? null,
        distance_from_applicant_km: distKm,
        handshake_pin_verified: pinMatched,
        isOffline: simulateOffline || !navigator.onLine,
      });
      setVisitNotes('');
      setEvidencePhoto(null);
      setGpsTag('');
      setVerifierCoords(null);
      setEnteredHandshakePin('');
      setSyncMessage(
        simulateOffline
          ? `Saved ${activeCase.case_code} offline in IndexedDB. Tap Sync when signal returns.`
          : `Verified ${activeCase.case_code} with GPS lock and forwarded to Verification Board!`
      );
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not submit field verification. Please check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async () => {
    const count = await onSyncOffline();
    setSimulateOffline(false);
    setSyncMessage(
      count > 0
        ? `Synced ${count} offline inspection report(s) from IndexedDB!`
        : 'All IndexedDB field reports are already synced.'
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      {/* Live Anti-Scam 60-Second Dynamic Field Verifier Digital ID Card */}
      {verifierProfile && <VerifierDynamicIdCard verifier={verifierProfile} />}

      {/* Prompt existing accredited verifiers missing Photo or CNIC to complete their ID Card */}
      {missingCardCredentials && verifierProfile && (
        <Card className="p-5 border-amber-300 bg-amber-50/70 space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-amber-950">
              Complete Your Official Verifier ID Card (Add Portrait Photo &amp; CNIC)
            </h3>
            <p className="text-xs text-amber-900">
              Your profile was accredited before Portrait Photo &amp; CNIC were required. Add them
              now so families see your official face photo and masked CNIC when scanning your QR.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              value={applyCnic}
              onChange={(e) => setApplyCnic(formatCnicInput(e.target.value))}
              placeholder="13-digit CNIC (35202-1234567-1)"
              className="font-mono bg-white"
            />
            <Input
              value={applyPhone}
              onChange={(e) => setApplyPhone(e.target.value)}
              placeholder="Mobile Number (0300-1234567)"
              className="bg-white"
            />
          </div>
          <SmartImageCapture
            label="Official Portrait Photo *"
            value={applyPhoto}
            onChange={setApplyPhoto}
          />
          {applyError && (
            <p className="text-xs font-bold text-rose-700">{applyError}</p>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={applying}
            onClick={async () => {
              setApplyError(null);
              if (applyCnic.replace(/\D/g, '').length < 13 || !applyPhoto) {
                setApplyError('Please enter a valid 13-digit CNIC and upload your portrait photo.');
                return;
              }
              setApplying(true);
              try {
                const portraitCheck = await inspectVerifierPortrait(applyPhoto);
                if (!portraitCheck.ok) {
                  setApplyError(
                    portraitCheck.reason ||
                      'Please upload a clear human portrait headshot of your face.'
                  );
                  return;
                }
                await onApplyAsVerifier({
                  district: verifierProfile.district,
                  tehsil: verifierProfile.tehsil,
                  cnic_number: applyCnic,
                  phone: applyPhone.trim() || verifierProfile.phone,
                  photo_url: applyPhoto,
                });
              } catch (err) {
                setApplyError(
                  err instanceof Error ? err.message : 'Could not update portrait photo.'
                );
              } finally {
                setApplying(false);
              }
            }}
          >
            {applying ? 'Saving...' : 'Save Photo & CNIC to My Official ID Card'}
          </Button>
        </Card>
      )}

      {/* Header Banner */}
      <div className="rounded-3xl bg-emerald-950 p-6 sm:p-8 text-white shadow-glass-lg flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge
              variant="emerald"
              className="bg-emerald-500/20 text-emerald-200 border-emerald-400/30"
            >
              <Database className="h-3.5 w-3.5" />
              {t('verifier.offlineReady')}
            </Badge>
            <Badge
              variant="gold"
              className="bg-gold-500/20 text-gold-200 border-gold-400/30"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Accredited: {verifierProfile?.full_name}
            </Badge>
            <Badge
              variant={simulateOffline ? 'gold' : 'teal'}
              className={
                simulateOffline
                  ? 'bg-gold-500/25 text-gold-200 border-gold-400/40'
                  : 'bg-white/15 text-white border-white/20'
              }
            >
              {simulateOffline ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> Offline Queue Mode
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" /> {t('verifier.onlineMode')}
                </>
              )}
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{t('verifier.title')}</h1>
          <p className="mt-1.5 max-w-xl text-sm text-emerald-100/85">
            {t('verifier.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSimulateOffline((v) => !v)}
            className="bg-white/10 text-white border-white/25 hover:bg-white/20"
          >
            {simulateOffline ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
            {t('verifier.simulateOffline')}
          </Button>
          <Button variant="gold" size="sm" onClick={handleSync}>
            <RefreshCw className="h-4 w-4" />
            {t('verifier.syncNow')} ({unsyncedCount})
          </Button>
        </div>
      </div>

      {syncMessage && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-2.5 text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
          <span>{syncMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Pending Field Visit Queue */}
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-emerald-700" />
            {t('verifier.pendingQueue')} ({pendingCases.length})
          </h2>

          {pendingCases.length === 0 ? (
            <Card className="p-6 text-center text-sm text-slate-600">
              All assigned rural Punjab cases have been inspected!
            </Card>
          ) : (
            pendingCases.map((c) => {
              const isSelected = activeCase?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCaseId(c.id);
                    setGpsTag('');
                    setVerifierCoords(null);
                  }}
                  className={`w-full text-start rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? 'border-emerald-800 bg-emerald-50/90 ring-2 ring-emerald-700/20'
                      : 'border-slate-200 bg-white hover:border-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-extrabold text-emerald-900">
                      {c.case_code}
                    </span>
                    <Badge variant="gold">{formatPKR(c.target_amount_pkr)}</Badge>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-slate-700 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                    {c.district} · {c.tehsil} — {c.vendor_name}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                    {c.anonymized_story_en}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Household Inspection Form with Confidential Dossier + Auto-GPS Lock + Camera/Crop */}
        <Card className="lg:col-span-7 p-6">
          {activeCase ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <span className="font-mono text-xs font-extrabold text-emerald-800">
                    INSPECTING {activeCase.case_code}
                  </span>
                  <h3 className="text-base font-extrabold text-emerald-950">
                    {activeCase.district} · {activeCase.tehsil} ({activeCase.vendor_name})
                  </h3>
                </div>
                <Badge variant="emerald">{t(`categories.${activeCase.category}`)}</Badge>
              </div>

              {/* Confidential Beneficiary Dossier (Visible ONLY to Approved Field Verifier & Admin) */}
              {(activeCase.beneficiary_name ||
                activeCase.beneficiary_phone ||
                activeCase.beneficiary_cnic) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-amber-950">
                      Confidential Household Contact (Verifier-Only)
                    </span>
                    {applicantCoords && (
                      <a
                        href={`https://www.google.com/maps?q=${applicantCoords.lat},${applicantCoords.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-emerald-800 hover:underline"
                      >
                        Navigate to Pin <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-800">
                    {activeCase.beneficiary_name && (
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <User className="h-3.5 w-3.5 text-amber-700" />
                        {activeCase.beneficiary_name}
                      </span>
                    )}
                    {activeCase.beneficiary_phone && (
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Phone className="h-3.5 w-3.5 text-amber-700" />
                        {activeCase.beneficiary_phone}
                      </span>
                    )}
                    {activeCase.beneficiary_cnic && (
                      <span className="inline-flex items-center gap-1 font-mono font-semibold">
                        <CreditCard className="h-3.5 w-3.5 text-amber-700" />
                        {activeCase.beneficiary_cnic}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Two-Way Mutual Handshake 4-Digit Visit PIN (Anti-Fake-Visit Proof) */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    Two-Way Mutual Visit Handshake PIN (Ask Family In Person)
                  </label>
                  {activeCase.visit_handshake_pin &&
                    enteredHandshakePin.trim() === activeCase.visit_handshake_pin.trim() && (
                      <Badge variant="emerald">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mutual Handshake Verified
                      </Badge>
                    )}
                </div>
                <p className="text-[11px] text-slate-600">
                  After showing your live 60s QR ID Card to the family, ask them for their secret
                  4-digit Amanat Visit PIN to prove an in-person mutual handshake.
                </p>
                <Input
                  value={enteredHandshakePin}
                  onChange={(e) =>
                    setEnteredHandshakePin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="Enter 4-digit Visit PIN from Beneficiary (e.g. 4829)"
                  className="font-mono tracking-[0.25em] font-bold"
                  maxLength={4}
                />
              </div>

              {/* 1-Tap Mobile Auto-GPS Lock + Map Pin + Distance Match */}
              <LocationPinPicker
                label="On-Site GPS Verification Lock"
                district={activeCase.district}
                tehsil={activeCase.tehsil}
                locationText={gpsTag}
                coords={verifierCoords}
                onChange={({ locationText: lt, coords: c }) => {
                  setGpsTag(lt);
                  setVerifierCoords(c);
                }}
                compareToCoords={applicantCoords}
                lockMode
                allowEdit
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('verifier.householdMembers')}
                  </label>
                  <Input
                    type="number"
                    min={1}
                    required
                    value={householdMembers}
                    onChange={(e) => setHouseholdMembers(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {t('verifier.monthlyIncome')}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    required
                    value={monthlyIncome}
                    onChange={(e) => setMonthlyIncome(e.target.value)}
                  />
                </div>
              </div>

              {/* 4-Tier Color-Coded Field Verifier Recommendation */}
              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-slate-800">
                  Field Verifier Recommendation * (Color-Coded for Verification Board)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'highly_deserving',
                        label: 'Highly Deserving',
                        ur: 'انتہائی مستحق',
                        dot: 'bg-emerald-500',
                        activeCls: 'border-emerald-700 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-600/25',
                      },
                      {
                        id: 'moderate_need',
                        label: 'Moderate Need',
                        ur: 'متوسط ضرورت',
                        dot: 'bg-sky-500',
                        activeCls: 'border-sky-700 bg-sky-50 text-sky-950 ring-2 ring-sky-600/25',
                      },
                      {
                        id: 'revisit_needed',
                        label: 'Revisit Needed',
                        ur: 'دوبارہ معائنہ',
                        dot: 'bg-amber-500',
                        activeCls: 'border-amber-600 bg-amber-50 text-amber-950 ring-2 ring-amber-500/25',
                      },
                      {
                        id: 'not_eligible',
                        label: 'Not Eligible',
                        ur: 'غیر مستحق',
                        dot: 'bg-rose-500',
                        activeCls: 'border-rose-700 bg-rose-50 text-rose-950 ring-2 ring-rose-600/25',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = recommendation === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRecommendation(opt.id)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                          selected
                            ? opt.activeCls
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${opt.dot}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold truncate">{opt.label}</p>
                            <p dir="rtl" className="text-[10px] opacity-80">
                              {opt.ur}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {t('verifier.visitNotes')}
                </label>
                <Textarea
                  rows={3}
                  required
                  value={visitNotes}
                  onChange={(e) => setVisitNotes(e.target.value)}
                  placeholder="Confirm household living conditions, Zakat eligibility, and authenticity of vendor pro-forma invoice..."
                />
              </div>

              {/* Camera + Upload + Auto-Compress & Crop Evidence */}
              <SmartImageCapture
                label={t('verifier.attachPhotos')}
                value={evidencePhoto}
                onChange={setEvidencePhoto}
              />

              {submitError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-900 leading-relaxed">
                  {submitError}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? 'Saving...' : t('verifier.submitReport')}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">Select a pending case to inspect.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
