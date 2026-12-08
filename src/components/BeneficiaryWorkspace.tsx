import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Gem,
  Stethoscope,
  GraduationCap,
  Wheat,
  Shirt,
  ShieldCheck,
  CheckCircle2,
  Building2,
  MapPin,
  Lock,
  UserPlus,
  QrCode,
  Pencil,
  Loader2,
} from 'lucide-react';
import { BeneficiaryDigitalCard } from './DigitalCards';
import type {
  AuthUserSession,
  CaseCategory,
  FundingType,
  Profile,
  WelfareCase,
  WhatsAppGatewayConfig,
} from '@/types/amanat';
import { PUNJAB_DISTRICTS } from '@/lib/seedData';
import { formatPKR, cn, maskCnic, normalizeCnicDigits } from '@/lib/utils';
import { Badge, Button, Card, Input, Select, Textarea } from './ui/primitives';
import { DualProgressBar } from './DualProgressBar';
import { LocationPinPicker, type GeoCoordinates } from './LocationPinPicker';
import { SmartImageCapture } from './SmartImageCapture';
import { TelegramGuideModal } from './TelegramGuideModal';
import { TurnstileWidget } from './TurnstileWidget';
import { SmartWhatsAppPhoneField } from './SmartWhatsAppPhoneField';
import { verifyTurnstileToken } from '@/lib/receiptForensics';

interface BeneficiaryWorkspaceProps {
  currentUser: AuthUserSession | null;
  turnstileSiteKey?: string;
  whatsappGateway?: WhatsAppGatewayConfig;
  onOpenAuth: () => void;
  onOpenVerifierScanner: () => void;
  cases: WelfareCase[];
  profiles: Profile[];
  onSubmitCase: (payload: {
    category: CaseCategory;
    funding_type: FundingType;
    district: string;
    tehsil: string;
    anonymized_story_en: string;
    anonymized_story_ur: string;
    target_amount_pkr: number;
    vendor_name: string;
    vendor_type: string;
    vendor_invoice_url?: string;
    recipient_email?: string;
    recipient_telegram_id?: string;
    beneficiary_name: string;
    beneficiary_cnic: string;
    beneficiary_phone: string;
    beneficiary_lat: number | null;
    beneficiary_lng: number | null;
    beneficiary_address_note: string;
    beneficiary_account_email: string;
  }) => Promise<WelfareCase>;
}

const CATEGORIES: Array<{ id: CaseCategory; icon: typeof Gem }> = [
  { id: 'daughter_marriage', icon: Gem },
  { id: 'health', icon: Stethoscope },
  { id: 'education', icon: GraduationCap },
  { id: 'ration_food', icon: Wheat },
  { id: 'clothing', icon: Shirt },
];

function formatCnic(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function BeneficiaryWorkspace({
  currentUser,
  turnstileSiteKey = '',
  whatsappGateway,
  onOpenAuth,
  onOpenVerifierScanner,
  cases,
  profiles,
  onSubmitCase,
}: BeneficiaryWorkspaceProps) {
  const { t } = useTranslation();
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<CaseCategory>('health');
  const [fundingType, setFundingType] = useState<FundingType>('zakat_eligible');
  const [district, setDistrict] = useState<string>('Kasur');
  const [tehsil, setTehsil] = useState<string>(PUNJAB_DISTRICTS['Kasur'][0]);

  const savedUserProfile = currentUser
    ? profiles.find(
        (p) =>
          p.id === currentUser.profile_id ||
          (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase())
      ) ?? null
    : null;
  const savedProfilePhone =
    (savedUserProfile?.phone && !savedUserProfile.phone.includes('@')
      ? savedUserProfile.phone
      : currentUser?.phone) || '';
  const savedProfileWhatsApp =
    savedUserProfile?.whatsapp_phone || currentUser?.whatsapp_phone || savedProfilePhone;

  // Strictly Confidential Identity (hidden publicly; visible only to Admin & Approved Field Verifier)
  const [fullName, setFullName] = useState(currentUser?.full_name ?? '');
  const [cnic, setCnic] = useState('');
  const [phone, setPhone] = useState(savedProfilePhone);
  const [whatsappPhone, setWhatsappPhone] = useState(savedProfileWhatsApp);

  useEffect(() => {
    if (savedProfilePhone && !phone) setPhone(savedProfilePhone);
    if (savedProfileWhatsApp && !whatsappPhone) setWhatsappPhone(savedProfileWhatsApp);
  }, [savedProfilePhone, savedProfileWhatsApp]);
  const [locationText, setLocationText] = useState('');
  const [coords, setCoords] = useState<GeoCoordinates | null>(null);

  const [vendorName, setVendorName] = useState('');
  const [vendorType, setVendorType] = useState('Hospital / Pharmacy');
  const [amount, setAmount] = useState('85000');
  const [invoicePhoto, setInvoicePhoto] = useState<string | null>(null);
  const [storyEn, setStoryEn] = useState('');
  const [storyUr, setStoryUr] = useState('');
  const savedProfileTelegramId =
    (currentUser
      ? profiles.find(
          (p) =>
            p.id === currentUser.profile_id ||
            (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase())
        )?.telegram_chat_id ?? ''
      : '') || '';
  const [recipientEmail, setRecipientEmail] = useState(currentUser?.email ?? '');
  const [recipientTelegramId, setRecipientTelegramId] = useState(savedProfileTelegramId);
  const [editingTelegram, setEditingTelegram] = useState(!savedProfileTelegramId);
  const [showTelegramGuide, setShowTelegramGuide] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  useEffect(() => {
    if (savedProfileTelegramId) {
      setRecipientTelegramId(savedProfileTelegramId);
      setEditingTelegram(false);
    }
  }, [savedProfileTelegramId]);
  const [justCreated, setJustCreated] = useState<{
    code: string;
    priorCount: number;
    priorCodes: string | null;
  } | null>(null);
  const [myCaseFilter, setMyCaseFilter] = useState<
    'all' | 'zakat_eligible' | CaseCategory
  >('all');

  // Strict privacy: show ONLY applications belonging to the currently signed-in beneficiary
  const myCases = cases.filter((c) => {
    if (!currentUser) return false;
    const userEmail = currentUser.email.trim().toLowerCase();
    const caseEmail = c.beneficiary_account_email?.trim().toLowerCase() ?? '';
    return (
      (Boolean(caseEmail) && caseEmail === userEmail) ||
      (Boolean(currentUser.profile_id) && c.beneficiary_id === currentUser.profile_id)
    );
  });

  // Option A Governance: Strict 1 active request per CNIC AND per Account Email
  const ACTIVE_CASE_STATUSES = [
    'pending_admin_review',
    'pending_field_visit',
    'field_verified',
    'partial_approved',
    'approved',
    'funded',
  ];
  const enteredCnicDigits = normalizeCnicDigits(cnic);
  const cnicMatches =
    enteredCnicDigits.length === 13
      ? cases.filter((c) => normalizeCnicDigits(c.beneficiary_cnic) === enteredCnicDigits)
      : [];
  const activeAccountCase =
    myCases.find((c) => ACTIVE_CASE_STATUSES.includes(c.status)) ?? null;
  const activeCnicCase =
    cnicMatches.find((c) => ACTIVE_CASE_STATUSES.includes(c.status)) ?? activeAccountCase;
  const priorCompletedCnicCases = cnicMatches.filter(
    (c) => c.status === 'disbursed_to_vendor' || c.status === 'rejected'
  );

  // Any signed-in Google/Email user has instant access (never asks to sign in again!)
  const isBeneficiarySignedIn = Boolean(currentUser);

  const filteredMyCases = myCases.filter((c) => {
    if (myCaseFilter === 'all') return true;
    if (myCaseFilter === 'zakat_eligible') return c.funding_type === 'zakat_eligible';
    return c.category === myCaseFilter;
  });

  const handleDistrictChange = (dist: string) => {
    setDistrict(dist);
    setTehsil(PUNJAB_DISTRICTS[dist]?.[0] ?? dist);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim() || !storyEn.trim() || !fullName.trim() || !phone.trim()) return;
    if (activeCnicCase) {
      setSubmitError(
        `An active request (${activeCnicCase.case_code}) is already open for this CNIC. Only one active request per CNIC is allowed at a time.`
      );
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await verifyTurnstileToken(turnstileToken, turnstileSiteKey);
      const created = await onSubmitCase({
        category,
        funding_type: fundingType,
        district,
        tehsil,
        anonymized_story_en: storyEn,
        anonymized_story_ur: storyUr || storyEn,
        target_amount_pkr: Number(amount) || 50000,
        vendor_name: vendorName,
        vendor_type: vendorType,
        vendor_invoice_url: invoicePhoto ?? undefined,
        recipient_email: recipientEmail.trim() || currentUser?.email || undefined,
        recipient_telegram_id: recipientTelegramId.trim() || undefined,
        beneficiary_name: fullName,
        beneficiary_cnic: cnic,
        beneficiary_phone: phone,
        beneficiary_lat: coords?.lat ?? null,
        beneficiary_lng: coords?.lng ?? null,
        beneficiary_address_note: locationText || `${district} / ${tehsil}`,
        beneficiary_account_email: currentUser?.email ?? recipientEmail.trim(),
      });
      setJustCreated({
        code: created.case_code,
        priorCount: created.prior_application_count ?? 0,
        priorCodes: created.prior_case_codes ?? null,
      });
      setVendorName('');
      setStoryEn('');
      setStoryUr('');
      setInvoicePhoto(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!isBeneficiarySignedIn) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Card className="p-8 text-center space-y-5 border-emerald-900/15">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-900 text-gold-300 shadow-lg">
            <UserPlus className="h-7 w-7" />
          </div>
          <Badge variant="emerald">Instant Sign-Up · Zero-Exposure Privacy</Badge>
          <h1 className="text-2xl font-extrabold text-emerald-950">
            Beneficiary Account Required to Submit Confidential Request
          </h1>
          <p className="mx-auto max-w-lg text-sm text-slate-600 leading-relaxed">
            Signing up takes 5 seconds and requires <strong>no admin approval</strong>. Your
            personal Name, CNIC, Contact Number, and GPS pin remain strictly hidden from the
            public and are shared only with the Verification Board and your assigned Field
            Verifier.
          </p>
          <div className="pt-2">
            <Button variant="primary" size="lg" onClick={onOpenAuth}>
              <ShieldCheck className="h-5 w-5" />
              <span>Sign Up / Continue with Google (Instant Access)</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <div className="rounded-3xl bg-emerald-950 p-6 sm:p-8 text-white shadow-glass-lg flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <Badge
            variant="gold"
            className="mb-2 bg-gold-500/20 text-gold-200 border-gold-400/30"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Signed in as {currentUser!.full_name} ({currentUser!.email}) · 100% Confidential
          </Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{t('beneficiary.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-emerald-100/85">
            {t('beneficiary.subtitle')}
          </p>
        </div>

        <Button
          variant="gold"
          size="md"
          onClick={onOpenVerifierScanner}
          className="shrink-0"
        >
          <QrCode className="h-4 w-4" />
          <span>Verify Visitor (Scan QR)</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Dignified Application Form */}
        <Card className="lg:col-span-7 p-6 space-y-5">
          {justCreated && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2 text-sm font-semibold text-emerald-900">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                <span>
                  Confidential request logged as <strong>{justCreated.code}</strong> and routed to
                  the Verification Board for area Field Verifier assignment.
                </span>
              </div>
              {justCreated.priorCount > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 leading-relaxed">
                  <strong>Repeat Application Notice (Application #{justCreated.priorCount + 1}):</strong>{' '}
                  Our records show prior request(s) under this CNIC ({justCreated.priorCodes}). Your
                  new application has been submitted and our Verification Board is carefully
                  reviewing it alongside other deserving families.
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Modern 3-Step Guided Wizard Progress Bar */}
            <div className="rounded-2xl border border-emerald-900/10 bg-slate-50/90 p-3.5 space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    [1, '1. Identity & WhatsApp'],
                    [2, '2. Aid & Vendor Bill'],
                    [3, '3. GPS Pin & Submit'],
                  ] as const
                ).map(([stepNum, stepLabel]) => {
                  const isActive = wizardStep === stepNum;
                  const isDone = wizardStep > stepNum;
                  return (
                    <button
                      key={stepNum}
                      type="button"
                      onClick={() => setWizardStep(stepNum)}
                      className={cn(
                        'rounded-xl px-2.5 py-2 text-[11px] font-extrabold transition-all text-center',
                        isActive
                          ? 'bg-emerald-900 text-white shadow-sm'
                          : isDone
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-white text-slate-500 border border-slate-200'
                      )}
                    >
                      {isDone ? '✓ ' : ''}
                      {stepLabel}
                    </button>
                  );
                })}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-700 to-gold-500 transition-all duration-300"
                  style={{ width: `${(wizardStep / 3) * 100}%` }}
                />
              </div>
            </div>

            {wizardStep === 1 && (
            <div className="space-y-4">
            {/* Strictly Confidential Identity Section */}
            <div className="rounded-2xl border border-emerald-900/15 bg-emerald-50/50 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-700" />
                  Confidential Personal Identity (Hidden Publicly)
                </p>
                <Badge variant="emerald">Admin &amp; Verifier Only</Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Full Name *
                  </label>
                  <Input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Applicant Full Name"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    CNIC Number *
                  </label>
                  <Input
                    required
                    value={cnic}
                    onChange={(e) => setCnic(formatCnic(e.target.value))}
                    placeholder="35202-1234567-1"
                    className="font-mono"
                  />
                </div>
              </div>

              <SmartWhatsAppPhoneField
                label="Contact Mobile Number (Auto-Checks WhatsApp)"
                phone={phone}
                onPhoneChange={setPhone}
                whatsappPhone={whatsappPhone}
                onWhatsAppPhoneChange={setWhatsappPhone}
                gatewayConfig={whatsappGateway}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {t('beneficiary.district')}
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
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {t('beneficiary.tehsil')}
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

            <div className="flex justify-end pt-1">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => {
                  setSubmitError(null);
                  if (!fullName.trim() || cnic.replace(/\D/g, '').length < 13 || phone.replace(/\D/g, '').length < 10) {
                    setSubmitError('Please enter your Full Name, valid 13-digit CNIC, and Mobile Number before continuing.');
                    return;
                  }
                  setWizardStep(2);
                }}
              >
                Continue to Aid Details →
              </Button>
            </div>
            </div>
            )}

            {wizardStep === 2 && (
            <div className="space-y-4">
            <div>
              <label className="mb-2 block text-xs font-extrabold uppercase tracking-wide text-slate-600">
                {t('beneficiary.selectCategory')}
              </label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {CATEGORIES.map(({ id, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCategory(id)}
                    className={cn(
                      'flex flex-col items-center gap-2 rounded-2xl border p-3 text-center transition-all',
                      category === id
                        ? 'border-emerald-800 bg-emerald-900 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-bold leading-tight">
                      {t(`categories.${id}`)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Zakat / Sadaqah
                </label>
                <Select
                  value={fundingType}
                  onChange={(e) => setFundingType(e.target.value as FundingType)}
                >
                  <option value="zakat_eligible">{t('funding.zakat_eligible')}</option>
                  <option value="sadaqah_general">{t('funding.sadaqah_general')}</option>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {t('beneficiary.amount')}
                </label>
                <Input
                  type="number"
                  min={2000}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {t('beneficiary.vendorType')}
                </label>
                <Input
                  value={vendorType}
                  onChange={(e) => setVendorType(e.target.value)}
                  placeholder="Hospital, School, Ration Store"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                {t('beneficiary.vendorName')}
              </label>
              <Input
                required
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. DHQ Hospital Pharmacy / Al-Noor School"
              />
            </div>

            {/* Camera + Upload + Crop Vendor Pro-Forma Invoice */}
            <SmartImageCapture
              label="Vendor Estimate / Hospital Bill / School Challan Photo (Optional)"
              value={invoicePhoto}
              onChange={setInvoicePhoto}
            />

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                {t('beneficiary.storyEn')}
              </label>
              <Textarea
                rows={3}
                required
                value={storyEn}
                onChange={(e) => setStoryEn(e.target.value)}
                placeholder="Describe household need without including personal names or CNIC..."
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                {t('beneficiary.storyUr')}
              </label>
              <Textarea
                rows={2}
                dir="rtl"
                value={storyUr}
                onChange={(e) => setStoryUr(e.target.value)}
                placeholder="ضرورت کی تفصیل (اختیاری)"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button type="button" variant="outline" size="md" onClick={() => setWizardStep(1)}>
                ← Back
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => {
                  setSubmitError(null);
                  if (!vendorName.trim() || !storyEn.trim()) {
                    setSubmitError('Please enter the Named Vendor and a short description of the need before continuing.');
                    return;
                  }
                  setWizardStep(3);
                }}
              >
                Continue to Location &amp; Submit →
              </Button>
            </div>
            </div>
            )}

            {wizardStep === 3 && (
            <div className="space-y-4">
            {/* Auto-Detect GPS Pin with Edit Option */}
            <LocationPinPicker
              label="Household Location Pin (Auto-Detect or Edit — Hidden Publicly)"
              district={district}
              tehsil={tehsil}
              locationText={locationText}
              coords={coords}
              onChange={({ locationText: lt, coords: c, detectedCity }) => {
                setLocationText(lt);
                setCoords(c);
                if (detectedCity) {
                  const matchedDist = Object.keys(PUNJAB_DISTRICTS).find(
                    (d) =>
                      detectedCity.toLowerCase().includes(d.toLowerCase()) ||
                      d.toLowerCase().includes(detectedCity.toLowerCase())
                  );
                  if (matchedDist && matchedDist !== district) {
                    setDistrict(matchedDist);
                    setTehsil(PUNJAB_DISTRICTS[matchedDist][0]);
                  }
                }
              }}
              allowEdit
            />

            <div className="rounded-2xl border border-emerald-900/10 bg-emerald-50/40 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-emerald-950">
                  Private Step-by-Step Case Updates (Never Shown Publicly)
                </p>
                <button
                  type="button"
                  onClick={() => setShowTelegramGuide(true)}
                  className="text-xs font-extrabold text-sky-700 hover:text-sky-900 underline"
                >
                  How to get Telegram ID?
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="Private Email for milestone alerts"
                />
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Input
                      type="text"
                      value={recipientTelegramId}
                      disabled={!editingTelegram && Boolean(savedProfileTelegramId)}
                      onChange={(e) => setRecipientTelegramId(e.target.value.replace(/\D/g, ''))}
                      placeholder="Private Telegram Chat ID (e.g. 987654321)"
                      className={cn(
                        'font-mono',
                        !editingTelegram &&
                          Boolean(savedProfileTelegramId) &&
                          'bg-slate-100 text-slate-600 cursor-not-allowed pr-16'
                      )}
                    />
                    {!editingTelegram && Boolean(savedProfileTelegramId) && (
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        <Lock className="h-2.5 w-2.5" />
                        Saved
                      </span>
                    )}
                  </div>
                  {Boolean(savedProfileTelegramId) && (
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

            {activeCnicCase && (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-bold text-rose-900 space-y-1">
                <p>
                  Active Request Already Open ({activeCnicCase.case_code} —{' '}
                  {activeCnicCase.status.replace(/_/g, ' ').toUpperCase()})
                </p>
                <p className="font-medium text-rose-800 leading-relaxed">
                  Only one active request per CNIC is permitted at a time so our limited resources
                  can serve other deserving families fairly. You may apply again once your current
                  case is completed.
                </p>
                <p dir="rtl" className="font-medium text-rose-800">
                  اس شناختی کارڈ پر پہلے سے ایک درخواست ({activeCnicCase.case_code}) زیرِ کار ہے۔
                  موجودہ کیس مکمل ہونے کے بعد ہی نئی درخواست دی جا سکتی ہے۔
                </p>
              </div>
            )}

            {!activeCnicCase && priorCompletedCnicCases.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <strong>Repeat Applicant Notice:</strong> This will be{' '}
                <strong>Application #{priorCompletedCnicCases.length + 1}</strong> under this CNIC
                (prior cases: {priorCompletedCnicCases.map((x) => x.case_code).join(', ')}). You may
                submit, and the Verification Board will be notified to review fairly.
              </div>
            )}

            <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} />

            {submitting && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-950 p-4 text-white flex items-center gap-3 shadow-lg">
                <Loader2 className="h-5 w-5 animate-spin text-gold-300 shrink-0" />
                <div>
                  <p className="text-xs font-extrabold text-gold-200">
                    Amanat Shield Is Verifying Your Bill &amp; Securing Your Request...
                  </p>
                  <p dir="rtl" className="text-[11px] text-emerald-200/90 mt-0.5">
                    براہِ کرم انتظار کریں، آپ کی درخواست اور بل کی تصدیق ہو رہی ہے...
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setWizardStep(2)}
                disabled={submitting}
              >
                ← Back
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="flex-1"
                disabled={submitting || Boolean(activeCnicCase)}
              >
                {submitting
                  ? 'Submitting...'
                  : activeCnicCase
                  ? 'Active Request Already Open for This CNIC'
                  : t('beneficiary.submit')}
              </Button>
            </div>
            </div>
            )}

            {submitError && (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-bold text-rose-900">
                {submitError}
              </div>
            )}
          </form>
        </Card>

        {/* Live Application & Payout Tracker */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2.5">
            <h2 className="text-lg font-extrabold text-emerald-950">
              {t('beneficiary.trackerTitle')} ({myCases.length})
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: t('cases.filters.all') },
                  { id: 'zakat_eligible', label: t('cases.filters.zakat_eligible') },
                  { id: 'daughter_marriage', label: t('cases.filters.daughter_marriage') },
                  { id: 'health', label: t('cases.filters.health') },
                  { id: 'education', label: t('cases.filters.education') },
                  { id: 'ration_food', label: t('cases.filters.ration_food') },
                  { id: 'clothing', label: t('cases.filters.clothing') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMyCaseFilter(f.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-[11px] font-bold transition-all border',
                    myCaseFilter === f.id
                      ? 'bg-emerald-900 text-white border-emerald-900 shadow-sm'
                      : 'bg-white text-slate-700 border-emerald-900/15 hover:bg-emerald-50'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredMyCases.length === 0 ? (
            <Card className="p-6 text-center space-y-2 border-dashed border-emerald-900/20">
              <p className="text-sm font-extrabold text-emerald-950">
                {myCases.length === 0
                  ? 'No applications submitted under your account yet'
                  : 'No applications match this category filter'}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {myCases.length === 0
                  ? 'For your privacy, only applications submitted from your signed-in account appear here. Submit the form on the left to track your case live.'
                  : 'Switch to "All" to view all of your submitted requests.'}
              </p>
            </Card>
          ) : (
            filteredMyCases.map((c) => {
              const verifier = profiles.find((p) => p.id === c.assigned_verifier_id);
              return (
                <Card key={c.id} className="p-5 space-y-3.5">
                  <BeneficiaryDigitalCard
                    welfareCase={c}
                    assignedVerifierName={verifier?.full_name}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-extrabold text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-lg">
                      {c.case_code}
                    </span>
                    <Badge
                      variant={
                        c.status === 'approved' || c.status === 'disbursed_to_vendor'
                          ? 'emerald'
                          : c.status === 'rejected'
                          ? 'rose'
                          : 'gold'
                      }
                    >
                      {c.status.replace(/_/g, ' ').toUpperCase()}
                    </Badge>
                  </div>
                  {c.status === 'rejected' && c.rejection_reason && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                      <strong>Board Note:</strong> {c.rejection_reason}
                    </div>
                  )}
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {c.anonymized_story_en}
                  </p>
                  <div className="space-y-1 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                      {c.district} · {c.tehsil}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-emerald-700" />
                      Vendor: <strong>{c.vendor_name}</strong> ({formatPKR(c.target_amount_pkr)})
                    </p>
                    {verifier && (
                      <div className="mt-2 rounded-2xl border border-teal-200 bg-teal-50/70 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-800">
                            Who Is Visiting You (Pre-Visit Safety Card)
                          </span>
                          {c.visit_handshake_pin && (
                            <span className="rounded-lg bg-emerald-900 px-2.5 py-0.5 font-mono text-xs font-extrabold tracking-[0.2em] text-gold-300">
                              PIN: {c.visit_handshake_pin}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          {verifier.photo_url ? (
                            <img
                              src={verifier.photo_url}
                              alt={verifier.full_name}
                              className="h-12 w-12 rounded-xl object-cover border-2 border-teal-600 shrink-0"
                            />
                          ) : (
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-900 text-gold-200 font-black text-sm shrink-0">
                              {verifier.full_name
                                .split(' ')
                                .map((w) => w[0])
                                .join('')
                                .slice(0, 2)
                                .toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 text-[11px] space-y-0.5">
                            <p className="font-extrabold text-emerald-950">{verifier.full_name}</p>
                            <p className="text-slate-600">
                              {verifier.tehsil}, {verifier.district} · CNIC:{' '}
                              <span className="font-mono font-bold text-teal-900">
                                {maskCnic(verifier.cnic_number)}
                              </span>
                            </p>
                          </div>
                        </div>
                        {c.visit_handshake_pin && (
                          <p className="text-[10px] text-teal-900 leading-relaxed">
                            Match face &amp; scan their live 60s QR first, then share your secret
                            4-digit Visit PIN ({c.visit_handshake_pin}). Never pay any cash or fee.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <DualProgressBar
                    target={c.target_amount_pkr}
                    collected={c.raised_amount_pkr}
                    pledged={c.pledged_amount_pkr}
                    compact
                  />
                </Card>
              );
            })
          )}
        </div>
      </div>
      <TelegramGuideModal
        isOpen={showTelegramGuide}
        onClose={() => setShowTelegramGuide(false)}
      />
    </div>
  );
}
