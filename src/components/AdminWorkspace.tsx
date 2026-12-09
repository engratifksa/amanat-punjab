import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PlusCircle,
  Pause,
  Play,
  CheckCircle2,
  ShieldCheck,
  Receipt,
  Sparkles,
  FileCheck2,
  UserCheck,
  Settings,
  LogOut,
  Save,
  Send,
  KeyRound,
  Globe,
  Landmark,
  Share2,
  MapPin,
  Download,
  Trash2,
  AlertTriangle,
  Lock,
  Pencil,
  X,
  Database,
  Upload,
  RefreshCw,
  Video,
  FileSpreadsheet,
  Eye,
  ExternalLink,
  Users,
} from 'lucide-react';
import { VolunteerPostModal } from './VolunteerPostModal';
import { TelegramGuideModal } from './TelegramGuideModal';
import { BoardOfficersTab } from './BoardOfficersTab';
import { BankReconcileModal } from './BankReconcileModal';
import { AdminUniversalSearch } from './AdminUniversalSearch';
import { AdminWhatsAppGatewayCard } from './AdminWhatsAppGatewayCard';
import { AdminUsersDirectoryTab } from './AdminUsersDirectoryTab';
import {
  AdminActionDialogHost,
  adminAlert,
  adminConfirm,
  adminPrompt,
} from './AdminActionDialog';
import {
  parseAndVerifyBackupJson,
  triggerBackupDownload,
  type AmanatBackupBundle,
  type BackupRestorePreview,
  type BackupRestoreResult,
} from '@/lib/backupRestore';
import {
  exportAllCampaignsCsv,
  exportFullAuditLedgerCsv,
  exportSingleCampaignCsv,
} from '@/lib/csvExport';
import type {
  AdminAuditLog,
  AdminOfficer,
  AdminSessionInfo,
  AppDataMode,
  AppSettings,
  CampaignCategory,
  CampaignStatus,
  CaseStatus,
  CrowdfundingCampaign,
  Donation,
  DonationStatus,
  FieldVerification,
  FundingType,
  NotificationRecord,
  OfficerPermissionTier,
  Profile,
  VideoPrivacyMode,
  WelfareCase,
} from '@/types/amanat';
import { PUNJAB_DISTRICTS, makeInvoiceDataUrl } from '@/lib/seedData';
import { formatPKR, cn } from '@/lib/utils';
import { formatShortDeviceTag } from '@/lib/deviceFingerprint';
import { generateSecureOtp, hashAdminPassword, sendTelegramOtp } from '@/lib/adminAuth';
import { Badge, Button, Card, Input, Select, Textarea } from './ui/primitives';
import { DualProgressBar } from './DualProgressBar';

interface AdminWorkspaceProps {
  adminSession: AdminSessionInfo;
  officers: AdminOfficer[];
  auditLogs: AdminAuditLog[];
  campaigns: CrowdfundingCampaign[];
  cases: WelfareCase[];
  verifications?: FieldVerification[];
  donations: Donation[];
  profiles: Profile[];
  notifications: NotificationRecord[];
  settings: AppSettings;
  onCreateCampaign: (payload: {
    title_en: string;
    title_ur: string;
    summary_en: string;
    summary_ur: string;
    category: CampaignCategory;
    funding_type: FundingType;
    district: string;
    target_amount_pkr: number;
    vendor_name: string;
    deadline_date: string;
  }) => Promise<CrowdfundingCampaign>;
  onUpdateCampaignStatus: (id: string, status: CampaignStatus) => Promise<void>;
  onUpdateCampaignVideo: (
    id: string,
    payload: {
      video_enabled: boolean;
      video_url: string | null;
      video_privacy_mode: VideoPrivacyMode;
    }
  ) => Promise<void>;
  onUpdateCaseVideo: (
    id: string,
    payload: {
      video_enabled: boolean;
      video_url: string | null;
      video_privacy_mode: VideoPrivacyMode;
    }
  ) => Promise<void>;
  onConfirmDonation: (donationId: string) => Promise<void>;
  onUpdateDonationStatus: (
    donationId: string,
    status: DonationStatus,
    rejectionReason?: string,
    partialApprovedBy?: string | null
  ) => Promise<void>;
  onUpdateDonationAmount: (donationId: string, newAmountPkr: number) => Promise<void>;
  onApproveCase: (caseId: string) => Promise<void>;
  onUpdateCaseDetails: (
    caseId: string,
    patch: {
      target_amount_pkr?: number;
      vendor_name?: string;
      anonymized_story_en?: string;
    }
  ) => Promise<void>;
  onUpdateCaseStatus: (
    caseId: string,
    status: CaseStatus,
    rejectionReason?: string,
    partialApprovedBy?: string | null
  ) => Promise<void>;
  onCreateOfficer: (payload: {
    full_name: string;
    cnic_number: string;
    phone: string;
    whatsapp_phone?: string | null;
    email: string;
    username: string;
    password: string;
    permission_tier: OfficerPermissionTier;
    district_scope: string;
    max_approval_pkr: number | null;
    telegram_chat_id?: string | null;
  }) => Promise<AdminOfficer>;
  onUpdateOfficer: (
    id: string,
    patch: Partial<
      Pick<
        AdminOfficer,
        'is_active' | 'permission_tier' | 'district_scope' | 'max_approval_pkr' | 'telegram_chat_id' | 'whatsapp_phone'
      >
    >,
    auditDetails: string
  ) => Promise<void>;
  onResetOfficerPassword: (id: string, newPassword: string) => Promise<void>;
  onDeleteOfficer: (id: string, officerLabel: string) => Promise<void>;
  onLogAudit: (entry: {
    actor_name: string;
    actor_role: 'master_admin' | 'officer_partial' | 'officer_full';
    action: string;
    target_code: string;
    details?: string;
  }) => Promise<void>;
  onClearAuditLogs: () => Promise<void>;
  onAssignVerifier: (caseId: string, verifierId: string) => Promise<void>;
  onToggleVerifier: (profileId: string, accredited: boolean) => Promise<void>;
  onResetVerifierDevice: (profileId: string) => Promise<void>;
  onUploadCampaignReceipt: (id: string, receiptUrl: string) => Promise<void>;
  onUploadCaseReceipt: (id: string, receiptUrl: string) => Promise<void>;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onSendTestNotification: () => Promise<void>;
  onDeleteCampaign: (id: string) => Promise<void>;
  onDeleteCase: (id: string) => Promise<void>;
  onDeleteDonation: (id: string) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onToggleProfileFreeze: (id: string, frozen: boolean, reason?: string) => Promise<void>;
  onFlushDummyData: () => Promise<void>;
  onSetAppMode: (mode: AppDataMode) => Promise<void>;
  onReseedTrainingData: () => Promise<void>;
  onExportRealBackup: () => Promise<AmanatBackupBundle>;
  onPreviewBackupRestore: (bundle: AmanatBackupBundle) => Promise<BackupRestorePreview>;
  onRestoreRealBackup: (bundle: AmanatBackupBundle) => Promise<BackupRestoreResult>;
  onLogoutAdmin: () => void;
}

export function AdminWorkspace({
  adminSession,
  officers,
  auditLogs,
  campaigns,
  cases,
  verifications = [],
  donations,
  profiles,
  notifications,
  settings,
  onCreateCampaign,
  onUpdateCampaignStatus,
  onUpdateCampaignVideo,
  onUpdateCaseVideo,
  onConfirmDonation,
  onUpdateDonationStatus,
  onUpdateDonationAmount,
  onApproveCase,
  onUpdateCaseDetails,
  onUpdateCaseStatus,
  onCreateOfficer,
  onUpdateOfficer,
  onResetOfficerPassword,
  onDeleteOfficer,
  onLogAudit,
  onClearAuditLogs,
  onAssignVerifier,
  onToggleVerifier,
  onResetVerifierDevice,
  onUploadCampaignReceipt,
  onUploadCaseReceipt,
  onSaveSettings,
  onSendTestNotification,
  onDeleteCampaign,
  onDeleteCase,
  onDeleteDonation,
  onDeleteProfile,
  onToggleProfileFreeze,
  onFlushDummyData,
  onSetAppMode,
  onReseedTrainingData,
  onExportRealBackup,
  onPreviewBackupRestore,
  onRestoreRealBackup,
  onLogoutAdmin,
}: AdminWorkspaceProps) {
  const { t } = useTranslation();
  const isMasterAdmin = adminSession.role === 'master_admin';
  const activeOfficer = adminSession.officer ?? null;
  const isFullApprover = isMasterAdmin || activeOfficer?.permission_tier === 'full_approve';
  const canViewVerifiers = isMasterAdmin || activeOfficer?.permission_tier === 'full_approve';
  const canManageVerifiers = isMasterAdmin;
  const canDelete = isMasterAdmin;
  const actorRole: 'master_admin' | 'officer_partial' | 'officer_full' = isMasterAdmin
    ? 'master_admin'
    : activeOfficer?.permission_tier === 'full_approve'
    ? 'officer_full'
    : 'officer_partial';

  const exceedsOfficerCap = (amountPkr: number) =>
    !isMasterAdmin &&
    activeOfficer?.permission_tier === 'full_approve' &&
    Boolean(activeOfficer.max_approval_pkr) &&
    amountPkr > (activeOfficer.max_approval_pkr ?? Infinity);

  const [tab, setTab] = useState<'crowdfunding' | 'audit' | 'users' | 'officers' | 'settings'>(
    isMasterAdmin ? 'crowdfunding' : 'audit'
  );
  const [donationFilter, setDonationFilter] = useState<'all' | 'quarantined' | DonationStatus>('all');
  const [showBankReconcile, setShowBankReconcile] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{
    title: string;
    subtitle?: string;
    url: string;
  } | null>(null);
  const [videoEditorTarget, setVideoEditorTarget] = useState<{
    type: 'campaign' | 'case';
    id: string;
    code: string;
    video_enabled: boolean;
    video_url: string;
    video_privacy_mode: VideoPrivacyMode;
  } | null>(null);
  const [savingVideo, setSavingVideo] = useState(false);

  useEffect(() => {
    if (!isMasterAdmin && tab !== 'audit') {
      setTab('audit');
    }
  }, [isMasterAdmin, tab]);

  // New Campaign form state
  const [titleEn, setTitleEn] = useState('');
  const [titleUr, setTitleUr] = useState('');
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryUr, setSummaryUr] = useState('');
  const [category, setCategory] = useState<CampaignCategory>('daughter_marriage');
  const [fundingType, setFundingType] = useState<FundingType>('zakat_eligible');
  const [district, setDistrict] = useState('Multan');
  const [targetPkr, setTargetPkr] = useState('500000');
  const [vendorName, setVendorName] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('2026-12-30');
  const [creating, setCreating] = useState(false);

  // Settings form state
  const [draftSettings, setDraftSettings] = useState<AppSettings>(settings);
  const [newPassword, setNewPassword] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [unlockedSections, setUnlockedSections] = useState<{
    social: boolean;
    telegram: boolean;
    escrow: boolean;
    gateway: boolean;
    password: boolean;
  }>({
    social: false,
    telegram: false,
    escrow: false,
    gateway: false,
    password: false,
  });

  const anySectionUnlocked = Object.values(unlockedSections).some(Boolean);

  const unlockSection = (key: keyof typeof unlockedSections) => {
    setUnlockedSections((prev) => ({ ...prev, [key]: true }));
  };

  const cancelSection = (key: keyof typeof unlockedSections) => {
    setDraftSettings((prev) => {
      if (key === 'social') return { ...prev, social_links: settings.social_links };
      if (key === 'telegram') return { ...prev, telegram_config: settings.telegram_config };
      if (key === 'escrow') return { ...prev, escrow_accounts: settings.escrow_accounts };
      if (key === 'gateway') return { ...prev, email_gateway: settings.email_gateway };
      return prev;
    });
    if (key === 'password') setNewPassword('');
    setUnlockedSections((prev) => ({ ...prev, [key]: false }));
  };

  const saveSection = async (key: keyof typeof unlockedSections) => {
    if (key === 'escrow') {
      const ok = await adminConfirm(
        'Confirm updating live Direct Escrow Payment Accounts (Raast, JazzCash, EasyPaisa, IBAN, SWIFT)? These numbers will immediately appear to donors.',
        { title: 'Update Live Escrow Accounts', confirmLabel: 'Yes, Update Accounts', variant: 'warning' }
      );
      if (!ok) return;
    }
    setSavingSettings(true);
    try {
      let nextHash = draftSettings.admin_password_hash;
      if (key === 'password' && newPassword.trim().length >= 6) {
        nextHash = await hashAdminPassword(newPassword.trim());
      }
      await onSaveSettings({
        ...draftSettings,
        admin_password_hash: nextHash,
      });
      if (key === 'password') setNewPassword('');
      setUnlockedSections((prev) => ({ ...prev, [key]: false }));
      setNotice('Saved changes to Supabase and re-locked section for safety.');
    } finally {
      setSavingSettings(false);
    }
  };
  const [volunteerPostCase, setVolunteerPostCase] = useState<WelfareCase | null>(null);
  const [showTelegramGuide, setShowTelegramGuide] = useState(false);
  const [flushConfirmText, setFlushConfirmText] = useState('');
  const [flushing, setFlushing] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [reseeding, setReseeding] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [pendingRestoreBundle, setPendingRestoreBundle] = useState<AmanatBackupBundle | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupRestorePreview | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState('');
  const [restoring, setRestoring] = useState(false);

  const activeDataMode: AppDataMode = settings.app_mode === 'training' ? 'training' : 'real';

  const handleDownloadBackup = async () => {
    setBackingUp(true);
    try {
      const bundle = await onExportRealBackup();
      triggerBackupDownload(bundle);
      setNotice(
        `Downloaded SHA-256 verified Real Data Backup (${bundle.counts.crowdfunding_campaigns} campaigns, ${bundle.counts.cases} cases, ${bundle.counts.donations} donations, ${bundle.counts.profiles} profiles).`
      );
    } finally {
      setBackingUp(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setPendingRestoreBundle(null);
    setRestorePreview(null);
    setRestoreConfirmText('');
    try {
      const text = await file.text();
      const { bundle } = await parseAndVerifyBackupJson(text);
      const preview = await onPreviewBackupRestore(bundle);
      setPendingRestoreBundle(bundle);
      setRestorePreview(preview);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Failed to parse backup file.');
    }
  };

  const handleExecuteRestore = async () => {
    if (!pendingRestoreBundle || restoreConfirmText.trim() !== 'RESTORE LIVE DATA') return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const res = await onRestoreRealBackup(pendingRestoreBundle);
      setPendingRestoreBundle(null);
      setRestorePreview(null);
      setRestoreConfirmText('');
      setNotice(
        `Zero-Duplicate Restore complete! Synced ${res.restoredCounts.crowdfunding_campaigns} campaigns, ${res.restoredCounts.cases} cases, ${res.restoredCounts.donations} donations, and ${res.restoredCounts.profiles} profiles.`
      );
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  // District scoping for Board Officers (All Punjab for Master Admin or district_scope === 'all')
  const scopedCases =
    activeOfficer && activeOfficer.district_scope !== 'all'
      ? cases.filter(
          (c) => c.district.toLowerCase() === activeOfficer.district_scope.toLowerCase()
        )
      : cases;

  const scopedDonations =
    activeOfficer && activeOfficer.district_scope !== 'all'
      ? donations.filter((d) => {
          const cs = cases.find((c) => c.id === d.case_id);
          const camp = campaigns.find((c) => c.id === d.campaign_id);
          return (
            cs?.district.toLowerCase() === activeOfficer.district_scope.toLowerCase() ||
            camp?.district.toLowerCase() === activeOfficer.district_scope.toLowerCase()
          );
        })
      : donations;

  const pendingDonations = scopedDonations.filter(
    (d) => d.status === 'pledged_pending_verify' || d.status === 'partial_approved'
  );
  const incomingTriageCases = scopedCases.filter((c) => c.status === 'pending_admin_review');
  const fieldVerifiedCases = scopedCases.filter(
    (c) => c.status === 'field_verified' || c.status === 'partial_approved'
  );
  const verifiers = profiles.filter((p) => p.role === 'verifier');
  const accreditedVerifiers = verifiers.filter((v) => v.is_accredited_verifier);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim() || !vendorName.trim()) return;
    setCreating(true);
    try {
      const created = await onCreateCampaign({
        title_en: titleEn,
        title_ur: titleUr || titleEn,
        summary_en:
          summaryEn ||
          `Direct vendor escrow crowdfunding drive in ${district}, Punjab settled strictly via ${vendorName}.`,
        summary_ur: summaryUr || summaryEn || titleUr || titleEn,
        category,
        funding_type: fundingType,
        district,
        target_amount_pkr: Number(targetPkr) || 300000,
        vendor_name: vendorName,
        deadline_date: deadlineDate,
      });
      setTitleEn('');
      setTitleUr('');
      setSummaryEn('');
      setSummaryUr('');
      setVendorName('');
      setNotice(
        `Published live crowdfunding drive ${created.campaign_code}: "${created.title_en}"!`
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSaveAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      let nextHash = draftSettings.admin_password_hash;
      if (newPassword.trim().length >= 6) {
        nextHash = await hashAdminPassword(newPassword.trim());
      }
      await onSaveSettings({
        ...draftSettings,
        admin_password_hash: nextHash,
      });
      setNewPassword('');
      setUnlockedSections({
        social: false,
        telegram: false,
        escrow: false,
        gateway: false,
        password: false,
      });
      setNotice(
        'Saved Social Media Links, Escrow Payment Accounts & Telegram 2FA Settings! All sections re-locked.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    try {
      const sampleCode = generateSecureOtp();
      const res = await sendTelegramOtp(
        sampleCode,
        draftSettings.telegram_config,
        `✅ *Amanat Telegram 2FA Test*\n\nConnection verified! Sample OTP: \`${sampleCode}\``,
        true
      );
      if (res.sentVia === 'telegram' && !res.error) {
        setNotice('Test Telegram OTP sent successfully! Check your Telegram chat.');
      } else {
        setNotice(
          res.error ??
            'Enter both Telegram Bot Token (@BotFather) and Admin Chat ID (@userinfobot) to send a live Telegram test.'
        );
      }
    } finally {
      setTestingTelegram(false);
    }
  };

  const getDonationTargetLabel = (d: Donation) => {
    if (d.campaign_id) {
      const camp = campaigns.find((c) => c.id === d.campaign_id);
      return camp ? `${camp.campaign_code} · ${camp.title_en}` : 'Campaign';
    }
    const c = cases.find((x) => x.id === d.case_id);
    return c ? `${c.case_code} · ${c.district}` : 'Case';
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      {/* Header */}
      <div className="rounded-3xl bg-emerald-950 p-6 sm:p-8 text-white shadow-glass-lg flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge
              variant="gold"
              className="bg-gold-500/20 text-gold-200 border-gold-400/30"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isMasterAdmin
                ? '2FA Verified Master Admin'
                : `Board Officer: ${adminSession.actorName} (${
                    isFullApprover ? 'Tier 2: Full Approver' : 'Tier 1: Partial Approver'
                  })`}
            </Badge>
            <button
              type="button"
              onClick={onLogoutAdmin}
              className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-rose-100 hover:bg-rose-500/35 transition"
            >
              <LogOut className="h-3 w-3" />
              Lock / Sign Out
            </button>

            {/* 2-Stage Mode Switch: Master Admin ONLY */}
            {isMasterAdmin && (
            <div
              className="inline-flex items-center rounded-full bg-black/30 p-0.5 border border-white/15"
              role="group"
              aria-label="Data Mode Switch"
            >
              <button
                type="button"
                disabled={switchingMode}
                onClick={async () => {
                  if (activeDataMode === 'real') return;
                  setSwitchingMode(true);
                  try {
                    await onSetAppMode('real');
                    setNotice('Switched to LIVE (Real Data) Mode — dummy training data hidden.');
                  } finally {
                    setSwitchingMode(false);
                  }
                }}
                className={cn(
                  'rounded-full px-3 py-1 text-[11px] font-extrabold transition-all',
                  activeDataMode === 'real'
                    ? 'bg-emerald-500 text-white shadow'
                    : 'text-emerald-200 hover:text-white'
                )}
              >
                LIVE (Real)
              </button>
              <button
                type="button"
                disabled={switchingMode}
                onClick={async () => {
                  if (activeDataMode === 'training') return;
                  setSwitchingMode(true);
                  try {
                    await onSetAppMode('training');
                    setNotice(
                      'Switched to TRAINING (Dummy Mode) — real live data is safely isolated.'
                    );
                  } finally {
                    setSwitchingMode(false);
                  }
                }}
                className={cn(
                  'rounded-full px-3 py-1 text-[11px] font-extrabold transition-all',
                  activeDataMode === 'training'
                    ? 'bg-amber-400 text-emerald-950 shadow'
                    : 'text-emerald-200 hover:text-white'
                )}
              >
                TRAINING (Dummy)
              </button>
            </div>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{t('admin.title')}</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-emerald-100/85">
            {t('admin.subtitle')}
          </p>
        </div>

        {/* Admin Sub-tabs */}
        <div className="flex flex-wrap rounded-2xl bg-white/10 p-1.5 border border-white/15 gap-1">
          {isMasterAdmin && (
            <button
              type="button"
              onClick={() => setTab('crowdfunding')}
              className={cn(
                'rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all',
                tab === 'crowdfunding'
                  ? 'bg-gold-500 text-white shadow-gold'
                  : 'text-emerald-100 hover:bg-white/10'
              )}
            >
              Crowdfunding Drives ({campaigns.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={cn(
              'rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all',
              tab === 'audit'
                ? 'bg-gold-500 text-white shadow-gold'
                : 'text-emerald-100 hover:bg-white/10'
            )}
          >
            Individual Cases &amp; Donations ({scopedCases.length} / {scopedDonations.length})
          </button>
          {isMasterAdmin && (
            <button
              type="button"
              onClick={() => setTab('users')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all',
                tab === 'users'
                  ? 'bg-gold-500 text-white shadow-gold'
                  : 'text-emerald-100 hover:bg-white/10'
              )}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Users &amp; Subscribers ({profiles.length})</span>
            </button>
          )}
          {isMasterAdmin && (
            <button
              type="button"
              onClick={() => setTab('officers')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all',
                tab === 'officers'
                  ? 'bg-gold-500 text-white shadow-gold'
                  : 'text-emerald-100 hover:bg-white/10'
              )}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Officers &amp; Audit ({officers.length})</span>
            </button>
          )}
          {isMasterAdmin && (
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all',
                tab === 'settings'
                  ? 'bg-gold-500 text-white shadow-gold'
                  : 'text-emerald-100 hover:bg-white/10'
              )}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{t('admin.tabSettings')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Universal Admin Board Search Bar (Respects RBAC Scope) */}
      <AdminUniversalSearch
        isMasterAdmin={isMasterAdmin}
        canViewVerifiers={canViewVerifiers}
        campaigns={campaigns}
        cases={scopedCases}
        donations={scopedDonations}
        verifications={verifications}
        verifiers={verifiers}
        officers={officers}
        auditLogs={auditLogs}
        onJumpToTab={(targetTab) => setTab(targetTab)}
      />

      {notice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3 text-sm font-semibold text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-bold text-emerald-700 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {tab === 'crowdfunding' && isMasterAdmin ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Create New Crowdfunding Drive Form */}
          <Card className="lg:col-span-5 p-6 space-y-4">
            <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
              <PlusCircle className="h-5 w-5 text-gold-600" />
              {t('admin.createDrive')}
            </h2>

            <form onSubmit={handleCreateCampaign} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Campaign Title (English)
                </label>
                <Input
                  required
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="e.g. Multan Winter Blanket & Ration Drive"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Campaign Title (اردو)
                </label>
                <Input
                  dir="rtl"
                  value={titleUr}
                  onChange={(e) => setTitleUr(e.target.value)}
                  placeholder="ملتان سردیوں کے کمبل اور راشن مہم"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Category
                  </label>
                  <Select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CampaignCategory)}
                  >
                    <option value="daughter_marriage">Daughter's Marriage</option>
                    <option value="health">Health & Medical</option>
                    <option value="education">Education</option>
                    <option value="ration_food">Food / Ration</option>
                    <option value="emergency_relief">Emergency Relief</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Funding Type
                  </label>
                  <Select
                    value={fundingType}
                    onChange={(e) => setFundingType(e.target.value as FundingType)}
                  >
                    <option value="zakat_eligible">Zakat Eligible</option>
                    <option value="sadaqah_general">Sadaqah / General</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    District
                  </label>
                  <Select value={district} onChange={(e) => setDistrict(e.target.value)}>
                    {Object.keys(PUNJAB_DISTRICTS).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Target (PKR)
                  </label>
                  <Input
                    type="number"
                    min={10000}
                    required
                    value={targetPkr}
                    onChange={(e) => setTargetPkr(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Deadline
                  </label>
                  <Input
                    type="date"
                    required
                    value={deadlineDate}
                    onChange={(e) => setDeadlineDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Named Escrow Vendor (Hospital / Depot / Store)
                </label>
                <Input
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Nishtar Hospital Charity Pharmacy, Multan"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Summary (English)
                </label>
                <Textarea
                  rows={2}
                  value={summaryEn}
                  onChange={(e) => setSummaryEn(e.target.value)}
                  placeholder="Brief scope of verified vendor disbursement..."
                />
              </div>

              <Button
                type="submit"
                variant="gold"
                size="lg"
                className="w-full"
                disabled={creating}
              >
                <Sparkles className="h-4 w-4" />
                <span>{creating ? 'Publishing...' : t('admin.publishDrive')}</span>
              </Button>
            </form>
          </Card>

          {/* Live Simultaneous Campaigns Monitor */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-emerald-950">
                All Crowdfunding Drives ({campaigns.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => exportAllCampaignsCsv(campaigns)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export All Campaigns CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => exportFullAuditLedgerCsv(campaigns, cases, donations)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Full Audit CSV
                </Button>
              </div>
            </div>
            {campaigns.map((camp) => (
              <Card key={camp.id} className="p-5 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded">
                        {camp.campaign_code}
                      </span>
                      <Badge
                        variant={
                          camp.status === 'active'
                            ? 'emerald'
                            : camp.status === 'paused'
                            ? 'rose'
                            : 'gold'
                        }
                      >
                        {camp.status.replace(/_/g, ' ').toUpperCase()}
                      </Badge>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-extrabold',
                          camp.status === 'active' ||
                            camp.status === 'fully_funded' ||
                            camp.status === 'disbursed_to_vendor'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        )}
                      >
                        {camp.status === 'active' ||
                        camp.status === 'fully_funded' ||
                        camp.status === 'disbursed_to_vendor'
                          ? 'LIVE ON LANDING PAGE (COLLECTIVE DRIVES)'
                          : 'HIDDEN FROM LANDING PAGE'}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-extrabold text-emerald-950">
                      {camp.title_en}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {camp.district} · Vendor: <strong>{camp.vendor_name}</strong> ·{' '}
                      {camp.donor_count} donors
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {camp.status === 'active' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onUpdateCampaignStatus(camp.id, 'paused')}
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </Button>
                    )}
                    <Button
                      variant={camp.video_enabled && camp.video_url ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setVideoEditorTarget({
                          type: 'campaign',
                          id: camp.id,
                          code: camp.campaign_code,
                          video_enabled: Boolean(camp.video_enabled),
                          video_url: camp.video_url ?? '',
                          video_privacy_mode: camp.video_privacy_mode ?? 'identity_protected',
                        })
                      }
                      title="Configure Verified Ground Video (ON/OFF)"
                    >
                      <Video className="h-3.5 w-3.5" />
                      {camp.video_enabled && camp.video_url ? 'Video: ON' : 'Video: OFF'}
                    </Button>
                    {camp.status === 'paused' && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => onUpdateCampaignStatus(camp.id, 'active')}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </Button>
                    )}
                    {camp.status !== 'disbursed_to_vendor' &&
                      camp.collected_amount_pkr > 0 && (
                        <Button
                          variant="gold"
                          size="sm"
                          onClick={async () => {
                            const rcpt = makeInvoiceDataUrl(
                              `Paid Disbursement — ${camp.title_en}`,
                              camp.vendor_name,
                              camp.collected_amount_pkr,
                              `RCPT-${camp.campaign_code}`,
                              true
                            );
                            await onUploadCampaignReceipt(camp.id, rcpt);
                            setNotice(`Uploaded Paid Vendor Receipt for ${camp.campaign_code}!`);
                          }}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          {t('admin.uploadPaidReceipt')}
                        </Button>
                      )}
                    {camp.vendor_invoice_url && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPreviewAttachment({
                            title: `Vendor Quotation — ${camp.campaign_code}`,
                            subtitle: `${camp.vendor_name} · Target ${formatPKR(camp.target_amount_pkr)}`,
                            url: camp.vendor_invoice_url,
                          })
                        }
                      >
                        <Eye className="h-3.5 w-3.5 text-emerald-700" />
                        Quotation
                      </Button>
                    )}
                    {camp.disbursement_receipt_url && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-emerald-300 text-emerald-900"
                        onClick={() =>
                          setPreviewAttachment({
                            title: `Paid Vendor Receipt — ${camp.campaign_code}`,
                            subtitle: `${camp.vendor_name} · Collected ${formatPKR(camp.collected_amount_pkr)}`,
                            url: camp.disbursement_receipt_url!,
                          })
                        }
                      >
                        <Receipt className="h-3.5 w-3.5 text-emerald-700" />
                        Paid Slip
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => exportSingleCampaignCsv(camp, donations)}
                      title="Download CSV report for this campaign"
                    >
                      <Download className="h-3.5 w-3.5" />
                      CSV
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={async () => {
                        if (!(await adminConfirm(`Delete campaign ${camp.campaign_code}?`))) return;
                        await onDeleteCampaign(camp.id);
                        setNotice(`Deleted campaign ${camp.campaign_code} from database.`);
                      }}
                      title="Delete Campaign"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <DualProgressBar
                  target={camp.target_amount_pkr}
                  collected={camp.collected_amount_pkr}
                  pledged={camp.pledged_amount_pkr}
                />
              </Card>
            ))}
          </div>
        </div>
      ) : tab === 'audit' ? (
        /* Case & Payment Audit Tab */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7 p-6 space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
                  <FileCheck2 className="h-5 w-5 text-gold-600" />
                  Donor Contributions Ledger ({scopedDonations.length})
                </h2>
                <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                  {pendingDonations.length} Pending / Partial
                </span>
                {isFullApprover && (
                  <Button
                    type="button"
                    variant="gold"
                    size="sm"
                    onClick={() => setShowBankReconcile(true)}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>Bank / SMS Auto-Reconciler</span>
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${scopedDonations.length})` },
                    {
                      id: 'pledged_pending_verify',
                      label: `Pledged (${scopedDonations.filter((d) => d.status === 'pledged_pending_verify').length})`,
                    },
                    {
                      id: 'partial_approved',
                      label: `Partial Approved (${scopedDonations.filter((d) => d.status === 'partial_approved').length})`,
                    },
                    {
                      id: 'confirmed',
                      label: `Confirmed (${scopedDonations.filter((d) => d.status === 'confirmed').length})`,
                    },
                    {
                      id: 'rejected',
                      label: `Rejected (${scopedDonations.filter((d) => d.status === 'rejected').length})`,
                    },
                    {
                      id: 'paid_to_vendor',
                      label: `Paid (${scopedDonations.filter((d) => d.status === 'paid_to_vendor').length})`,
                    },
                    {
                      id: 'quarantined',
                      label: `Quarantined (${scopedDonations.filter((d) => d.receipt_ai_verdict === 'quarantined').length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDonationFilter(f.id)}
                    className={cn(
                      'rounded-full px-3 py-1 text-[11px] font-bold border transition-all',
                      donationFilter === f.id
                        ? f.id === 'quarantined'
                          ? 'bg-rose-800 text-white border-rose-800'
                          : 'bg-emerald-900 text-white border-emerald-900'
                        : f.id === 'quarantined'
                        ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {scopedDonations.filter((d) =>
              donationFilter === 'all'
                ? true
                : donationFilter === 'quarantined'
                ? d.receipt_ai_verdict === 'quarantined'
                : d.status === donationFilter
            ).length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
                No donor contributions match this status filter.
              </p>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {scopedDonations
                  .filter((d) =>
                    donationFilter === 'all'
                      ? true
                      : donationFilter === 'quarantined'
                      ? d.receipt_ai_verdict === 'quarantined'
                      : d.status === donationFilter
                  )
                  .map((d) => {
                    const overCap = exceedsOfficerCap(d.amount_pkr);
                    return (
                    <div
                      key={d.id}
                      className={cn(
                        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border p-4',
                        d.status === 'pledged_pending_verify' || d.status === 'partial_approved'
                          ? 'border-gold-200 bg-gold-50/40'
                          : d.status === 'rejected'
                          ? 'border-rose-200 bg-rose-50/40'
                          : 'border-emerald-200 bg-emerald-50/30'
                      )}
                    >
                      <div className="space-y-1 text-xs min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-emerald-950 text-sm">
                            {formatPKR(d.amount_pkr)}
                          </span>
                          <Badge
                            variant={
                              d.status === 'confirmed' || d.status === 'paid_to_vendor'
                                ? 'emerald'
                                : d.status === 'rejected'
                                ? 'rose'
                                : 'gold'
                            }
                          >
                            {d.status.replace(/_/g, ' ').toUpperCase()}
                          </Badge>
                          <span className="font-mono font-bold text-slate-700">
                            {d.payment_channel.toUpperCase()} · {d.transaction_ref}
                          </span>
                          {typeof d.receipt_trust_score === 'number' && (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold border',
                                d.receipt_ai_verdict === 'high_trust'
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : d.receipt_ai_verdict === 'quarantined'
                                  ? 'bg-rose-100 text-rose-900 border-rose-300'
                                  : 'bg-amber-100 text-amber-900 border-amber-300'
                              )}
                              title={d.receipt_ai_summary || 'Amanat Shield Receipt Trust Score'}
                            >
                              {d.receipt_ai_verdict === 'high_trust'
                                ? '🟢 High Trust'
                                : d.receipt_ai_verdict === 'quarantined'
                                ? '🔴 Quarantined'
                                : '🟡 Review'}{' '}
                              {d.receipt_trust_score}%
                            </span>
                          )}
                        </div>
                        {d.receipt_ai_summary && (
                          <p className="text-[10px] font-semibold text-slate-500">
                            Shield: {d.receipt_ai_summary}
                          </p>
                        )}
                        {d.status === 'partial_approved' && d.partial_approved_by && (
                          <p className="text-[11px] font-extrabold text-amber-900">
                            Partial Approved by {d.partial_approved_by} — Awaiting Master Admin Final Sign-Off
                          </p>
                        )}
                        <p className="text-slate-600 font-medium">{getDonationTargetLabel(d)}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          QR: {d.receipt_qr_hash}
                          {d.donor_email ? ` · ${d.donor_email}` : ''}
                        </p>
                        {d.status === 'rejected' && d.rejection_reason && (
                          <p className="text-[11px] font-semibold text-rose-800">
                            Reason: {d.rejection_reason}
                          </p>
                        )}
                        <div className="pt-1 flex flex-wrap items-center gap-1.5">
                          {d.payment_proof_url ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewAttachment({
                                  title: `Donor Payment Receipt — ${d.transaction_ref}`,
                                  subtitle: `Declared: ${formatPKR(d.amount_pkr)} · ${d.payment_channel.toUpperCase()} · ${getDonationTargetLabel(d)}`,
                                  url: d.payment_proof_url!,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-extrabold text-sky-900 hover:bg-sky-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View Receipt
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              No Receipt Attached
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const raw = await adminPrompt(
                                `Correct received amount (PKR) for Ref ${d.transaction_ref} (currently ${formatPKR(d.amount_pkr)}):`,
                                String(d.amount_pkr),
                                { title: 'Adjust Donation Amount', confirmLabel: 'Save Amount', inputType: 'number' }
                              );
                              if (raw === null) return;
                              const parsed = Number(raw.replace(/[^0-9.]/g, ''));
                              if (!Number.isFinite(parsed) || parsed < 1) {
                                await adminAlert('Please enter a valid amount (minimum PKR 1).');
                                return;
                              }
                              const rounded = Math.round(parsed);
                              if (rounded === d.amount_pkr) return;
                              await onUpdateDonationAmount(d.id, rounded);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'DONATION_AMOUNT_CORRECTED',
                                target_code: d.transaction_ref,
                                details: `Adjusted from ${formatPKR(d.amount_pkr)} to ${formatPKR(rounded)} based on verified receipt`,
                              });
                              setNotice(
                                `Updated Ref ${d.transaction_ref} from ${formatPKR(d.amount_pkr)} to ${formatPKR(rounded)} — ledger & progress totals recalculated!`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-950 hover:bg-amber-100"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit Amount
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {isMasterAdmin ? (
                          <Select
                            value={d.status}
                            onChange={async (e) => {
                              const next = e.target.value as DonationStatus;
                              let reason: string | undefined;
                              if (next === 'rejected') {
                                const input = await adminPrompt(
                                  `Optional rejection reason for Ref ${d.transaction_ref} (sent politely to donor):`,
                                  'Transaction reference could not be verified on bank/wallet statement.',
                                  { title: 'Reject Donation Pledge', confirmLabel: 'Reject Pledge', variant: 'warning' }
                                );
                                if (input === null) return;
                                reason = input;
                              }
                              await onUpdateDonationStatus(d.id, next, reason, adminSession.actorName);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: `DONATION_${next.toUpperCase()}`,
                                target_code: d.transaction_ref,
                                details: reason || `${formatPKR(d.amount_pkr)}`,
                              });
                              setNotice(
                                `Updated ${d.transaction_ref} to ${next.replace(/_/g, ' ').toUpperCase()} — ledger totals synced!`
                              );
                            }}
                            className="h-8 text-[11px] font-bold py-1 px-2 w-auto"
                            aria-label={`Change status for donation ${d.transaction_ref}`}
                          >
                            <option value="pledged_pending_verify">Pledged (Pending)</option>
                            <option value="partial_approved">Partial Approved</option>
                            <option value="confirmed">Approved (Confirmed)</option>
                            <option value="rejected">Rejected</option>
                            <option value="paid_to_vendor">Paid to Vendor</option>
                          </Select>
                        ) : (
                          <>
                            {(d.status === 'pledged_pending_verify' ||
                              d.status === 'partial_approved') && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={async () => {
                                  const canFinal = isFullApprover && !overCap;
                                  const next: DonationStatus = canFinal
                                    ? 'confirmed'
                                    : 'partial_approved';
                                  await onUpdateDonationStatus(
                                    d.id,
                                    next,
                                    undefined,
                                    adminSession.actorName
                                  );
                                  await onLogAudit({
                                    actor_name: adminSession.actorName,
                                    actor_role: actorRole,
                                    action: canFinal
                                      ? 'CONFIRMED_DONATION'
                                      : 'PARTIAL_APPROVED_DONATION',
                                    target_code: d.transaction_ref,
                                    details: overCap
                                      ? `${formatPKR(d.amount_pkr)} exceeded officer cap — routed to Master Admin`
                                      : `${formatPKR(d.amount_pkr)}`,
                                  });
                                  setNotice(
                                    canFinal
                                      ? `Approved ${formatPKR(d.amount_pkr)} (Ref: ${d.transaction_ref})!`
                                      : `Partial Approved ${d.transaction_ref} — queued for Master Admin final sign-off!`
                                  );
                                }}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {isFullApprover && !overCap ? 'Approve' : 'Partial Approve'}
                              </Button>
                            )}
                            {d.status !== 'rejected' && d.status !== 'paid_to_vendor' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  const input = await adminPrompt(
                                    `Rejection reason for Ref ${d.transaction_ref}:`,
                                    'Transaction reference could not be verified.',
                                    { title: 'Reject Donation Pledge', confirmLabel: 'Reject Pledge', variant: 'warning' }
                                  );
                                  if (input === null) return;
                                  await onUpdateDonationStatus(d.id, 'rejected', input);
                                  await onLogAudit({
                                    actor_name: adminSession.actorName,
                                    actor_role: actorRole,
                                    action: 'REJECTED_DONATION',
                                    target_code: d.transaction_ref,
                                    details: input,
                                  });
                                  setNotice(`Rejected donation ${d.transaction_ref}.`);
                                }}
                              >
                                Reject
                              </Button>
                            )}
                          </>
                        )}

                        {isMasterAdmin &&
                          (d.status === 'pledged_pending_verify' ||
                            d.status === 'partial_approved') && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={async () => {
                                await onUpdateDonationStatus(d.id, 'confirmed');
                                await onLogAudit({
                                  actor_name: adminSession.actorName,
                                  actor_role: actorRole,
                                  action: 'CONFIRMED_DONATION',
                                  target_code: d.transaction_ref,
                                  details: formatPKR(d.amount_pkr),
                                });
                                setNotice(
                                  `Confirmed ${formatPKR(d.amount_pkr)} (Ref: ${d.transaction_ref}) — progress bar & donor count updated!`
                                );
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {d.status === 'partial_approved' ? 'Final Approve' : 'Approve'}
                            </Button>
                          )}

                        {canDelete && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={async () => {
                              if (!(await adminConfirm(`Delete donation ref ${d.transaction_ref}?`)))
                                return;
                              await onDeleteDonation(d.id);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'DELETED_DONATION',
                                target_code: d.transaction_ref,
                                details: formatPKR(d.amount_pkr),
                              });
                              setNotice(`Deleted donation ${d.transaction_ref}.`);
                            }}
                            title="Delete Donation"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                  })}
              </div>
            )}

            {/* Incoming Beneficiary Requests — Admin Triage & Area Verifier Matching */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-extrabold text-emerald-950 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emerald-700" />
                Incoming Beneficiary Requests — Triage &amp; Local Verifier Matcher (
                {incomingTriageCases.length})
              </h3>
              {incomingTriageCases.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No new beneficiary requests awaiting area verifier assignment.
                </p>
              ) : (
                incomingTriageCases.map((c) => {
                  const localMatches = accreditedVerifiers.filter(
                    (v) => v.district.toLowerCase() === c.district.toLowerCase()
                  );
                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold text-emerald-900">
                            {c.case_code} · {c.district} / {c.tehsil} ({formatPKR(c.target_amount_pkr)})
                          </span>
                          {(c.prior_application_count ?? 0) > 0 && (
                            <Badge variant="rose">
                              REPEAT APPLICANT · #{(c.prior_application_count ?? 0) + 1} (Prior:{' '}
                              {c.prior_case_codes || 'Yes'} · Served{' '}
                              {formatPKR(c.prior_served_pkr ?? 0)})
                            </Badge>
                          )}
                        </div>
                        <Badge variant={localMatches.length > 0 ? 'emerald' : 'rose'}>
                          {localMatches.length > 0
                            ? `${localMatches.length} Accredited Verifier in ${c.district}`
                            : `No Accredited Verifier in ${c.district}`}
                        </Badge>
                      </div>
                      {(c.beneficiary_name || c.beneficiary_cnic || c.beneficiary_phone) && (
                        <p className="text-[11px] font-semibold text-amber-950 bg-white/80 rounded-lg px-2.5 py-1.5 border border-amber-200/70">
                          Confidential: <strong>{c.beneficiary_name}</strong> · CNIC:{' '}
                          <span className="font-mono">{c.beneficiary_cnic}</span> · Phone:{' '}
                          {c.beneficiary_phone}
                        </p>
                      )}
                      <p className="text-slate-700">{c.anonymized_story_en}</p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {c.vendor_invoice_url && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                            onClick={() =>
                              setPreviewAttachment({
                                title: `Beneficiary Quotation / Bill — ${c.case_code}`,
                                subtitle: `${c.vendor_name} · Requested ${formatPKR(c.target_amount_pkr)}`,
                                url: c.vendor_invoice_url,
                              })
                            }
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View Quotation
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={async () => {
                            const rawAmt = await adminPrompt(
                              `Adjust Target Amount (PKR) for ${c.case_code} (currently ${formatPKR(c.target_amount_pkr)}):`,
                              String(c.target_amount_pkr),
                              { title: 'Edit Case Target Amount', confirmLabel: 'Next', inputType: 'number' }
                            );
                            if (rawAmt === null) return;
                            const nextAmt = Math.round(Number(rawAmt.replace(/[^0-9.]/g, '')));
                            if (!Number.isFinite(nextAmt) || nextAmt < 1) return;
                            const nextVendor = await adminPrompt(
                              `Confirm or edit Named Vendor for ${c.case_code}:`,
                              c.vendor_name,
                              { title: 'Edit Named Escrow Vendor', confirmLabel: 'Save Changes' }
                            );
                            if (nextVendor === null) return;
                            await onUpdateCaseDetails(c.id, {
                              target_amount_pkr: nextAmt,
                              vendor_name: nextVendor.trim() || c.vendor_name,
                            });
                            await onLogAudit({
                              actor_name: adminSession.actorName,
                              actor_role: actorRole,
                              action: 'CASE_DETAILS_CORRECTED',
                              target_code: c.case_code,
                              details: `Target: ${formatPKR(c.target_amount_pkr)} -> ${formatPKR(nextAmt)} · Vendor: ${nextVendor.trim() || c.vendor_name}`,
                            });
                            setNotice(`Updated ${c.case_code} target & vendor details.`);
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Target/Vendor
                        </Button>
                        {localMatches.length > 0 ? (
                          localMatches.map((v) => (
                            <Button
                              key={v.id}
                              variant="primary"
                              size="sm"
                              onClick={async () => {
                                await onAssignVerifier(c.id, v.id);
                                setNotice(
                                  `Assigned ${v.full_name} (${v.district}) to inspect ${c.case_code}!`
                                );
                              }}
                            >
                              Assign Local Verifier: {v.full_name}
                            </Button>
                          ))
                        ) : (
                          <Button
                            variant="gold"
                            size="sm"
                            onClick={() => setVolunteerPostCase(c)}
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            Generate Volunteer Social Post ({c.tehsil}, {c.district})
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-rose-300 text-rose-700 hover:bg-rose-50"
                          onClick={async () => {
                            const reason = await adminPrompt(
                              `Reject incoming request ${c.case_code}? Enter a polite reason for the applicant:`,
                              'Incomplete documentation or duplicate active request.',
                              { title: 'Reject Beneficiary Request', confirmLabel: 'Reject Request', variant: 'warning' }
                            );
                            if (reason === null) return;
                            await onUpdateCaseStatus(c.id, 'rejected', reason.trim() || undefined);
                            await onLogAudit({
                              actor_name: adminSession.actorName,
                              actor_role: actorRole,
                              action: 'CASE_REJECTED',
                              target_code: c.case_code,
                              details: reason.trim() || 'Rejected during Admin Triage',
                            });
                            setNotice(`Request ${c.case_code} rejected and applicant notified.`);
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject Request
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-extrabold text-emerald-950">
                {t('admin.pendingCases')} ({fieldVerifiedCases.length})
              </h3>
              {fieldVerifiedCases.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No field-verified cases waiting for publication.
                </p>
              ) : (
                fieldVerifiedCases.map((c) => {
                  const latestVer =
                    [...verifications]
                      .filter((v) => v.case_id === c.id)
                      .sort(
                        (a, b) =>
                          new Date(b.verified_at).getTime() - new Date(a.verified_at).getTime()
                      )[0] ?? null;
                  const verifierObj = latestVer
                    ? profiles.find((p) => p.id === latestVer.verifier_id) ?? null
                    : null;
                  const rec = latestVer?.recommendation ?? 'highly_deserving';
                  const recMeta =
                    rec === 'not_eligible'
                      ? {
                          label: 'NOT ELIGIBLE',
                          badgeCls: 'bg-rose-100 text-rose-900 border-rose-300',
                          cardCls: 'border-rose-300 bg-rose-50/50',
                          dotCls: 'bg-rose-500',
                        }
                      : rec === 'revisit_needed'
                      ? {
                          label: 'REVISIT NEEDED',
                          badgeCls: 'bg-amber-100 text-amber-950 border-amber-300',
                          cardCls: 'border-amber-300 bg-amber-50/50',
                          dotCls: 'bg-amber-500',
                        }
                      : rec === 'moderate_need'
                      ? {
                          label: 'MODERATE NEED',
                          badgeCls: 'bg-sky-100 text-sky-950 border-sky-300',
                          cardCls: 'border-sky-300 bg-sky-50/50',
                          dotCls: 'bg-sky-500',
                        }
                      : {
                          label: 'HIGHLY DESERVING',
                          badgeCls: 'bg-emerald-100 text-emerald-950 border-emerald-300',
                          cardCls: 'border-emerald-300 bg-emerald-50/50',
                          dotCls: 'bg-emerald-500',
                        };
                  const overCap = exceedsOfficerCap(c.target_amount_pkr);
                  const canFinal = isFullApprover && !overCap;
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        'flex flex-col gap-3 rounded-2xl border p-4',
                        recMeta.cardCls
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="text-xs space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-extrabold text-emerald-900">
                              {c.case_code} · {c.district} ({formatPKR(c.target_amount_pkr)})
                            </span>
                            {latestVer && (
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold',
                                  recMeta.badgeCls
                                )}
                              >
                                <span className={cn('h-2 w-2 rounded-full', recMeta.dotCls)} />
                                {recMeta.label}
                              </span>
                            )}
                            {c.status === 'partial_approved' && (
                              <Badge variant="gold">
                                Partial Approved by {c.partial_approved_by || 'Officer'}
                              </Badge>
                            )}
                            {latestVer?.handshake_pin_verified && (
                              <Badge variant="emerald">Mutual PIN Verified</Badge>
                            )}
                            {latestVer?.distance_from_applicant_km !== null &&
                              latestVer?.distance_from_applicant_km !== undefined && (
                                <Badge
                                  variant={
                                    latestVer.distance_from_applicant_km <= 1 ? 'emerald' : 'gold'
                                  }
                                >
                                  GPS: {latestVer.distance_from_applicant_km.toFixed(2)} km
                                </Badge>
                              )}
                            {latestVer?.device_integrity_status && (
                              <span
                                title={latestVer.device_integrity_note || ''}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold',
                                  latestVer.device_integrity_status === 'trusted_device'
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                    : latestVer.device_integrity_status === 'unregistered_device'
                                    ? 'bg-amber-100 text-amber-950 border-amber-300'
                                    : 'bg-rose-100 text-rose-950 border-rose-300'
                                )}
                              >
                                {latestVer.device_integrity_status === 'trusted_device'
                                  ? 'Trusted Verifier Device'
                                  : latestVer.device_integrity_status === 'unregistered_device'
                                  ? 'Unregistered Device — Confirm With Verifier'
                                  : latestVer.device_integrity_status === 'same_device_hardware'
                                  ? 'Same Phone Hardware / Incognito Alert'
                                  : 'Impossible Travel Alert'}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-700">{c.anonymized_story_en}</p>
                          <p className="text-slate-500">Vendor: {c.vendor_name}</p>

                          {/* Full Field Verifier Ground Report Box */}
                          {latestVer && (
                            <div className="mt-2 rounded-xl border border-slate-200/80 bg-white/90 p-3 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                <span className="font-extrabold text-emerald-950">
                                  Field Verifier Report — {verifierObj?.full_name || 'Accredited Verifier'}
                                  {verifierObj?.email ? ` (${verifierObj.email})` : ''}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {new Date(latestVer.verified_at).toLocaleString('en-GB')}
                                </span>
                              </div>
                              {latestVer.device_integrity_status &&
                                latestVer.device_integrity_status !== 'trusted_device' &&
                                latestVer.device_integrity_note && (
                                  <div
                                    className={cn(
                                      'rounded-lg px-2.5 py-1.5 text-[11px] font-bold border',
                                      latestVer.device_integrity_status === 'unregistered_device'
                                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                                        : 'bg-rose-50 border-rose-300 text-rose-950'
                                    )}
                                  >
                                    Anti-Collusion Shield: {latestVer.device_integrity_note}
                                  </div>
                                )}
                              <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100">
                                &ldquo;{latestVer.visit_notes}&rdquo;
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                                <span>
                                  Household: <strong>{latestVer.household_members}</strong>
                                </span>
                                <span>
                                  Monthly Income:{' '}
                                  <strong>{formatPKR(latestVer.monthly_income_pkr)}</strong>
                                </span>
                                {c.vendor_invoice_url && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewAttachment({
                                        title: `Beneficiary Quotation — ${c.case_code}`,
                                        subtitle: `${c.vendor_name} · Target ${formatPKR(c.target_amount_pkr)}`,
                                        url: c.vendor_invoice_url,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 font-bold text-sky-800 underline hover:text-sky-950"
                                  >
                                    <Eye className="h-3 w-3" />
                                    View Quotation
                                  </button>
                                )}
                                {latestVer.evidence_urls?.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewAttachment({
                                        title: `Field Verifier Evidence — ${c.case_code}`,
                                        subtitle: `Inspected by ${verifierObj?.full_name || 'Field Verifier'} · ${new Date(latestVer.verified_at).toLocaleString('en-GB')}`,
                                        url: latestVer.evidence_urls[0],
                                      })
                                    }
                                    className="inline-flex items-center gap-1 font-bold text-emerald-800 underline hover:text-emerald-950"
                                  >
                                    <Eye className="h-3 w-3" />
                                    View Field Evidence ({latestVer.evidence_urls.length})
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 shrink-0">
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-amber-300 text-amber-900 hover:bg-amber-50"
                            onClick={async () => {
                              await onUpdateCaseStatus(c.id, 'pending_field_visit');
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'CASE_REVISIT_REQUESTED',
                                target_code: c.case_code,
                                details: 'Returned to Field Verifier for revisit / extra proof',
                              });
                              setNotice(`Returned ${c.case_code} to Field Verifier for revisit.`);
                            }}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Send Back for Revisit
                          </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={async () => {
                            if (canFinal) {
                              await onApproveCase(c.id);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'APPROVED_CASE',
                                target_code: c.case_code,
                                details: `${c.district} · ${formatPKR(c.target_amount_pkr)}`,
                              });
                              setNotice(
                                `Approved & published ${c.case_code} to the public donor feed!`
                              );
                            } else {
                              await onUpdateCaseStatus(
                                c.id,
                                'partial_approved',
                                undefined,
                                adminSession.actorName
                              );
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'PARTIAL_APPROVED_CASE',
                                target_code: c.case_code,
                                details: overCap
                                  ? `Amount ${formatPKR(c.target_amount_pkr)} exceeds officer cap — awaiting Master Admin`
                                  : `Partial approved by ${adminSession.actorName}`,
                              });
                              setNotice(
                                `Partial Approved ${c.case_code} — queued for Master Admin final sign-off!`
                              );
                            }
                          }}
                        >
                          {isMasterAdmin && c.status === 'partial_approved'
                            ? 'Final Approve & Publish'
                            : canFinal
                            ? t('admin.approvePublish')
                            : 'Partial Approve'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={async () => {
                            const reason = await adminPrompt(
                              `Rejection reason for ${c.case_code}:`,
                              'Eligibility or vendor quotation could not be confirmed.',
                              { title: 'Reject Case', confirmLabel: 'Reject Case', variant: 'warning' }
                            );
                            if (reason === null) return;
                            await onUpdateCaseStatus(c.id, 'rejected', reason);
                            await onLogAudit({
                              actor_name: adminSession.actorName,
                              actor_role: actorRole,
                              action: 'REJECTED_CASE',
                              target_code: c.case_code,
                              details: reason,
                            });
                            setNotice(`Rejected ${c.case_code}.`);
                          }}
                        >
                          Reject
                        </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <div className="lg:col-span-5 space-y-6">
            {canViewVerifiers && (
            <Card className="p-6 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-emerald-700" />
                  {t('admin.verifiersList')}
                </h2>
                {!canManageVerifiers && <Badge variant="slate">View Only</Badge>}
              </div>
              {verifiers.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {v.photo_url ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewAttachment({
                            title: `Field Verifier Portrait — ${v.full_name}`,
                            subtitle: `${v.district} · ${v.tehsil}${v.email ? ` · ${v.email}` : ''}`,
                            url: v.photo_url!,
                          })
                        }
                        title="Click to inspect verifier portrait full-size"
                        className="group relative h-11 w-11 rounded-xl overflow-hidden border border-emerald-300 shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        <img
                          src={v.photo_url}
                          alt={v.full_name}
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute inset-0 bg-emerald-950/0 group-hover:bg-emerald-950/35 flex items-center justify-center transition-colors">
                          <Eye className="h-3.5 w-3.5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-900/10 text-emerald-900 font-extrabold text-xs shrink-0">
                        {v.full_name
                          .split(' ')
                          .map((w) => w[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="text-xs min-w-0">
                      <p className="font-extrabold text-slate-900 truncate">{v.full_name}</p>
                      <p className="text-slate-500 truncate">
                        {v.district} · {v.tehsil}
                      </p>
                      {v.email && (
                        <p className="text-[11px] font-semibold text-sky-800 truncate">
                          {v.email}
                        </p>
                      )}
                      <p className="font-mono text-[10px] text-emerald-800 truncate">
                        CNIC: {v.cnic_number || 'Pending'} {v.phone ? `· ${v.phone}` : ''}
                        {v.telegram_chat_id ? ` · TG: ${v.telegram_chat_id}` : ''}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold',
                            v.trusted_device_hash
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          )}
                        >
                          {v.trusted_device_hash
                            ? `Device Bound: ${formatShortDeviceTag(v.trusted_device_hash)}`
                            : 'Device: Awaiting 1st Visit'}
                        </span>
                        {canManageVerifiers && v.trusted_device_hash && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (
                                !(await adminConfirm(
                                  `Reset trusted device for ${v.full_name}? Their next field visit will bind their new phone.`,
                                  { title: 'Reset Trusted Device', confirmLabel: 'Reset Device', variant: 'warning' }
                                ))
                              )
                                return;
                              await onResetVerifierDevice(v.id);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'VERIFIER_DEVICE_RESET',
                                target_code: v.full_name,
                                details: `Reset trusted device (${formatShortDeviceTag(v.trusted_device_hash)})`,
                              });
                              setNotice(`Reset trusted device for ${v.full_name}.`);
                            }}
                            className="text-[10px] font-extrabold text-amber-800 underline hover:text-amber-950"
                          >
                            Reset Device
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {canManageVerifiers ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={v.is_accredited_verifier ? 'outline' : 'primary'}
                        size="sm"
                        onClick={() => onToggleVerifier(v.id, !v.is_accredited_verifier)}
                      >
                        {v.is_accredited_verifier ? t('admin.revoke') : t('admin.accredit')}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={async () => {
                          if (!(await adminConfirm(`Delete verifier profile ${v.full_name}?`))) return;
                          await onDeleteProfile(v.id);
                          setNotice(`Deleted verifier ${v.full_name}.`);
                        }}
                        title="Delete Profile"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <Badge variant={v.is_accredited_verifier ? 'emerald' : 'gold'}>
                      {v.is_accredited_verifier ? 'Accredited' : 'Pending'}
                    </Badge>
                  )}
                </div>
              ))}
            </Card>
            )}

            <Card className="p-6 space-y-3">
              <div>
                <h2 className="text-sm font-extrabold text-emerald-950 flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-gold-600" />
                  All Individual Cases Control ({scopedCases.length})
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Controls Landing Page → <strong>Field-Verified Individual Cases</strong>.
                  {isMasterAdmin
                    ? ' Change status (Approved, Partial, Pending, Rejected, Paid) or delete any entry.'
                    : ' Scoped Board Officer view — Approve/Partial Approve or Reject (Deletion restricted to Master Admin).'}
                </p>
              </div>
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {scopedCases.map((c) => {
                  const isPublicLive = ['approved', 'funded', 'disbursed_to_vendor'].includes(
                    c.status
                  );
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-extrabold text-emerald-900">
                              {c.case_code}
                            </span>
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[10px] font-extrabold',
                                isPublicLive
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : c.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              )}
                            >
                              {isPublicLive
                                ? 'LIVE ON LANDING PAGE'
                                : c.status === 'rejected'
                                ? 'REJECTED (HIDDEN)'
                                : 'HIDDEN (IN REVIEW)'}
                            </span>
                            {(c.prior_application_count ?? 0) > 0 && (
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-300">
                                REPEAT #{(c.prior_application_count ?? 0) + 1} · Served{' '}
                                {formatPKR(c.prior_served_pkr ?? 0)}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-slate-600 mt-0.5">
                            {c.district} · {c.vendor_name} ({formatPKR(c.target_amount_pkr)})
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {c.vendor_invoice_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewAttachment({
                                    title: `Beneficiary Quotation — ${c.case_code}`,
                                    subtitle: `${c.vendor_name} · ${formatPKR(c.target_amount_pkr)}`,
                                    url: c.vendor_invoice_url,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900 hover:bg-sky-100"
                              >
                                <Eye className="h-3 w-3" />
                                Quotation
                              </button>
                            )}
                            {c.disbursement_receipt_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewAttachment({
                                    title: `Paid Vendor Receipt — ${c.case_code}`,
                                    subtitle: `${c.vendor_name} · ${formatPKR(c.raised_amount_pkr || c.target_amount_pkr)}`,
                                    url: c.disbursement_receipt_url!,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100"
                              >
                                <Receipt className="h-3 w-3" />
                                Paid Slip
                              </button>
                            )}
                            {(() => {
                              const verWithPhoto = verifications.find(
                                (v) => v.case_id === c.id && v.evidence_urls?.length > 0
                              );
                              if (!verWithPhoto) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewAttachment({
                                      title: `Field Verifier Evidence — ${c.case_code}`,
                                      subtitle: verWithPhoto.visit_notes,
                                      url: verWithPhoto.evidence_urls[0],
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-100"
                                >
                                  <Eye className="h-3 w-3" />
                                  Field Evidence
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isMasterAdmin ? (
                          <Select
                            value={c.status}
                            onChange={async (e) => {
                              const next = e.target.value as CaseStatus;
                              let reason: string | undefined;
                              if (next === 'rejected') {
                                const input = await adminPrompt(
                                  `Optional rejection reason for ${c.case_code} (sent politely to beneficiary):`,
                                  'Incomplete vendor quotation or eligibility could not be confirmed.',
                                  { title: 'Reject Case', confirmLabel: 'Reject Case', variant: 'warning' }
                                );
                                if (input === null) return;
                                reason = input;
                              }
                              await onUpdateCaseStatus(c.id, next, reason, adminSession.actorName);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: `CASE_${next.toUpperCase()}`,
                                target_code: c.case_code,
                                details: reason || c.district,
                              });
                              setNotice(
                                `Updated ${c.case_code} to ${next.replace(/_/g, ' ').toUpperCase()}!`
                              );
                            }}
                            className="h-8 text-[11px] font-bold py-1 px-2 flex-1 min-w-[140px]"
                            aria-label={`Change status for case ${c.case_code}`}
                          >
                            <option value="pending_admin_review">Pending Admin Review</option>
                            <option value="pending_field_visit">Pending Field Visit</option>
                            <option value="field_verified">Field Verified</option>
                            <option value="partial_approved">Partial Approved (Officer)</option>
                            <option value="approved">Approved (Live on Landing)</option>
                            <option value="funded">Funded</option>
                            <option value="disbursed_to_vendor">Paid to Vendor</option>
                            <option value="rejected">Rejected</option>
                          </Select>
                        ) : (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={c.status === 'approved' || c.status === 'disbursed_to_vendor'}
                              onClick={async () => {
                                const overCap = exceedsOfficerCap(c.target_amount_pkr);
                                const canFinal = isFullApprover && !overCap;
                                const next: CaseStatus = canFinal ? 'approved' : 'partial_approved';
                                await onUpdateCaseStatus(
                                  c.id,
                                  next,
                                  undefined,
                                  adminSession.actorName
                                );
                                await onLogAudit({
                                  actor_name: adminSession.actorName,
                                  actor_role: actorRole,
                                  action: canFinal ? 'APPROVED_CASE' : 'PARTIAL_APPROVED_CASE',
                                  target_code: c.case_code,
                                  details: formatPKR(c.target_amount_pkr),
                                });
                                setNotice(
                                  canFinal
                                    ? `Approved ${c.case_code} live!`
                                    : `Partial Approved ${c.case_code} — awaiting Master Admin final sign-off!`
                                );
                              }}
                            >
                              {isFullApprover && !exceedsOfficerCap(c.target_amount_pkr)
                                ? 'Approve Live'
                                : 'Partial Approve'}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={c.status === 'rejected' || c.status === 'disbursed_to_vendor'}
                              onClick={async () => {
                                const reason = await adminPrompt(
                                  `Rejection reason for ${c.case_code}:`,
                                  'Incomplete vendor quotation or eligibility could not be confirmed.',
                                  { title: 'Reject Case', confirmLabel: 'Reject Case', variant: 'warning' }
                                );
                                if (reason === null) return;
                                await onUpdateCaseStatus(c.id, 'rejected', reason);
                                await onLogAudit({
                                  actor_name: adminSession.actorName,
                                  actor_role: actorRole,
                                  action: 'REJECTED_CASE',
                                  target_code: c.case_code,
                                  details: reason,
                                });
                                setNotice(`Rejected ${c.case_code}.`);
                              }}
                            >
                              Reject
                            </Button>
                          </>
                        )}

                        {isMasterAdmin && (c.status === 'approved' || c.status === 'funded') && (
                          <Button
                            variant="gold"
                            size="sm"
                            onClick={async () => {
                              const rcpt = makeInvoiceDataUrl(
                                `Paid Vendor Receipt (${c.case_code})`,
                                c.vendor_name,
                                c.raised_amount_pkr || c.target_amount_pkr,
                                `RCPT-${c.case_code}`,
                                true
                              );
                              await onUploadCaseReceipt(c.id, rcpt);
                              setNotice(`Closed loop with Paid Vendor Receipt for ${c.case_code}!`);
                            }}
                          >
                            Mark Paid
                          </Button>
                        )}

                        {isFullApprover && (
                          <Button
                            variant={c.video_enabled && c.video_url ? 'primary' : 'outline'}
                            size="sm"
                            onClick={() =>
                              setVideoEditorTarget({
                                type: 'case',
                                id: c.id,
                                code: c.case_code,
                                video_enabled: Boolean(c.video_enabled),
                                video_url: c.video_url ?? '',
                                video_privacy_mode: c.video_privacy_mode ?? 'identity_protected',
                              })
                            }
                            title="Configure Verified Ground Video (ON/OFF)"
                          >
                            <Video className="h-3.5 w-3.5" />
                            {c.video_enabled && c.video_url ? 'Video: ON' : 'Video: OFF'}
                          </Button>
                        )}

                        {canDelete && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={async () => {
                              if (!(await adminConfirm(`Delete case ${c.case_code}?`))) return;
                              await onDeleteCase(c.id);
                              await onLogAudit({
                                actor_name: adminSession.actorName,
                                actor_role: actorRole,
                                action: 'DELETED_CASE',
                                target_code: c.case_code,
                                details: c.district,
                              });
                              setNotice(`Deleted case ${c.case_code}.`);
                            }}
                            title="Delete Case"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      ) : tab === 'users' && isMasterAdmin ? (
        <AdminUsersDirectoryTab
          profiles={profiles}
          donations={donations}
          cases={cases}
          onToggleFreeze={onToggleProfileFreeze}
          onDeleteProfile={onDeleteProfile}
          onLogAudit={onLogAudit}
          actorName={adminSession.actorName}
          onNotice={setNotice}
        />
      ) : tab === 'officers' && isMasterAdmin ? (
        <BoardOfficersTab
          officers={officers}
          auditLogs={auditLogs}
          whatsappGateway={settings.whatsapp_gateway}
          onCreateOfficer={onCreateOfficer}
          onUpdateOfficer={onUpdateOfficer}
          onResetOfficerPassword={onResetOfficerPassword}
          onDeleteOfficer={onDeleteOfficer}
          onClearAuditLogs={onClearAuditLogs}
          onNotice={setNotice}
        />
      ) : isMasterAdmin ? (
        /* Dedicated Settings, Social Media, Escrow Accounts & Telegram 2FA Tab */
        <form onSubmit={handleSaveAllSettings} className="space-y-6">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>
              <strong>Accidental-Edit Protection Active:</strong> All links, accounts, and 2FA
              fields are locked read-only by default. Tap <strong>Edit</strong> on any section to
              modify, then <strong>Save</strong> or <strong>Cancel</strong>.
            </span>
          </div>

          <AdminWhatsAppGatewayCard
            settings={settings}
            onSaveSettings={onSaveSettings}
            onNotice={setNotice}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* 1. Social Media & Direct Contact Bar + Telegram 2FA Setup */}
            <Card
              className={cn(
                'p-6 space-y-5 transition-all',
                (unlockedSections.social || unlockedSections.telegram) &&
                  'ring-2 ring-gold-400 border-gold-400'
              )}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
                    <Globe className="h-5 w-5 text-emerald-700" />
                    Social Media &amp; Contact Links
                  </h2>
                  {unlockedSections.social ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={savingSettings}
                        onClick={() => saveSection('social')}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => cancelSection('social')}
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => unlockSection('social')}
                    >
                      <Lock className="h-3.5 w-3.5 text-slate-500" />
                      <Pencil className="h-3.5 w-3.5 text-emerald-700" />
                      Edit Links
                    </Button>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Leave any field blank to hide that icon from the public social bar.
                </p>

                <fieldset
                  disabled={!unlockedSections.social}
                  className={cn(
                    'grid grid-cols-1 gap-3 sm:grid-cols-2 transition-opacity',
                    !unlockedSections.social && 'opacity-75 [&_input]:bg-slate-100 [&_input]:text-slate-600 [&_input]:cursor-not-allowed'
                  )}
                >
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">TikTok URL</label>
                  <Input
                    value={draftSettings.social_links.tiktok}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, tiktok: e.target.value },
                      }))
                    }
                    placeholder="https://tiktok.com/@amanat"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Facebook URL
                  </label>
                  <Input
                    value={draftSettings.social_links.facebook}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, facebook: e.target.value },
                      }))
                    }
                    placeholder="https://facebook.com/amanat"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    X (Twitter) URL
                  </label>
                  <Input
                    value={draftSettings.social_links.x}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, x: e.target.value },
                      }))
                    }
                    placeholder="https://x.com/amanat"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    YouTube URL
                  </label>
                  <Input
                    value={draftSettings.social_links.youtube}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, youtube: e.target.value },
                      }))
                    }
                    placeholder="https://youtube.com/@amanat"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    WhatsApp Link / Number
                  </label>
                  <Input
                    value={draftSettings.social_links.whatsapp}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, whatsapp: e.target.value },
                      }))
                    }
                    placeholder="https://wa.me/923001234567"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Official Email
                  </label>
                  <Input
                    type="email"
                    value={draftSettings.social_links.email}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, email: e.target.value },
                      }))
                    }
                    placeholder="support.amanat@gmail.com"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Public Telegram Channel / Support Link
                  </label>
                  <Input
                    value={draftSettings.social_links.telegram}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        social_links: { ...s.social_links, telegram: e.target.value },
                      }))
                    }
                    placeholder="https://t.me/amanatpunjab"
                  />
                </div>
                </fieldset>
              </div>

              {/* Telegram 2FA OTP Setup */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <Send className="h-4 w-4 text-sky-600" />
                    Telegram 2FA OTP Bot Setup (Gate 2)
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowTelegramGuide(true)}
                    >
                      Guide
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleTestTelegram}
                      disabled={testingTelegram}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {testingTelegram ? 'Sending...' : 'Send Test OTP'}
                    </Button>
                    {unlockedSections.telegram ? (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={savingSettings}
                          onClick={() => saveSection('telegram')}
                        >
                          <Save className="h-3.5 w-3.5" />
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => cancelSection('telegram')}
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => unlockSection('telegram')}
                      >
                        <Lock className="h-3.5 w-3.5 text-slate-500" />
                        <Pencil className="h-3.5 w-3.5 text-emerald-700" />
                        Edit 2FA
                      </Button>
                    )}
                  </div>
                </div>

                <fieldset
                  disabled={!unlockedSections.telegram}
                  className={cn(
                    'space-y-3 transition-opacity',
                    !unlockedSections.telegram && 'opacity-75 [&_input]:bg-slate-100 [&_input]:text-slate-600 [&_input]:cursor-not-allowed'
                  )}
                >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Telegram Bot Token (@BotFather)
                    </label>
                    <Input
                      type="password"
                      value={draftSettings.telegram_config.botToken}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          telegram_config: {
                            ...s.telegram_config,
                            botToken: e.target.value,
                          },
                        }))
                      }
                      placeholder="123456789:AAH..."
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Admin Telegram Chat ID (@userinfobot)
                    </label>
                    <Input
                      value={draftSettings.telegram_config.chatId}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          telegram_config: {
                            ...s.telegram_config,
                            chatId: e.target.value,
                          },
                        }))
                      }
                      placeholder="e.g. 987654321"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSettings.telegram_config.requireRealTelegramOtp}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        telegram_config: {
                          ...s.telegram_config,
                          requireRealTelegramOtp: e.target.checked,
                        },
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  Enable Live Telegram 2FA OTP (uncheck to fall back safely to Local Setup OTP)
                </label>
                </fieldset>
              </div>
            </Card>

            {/* 2. Escrow Payment Accounts + Admin Password */}
            <Card
              className={cn(
                'p-6 space-y-5 transition-all',
                (unlockedSections.escrow ||
                  unlockedSections.gateway ||
                  unlockedSections.password) &&
                  'ring-2 ring-gold-400 border-gold-400'
              )}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-emerald-950 flex items-center gap-2">
                    <Landmark className="h-5 w-5 text-gold-600" />
                    Direct Escrow Payment Accounts
                  </h2>
                  {unlockedSections.escrow ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={savingSettings}
                        onClick={() => saveSection('escrow')}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => cancelSection('escrow')}
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => unlockSection('escrow')}
                    >
                      <Lock className="h-3.5 w-3.5 text-slate-500" />
                      <Pencil className="h-3.5 w-3.5 text-emerald-700" />
                      Edit Accounts
                    </Button>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Updates Raast, JazzCash, EasyPaisa, Meezan Bank, and Overseas SWIFT everywhere
                  instantly.
                </p>

                <fieldset
                  disabled={!unlockedSections.escrow}
                  className={cn(
                    'space-y-3 transition-opacity',
                    !unlockedSections.escrow && 'opacity-75 [&_input]:bg-slate-100 [&_input]:text-slate-600 [&_input]:cursor-not-allowed'
                  )}
                >
                {(
                  [
                    ['raast', 'Raast Instant ID'],
                    ['jazzcash', 'JazzCash Account'],
                    ['easypaisa', 'EasyPaisa Account'],
                    ['bank_transfer', 'Meezan Bank IBAN'],
                    ['international_wire', 'Overseas SWIFT / Roshan Digital'],
                  ] as const
                ).map(([key, heading]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                  >
                    <p className="text-xs font-extrabold text-emerald-900">{heading}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        value={draftSettings.escrow_accounts[key].accountTitle}
                        onChange={(e) =>
                          setDraftSettings((s) => ({
                            ...s,
                            escrow_accounts: {
                              ...s.escrow_accounts,
                              [key]: {
                                ...s.escrow_accounts[key],
                                accountTitle: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="Account Title"
                      />
                      <Input
                        value={draftSettings.escrow_accounts[key].value}
                        onChange={(e) =>
                          setDraftSettings((s) => ({
                            ...s,
                            escrow_accounts: {
                              ...s.escrow_accounts,
                              [key]: {
                                ...s.escrow_accounts[key],
                                value: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="Number / IBAN / SWIFT"
                        className="font-mono"
                      />
                    </div>
                  </div>
                ))}
                </fieldset>
              </div>

              {/* Gmail Notification Gateway (support.amanat@gmail.com) + Test Broadcast */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-emerald-950">
                    Gmail Notification Gateway (25% · 50% · 75% · 100%)
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        await onSendTestNotification();
                        setNotice(
                          'Dispatched a Test 3-Channel Milestone Notification! Open the Notification Bell in the header to preview the Gmail HTML & Telegram card.'
                        );
                      }}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Test Alert
                    </Button>
                    {unlockedSections.gateway ? (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={savingSettings}
                          onClick={() => saveSection('gateway')}
                        >
                          <Save className="h-3.5 w-3.5" />
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => cancelSection('gateway')}
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => unlockSection('gateway')}
                      >
                        <Lock className="h-3.5 w-3.5 text-slate-500" />
                        <Pencil className="h-3.5 w-3.5 text-emerald-700" />
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
                <fieldset
                  disabled={!unlockedSections.gateway}
                  className={cn(
                    'grid grid-cols-1 gap-3 sm:grid-cols-2 transition-opacity',
                    !unlockedSections.gateway && 'opacity-75 [&_input]:bg-slate-100 [&_input]:text-slate-600 [&_input]:cursor-not-allowed'
                  )}
                >
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Official Sender Gmail
                    </label>
                    <Input
                      type="email"
                      value={
                        draftSettings.email_gateway?.senderEmail ?? 'support.amanat@gmail.com'
                      }
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          email_gateway: {
                            senderEmail: e.target.value,
                            senderName:
                              s.email_gateway?.senderName ?? 'Amanat — Sacred Trust (امانت)',
                            gmailAppPasswordConfigured:
                              s.email_gateway?.gmailAppPasswordConfigured ?? false,
                            edgeFunctionUrl: s.email_gateway?.edgeFunctionUrl ?? '',
                          },
                        }))
                      }
                      placeholder="support.amanat@gmail.com"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Supabase Edge Function URL (Gmail SMTP)
                    </label>
                    <Input
                      value={draftSettings.email_gateway?.edgeFunctionUrl ?? ''}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          email_gateway: {
                            senderEmail:
                              s.email_gateway?.senderEmail ?? 'support.amanat@gmail.com',
                            senderName:
                              s.email_gateway?.senderName ?? 'Amanat — Sacred Trust (امانت)',
                            gmailAppPasswordConfigured: Boolean(e.target.value.trim()),
                            edgeFunctionUrl: e.target.value,
                          },
                        }))
                      }
                      placeholder="https://<project>.supabase.co/functions/v1/dispatch-notifications"
                    />
                  </div>
                  <div className="sm:col-span-2 rounded-2xl border border-emerald-900/15 bg-emerald-50/40 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4 text-emerald-700" />
                          Amanat Shield Phase 2 — Volunteer Invite-Only Mode &amp; Turnstile Bot Shield
                        </p>
                        <p className="text-[11px] text-slate-600">
                          When Invite-Only is ON, only Field Verifiers with your Board Invite Code can apply.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draftSettings.security_controls?.verifierInviteOnly)}
                          onChange={(e) =>
                            setDraftSettings((s) => ({
                              ...s,
                              security_controls: {
                                verifierInviteOnly: e.target.checked,
                                verifierInviteCode:
                                  s.security_controls?.verifierInviteCode || 'AMN-2026',
                                turnstileSiteKey: s.security_controls?.turnstileSiteKey || '',
                              },
                            }))
                          }
                          className="h-4 w-4 accent-emerald-700"
                        />
                        <span>Invite-Only Verifiers</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          Board Invite Code (for Field Verifiers)
                        </label>
                        <div className="flex gap-1.5">
                          <Input
                            value={draftSettings.security_controls?.verifierInviteCode ?? 'AMN-2026'}
                            onChange={(e) =>
                              setDraftSettings((s) => ({
                                ...s,
                                security_controls: {
                                  verifierInviteOnly: Boolean(
                                    s.security_controls?.verifierInviteOnly
                                  ),
                                  verifierInviteCode: e.target.value.toUpperCase(),
                                  turnstileSiteKey: s.security_controls?.turnstileSiteKey || '',
                                },
                              }))
                            }
                            placeholder="AMN-2026"
                            className="font-mono font-bold uppercase"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              const rnd = `AMN-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
                              setDraftSettings((s) => ({
                                ...s,
                                security_controls: {
                                  verifierInviteOnly: Boolean(
                                    s.security_controls?.verifierInviteOnly
                                  ),
                                  verifierInviteCode: rnd,
                                  turnstileSiteKey: s.security_controls?.turnstileSiteKey || '',
                                },
                              }));
                            }}
                          >
                            Random
                          </Button>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          Cloudflare Turnstile Site Key (Optional — Free Bot Shield)
                        </label>
                        <Input
                          value={draftSettings.security_controls?.turnstileSiteKey ?? ''}
                          onChange={(e) =>
                            setDraftSettings((s) => ({
                              ...s,
                              security_controls: {
                                verifierInviteOnly: Boolean(
                                  s.security_controls?.verifierInviteOnly
                                ),
                                verifierInviteCode:
                                  s.security_controls?.verifierInviteCode || 'AMN-2026',
                                turnstileSiteKey: e.target.value.trim(),
                              },
                            }))
                          }
                          placeholder="0x4AAAAAAA... (leave blank until ready)"
                          className="font-mono text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </fieldset>
                <p className="text-[11px] text-slate-500">
                  Recent 3-Channel Outbox: <strong>{notifications.length}</strong> milestone
                  notifications logged across App, Gmail ({draftSettings.email_gateway?.senderEmail ?? 'support.amanat@gmail.com'}), and Telegram.
                </p>
              </div>

              {/* Admin Master Password Update */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4 text-emerald-700" />
                    Update Admin Master Password (Gate 1)
                  </h3>
                  {unlockedSections.password ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={savingSettings || newPassword.trim().length < 6}
                        onClick={() => saveSection('password')}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => cancelSection('password')}
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => unlockSection('password')}
                    >
                      <Lock className="h-3.5 w-3.5 text-slate-500" />
                      <Pencil className="h-3.5 w-3.5 text-emerald-700" />
                      Change Password
                    </Button>
                  )}
                </div>
                <fieldset
                  disabled={!unlockedSections.password}
                  className={cn(
                    'transition-opacity',
                    !unlockedSections.password && 'opacity-75 [&_input]:bg-slate-100 [&_input]:text-slate-600 [&_input]:cursor-not-allowed'
                  )}
                >
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current password (min 6 chars)"
                  />
                </fieldset>
              </div>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-emerald-950 p-4 text-white">
            <p className="text-xs text-emerald-100/85">
              Directly synced to live database (<code>public.app_settings</code>) · Last saved:{' '}
              <strong>{new Date(settings.updated_at).toLocaleString('en-GB')}</strong>
            </p>
            <Button
              type="submit"
              variant="gold"
              size="lg"
              disabled={savingSettings || !anySectionUnlocked}
            >
              <Save className="h-4 w-4" />
              <span>
                {savingSettings
                  ? 'Saving...'
                  : anySectionUnlocked
                  ? 'Save All Unlocked Changes'
                  : 'All Sections Locked (Safe)'}
              </span>
            </Button>
          </div>

          {/* Enterprise Backup & Zero-Duplicate Restore (Real Data Only) */}
          <Card className="p-6 border-emerald-900/15 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Database className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-extrabold text-emerald-950">
                    Database Backup &amp; Zero-Duplicate Restore (Real Data Only)
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Exports strictly <strong>Real Live Data</strong> (excluding all dummy training
                    records) with a <strong>SHA-256 integrity checksum</strong>. Restore uses
                    foreign-key-safe UPSERT matching IDs &amp; unique codes so zero duplicates are
                    ever created.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={backingUp}
                  onClick={handleDownloadBackup}
                >
                  <Download className="h-4 w-4" />
                  <span>{backingUp ? 'Exporting...' : 'Download Live Backup (.json)'}</span>
                </Button>

                <label className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-900/20 bg-white px-3.5 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-50 cursor-pointer shadow-sm transition-colors">
                  <Upload className="h-4 w-4 text-emerald-700" />
                  <span>Restore From Backup (.json)</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleSelectBackupFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {restoreError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
                {restoreError}
              </div>
            )}

            {restorePreview && pendingRestoreBundle && (
              <div className="rounded-2xl border border-emerald-300 bg-white p-4 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="emerald">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      SHA-256 Checksum Verified
                    </Badge>
                    <span className="text-xs font-semibold text-slate-600">
                      Backup from {new Date(restorePreview.exportedAt).toLocaleString('en-GB')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingRestoreBundle(null);
                      setRestorePreview(null);
                      setRestoreConfirmText('');
                    }}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                  {(
                    [
                      ['Campaigns', restorePreview.tables.crowdfunding_campaigns],
                      ['Cases', restorePreview.tables.cases],
                      ['Donations', restorePreview.tables.donations],
                      ['Profiles', restorePreview.tables.profiles],
                      ['Field Visits', restorePreview.tables.field_verifications],
                      ['Alerts', restorePreview.tables.notifications],
                    ] as const
                  ).map(([label, diff]) => (
                    <div
                      key={label}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-0.5"
                    >
                      <p className="font-extrabold text-emerald-950">{label}</p>
                      <p className="text-[11px] text-emerald-700 font-bold">
                        +{diff.newCount} New
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {diff.existingCount} Upsert (No Dup)
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <Input
                    value={restoreConfirmText}
                    onChange={(e) => setRestoreConfirmText(e.target.value)}
                    placeholder='Type "RESTORE LIVE DATA" to confirm zero-duplicate restore'
                    className="font-mono border-emerald-300"
                  />
                  <Button
                    type="button"
                    variant="gold"
                    size="md"
                    disabled={restoring || restoreConfirmText.trim() !== 'RESTORE LIVE DATA'}
                    onClick={handleExecuteRestore}
                    className="shrink-0"
                  >
                    <Upload className="h-4 w-4" />
                    <span>{restoring ? 'Restoring...' : 'Confirm & Restore'}</span>
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Production Go-Live: Flush / Re-Seed Dummy Training Data Only */}
          <Card className="p-6 border-rose-200 bg-rose-50/40 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 max-w-2xl">
                <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-extrabold text-rose-950">
                    Training / Dummy Data Controls (100% Isolated From Real Data)
                  </h3>
                  <p className="text-xs text-rose-900/85 mt-0.5">
                    Flushing deletes <strong>strictly dummy/training rows</strong> (<code>is_demo = true</code>)
                    and <strong>never touches a single Real Live record</strong>. You can also
                    re-seed sample training data anytime for team onboarding.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={reseeding}
                onClick={async () => {
                  setReseeding(true);
                  try {
                    await onReseedTrainingData();
                    setNotice(
                      'Sample Training Data re-seeded cleanly (is_demo = true). Switch to TRAINING mode to view it.'
                    );
                  } finally {
                    setReseeding(false);
                  }
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{reseeding ? 'Seeding...' : 'Re-Seed Training Data'}</span>
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Input
                value={flushConfirmText}
                onChange={(e) => setFlushConfirmText(e.target.value)}
                placeholder='Type "FLUSH DEMO DATA" to confirm'
                className="font-mono border-rose-300"
              />
              <Button
                type="button"
                variant="danger"
                size="md"
                disabled={flushing || flushConfirmText.trim() !== 'FLUSH DEMO DATA'}
                onClick={async () => {
                  setFlushing(true);
                  try {
                    await onFlushDummyData();
                    setFlushConfirmText('');
                    setNotice(
                      'All dummy/seed data flushed cleanly! Your live database is now ready for real funding.'
                    );
                  } finally {
                    setFlushing(false);
                  }
                }}
                className="shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                <span>{flushing ? 'Flushing...' : 'Flush All Dummy Data'}</span>
              </Button>
            </div>
          </Card>
        </form>
      ) : null}

      <VolunteerPostModal
        welfareCase={volunteerPostCase}
        onClose={() => setVolunteerPostCase(null)}
      />

      <TelegramGuideModal
        isOpen={showTelegramGuide}
        onClose={() => setShowTelegramGuide(false)}
      />

      {/* Video Content ON/OFF & Link Configuration Modal (Master Admin & Tier 2 Full Approvers) */}
      {videoEditorTarget && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-emerald-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Configure Video Content for ${videoEditorTarget.code}`}
          onClick={() => setVideoEditorTarget(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-glass-lg border border-emerald-900/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-emerald-950 px-5 py-4 text-white">
              <div>
                <Badge
                  variant="gold"
                  className="mb-1.5 bg-gold-500/20 text-gold-200 border-gold-400/30"
                >
                  <Video className="h-3.5 w-3.5" />
                  Video Content Control · {videoEditorTarget.code}
                </Badge>
                <h3 className="text-base font-extrabold">
                  Enable / Disable Ground Video Story
                </h3>
                <p className="text-[11px] text-emerald-200/85 mt-0.5">
                  When ON, a glowing Watch Video button appears on the Landing Page card.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVideoEditorTarget(null)}
                aria-label="Close Video Editor"
                className="rounded-xl bg-white/10 p-1.5 hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <label className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 cursor-pointer">
                <div>
                  <p className="text-xs font-extrabold text-emerald-950">
                    Show Glowing Video Button on Landing Page
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Turn OFF anytime to immediately hide the video from donors.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={videoEditorTarget.video_enabled}
                  onChange={(e) =>
                    setVideoEditorTarget((prev) =>
                      prev ? { ...prev, video_enabled: e.target.checked } : null
                    )
                  }
                  className="h-5 w-5 rounded border-emerald-400 text-emerald-700"
                />
              </label>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Video Link (YouTube, YouTube Shorts, Google Drive, Vimeo, Facebook, or TikTok)
                </label>
                <Input
                  type="url"
                  value={videoEditorTarget.video_url}
                  onChange={(e) =>
                    setVideoEditorTarget((prev) =>
                      prev ? { ...prev, video_url: e.target.value } : null
                    )
                  }
                  placeholder="https://youtu.be/... or https://drive.google.com/file/d/..."
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  YouTube &amp; Google Drive links embed natively inside Amanat ($0 bandwidth cost).
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Dignity &amp; Privacy Classification (Shown on Video Player)
                </label>
                <Select
                  value={videoEditorTarget.video_privacy_mode}
                  onChange={(e) =>
                    setVideoEditorTarget((prev) =>
                      prev
                        ? { ...prev, video_privacy_mode: e.target.value as VideoPrivacyMode }
                        : null
                    )
                  }
                >
                  <option value="identity_protected">
                    Privacy Protected (No Face Shown — Situation / Vendor / Location Only)
                  </option>
                  <option value="family_consented">
                    Family Consent Verified (Beneficiary Approved Personal Appearance)
                  </option>
                </Select>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVideoEditorTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={
                    savingVideo ||
                    (videoEditorTarget.video_enabled && !videoEditorTarget.video_url.trim())
                  }
                  onClick={async () => {
                    setSavingVideo(true);
                    try {
                      const payload = {
                        video_enabled: videoEditorTarget.video_enabled,
                        video_url: videoEditorTarget.video_url.trim() || null,
                        video_privacy_mode: videoEditorTarget.video_privacy_mode,
                      };
                      if (videoEditorTarget.type === 'campaign') {
                        await onUpdateCampaignVideo(videoEditorTarget.id, payload);
                      } else {
                        await onUpdateCaseVideo(videoEditorTarget.id, payload);
                      }
                      await onLogAudit({
                        actor_name: adminSession.actorName,
                        actor_role: actorRole,
                        action: payload.video_enabled ? 'VIDEO_ENABLED' : 'VIDEO_DISABLED',
                        target_code: videoEditorTarget.code,
                        details: payload.video_enabled
                          ? `${payload.video_privacy_mode} · ${payload.video_url}`
                          : 'Video content hidden from Landing Page',
                      });
                      setNotice(
                        payload.video_enabled
                          ? `Video Content turned ON for ${videoEditorTarget.code} — glowing Watch Video button is now live!`
                          : `Video Content turned OFF for ${videoEditorTarget.code}.`
                      );
                      setVideoEditorTarget(null);
                    } finally {
                      setSavingVideo(false);
                    }
                  }}
                >
                  <Save className="h-4 w-4" />
                  <span>{savingVideo ? 'Saving...' : 'Save Video Settings'}</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <BankReconcileModal
        isOpen={showBankReconcile}
        pendingDonations={pendingDonations}
        onClose={() => setShowBankReconcile(false)}
        onConfirmDonation={async (donationId) => {
          await onConfirmDonation(donationId);
        }}
        onLogAudit={async (action, targetCode, details) => {
          await onLogAudit({
            actor_name: adminSession.actorName,
            actor_role: actorRole,
            action,
            target_code: targetCode,
            details,
          });
        }}
      />

      {/* Universal Admin Attachment Lightbox Viewer (Receipts, Quotations, Evidence & Verifier Portraits) */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-3xl bg-white shadow-2xl border border-emerald-900/15 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-emerald-950 px-5 py-4 text-white">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold truncate">
                  {previewAttachment.title}
                </h3>
                {previewAttachment.subtitle && (
                  <p className="text-[11px] text-emerald-200/90 mt-0.5 line-clamp-2">
                    {previewAttachment.subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                aria-label="Close attachment preview"
                className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[260px]">
              <img
                src={previewAttachment.url}
                alt={previewAttachment.title}
                className="max-h-[70vh] w-auto max-w-full rounded-xl shadow-md border border-slate-200 bg-white object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-5 py-3.5 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={previewAttachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Full Size
                </a>
                <a
                  href={previewAttachment.url}
                  download={`${previewAttachment.title.replace(/[^a-z0-9-_]+/gi, '_')}.jpg`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              </div>
              <Button variant="primary" size="sm" onClick={() => setPreviewAttachment(null)}>
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}
      <AdminActionDialogHost />
    </div>
  );
}
