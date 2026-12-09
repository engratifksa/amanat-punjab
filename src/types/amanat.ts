export type UserRole = 'donor' | 'beneficiary' | 'verifier' | 'admin';

export type AppDataMode = 'real' | 'training';

export type CampaignCategory =
  | 'daughter_marriage'
  | 'health'
  | 'education'
  | 'ration_food'
  | 'emergency_relief';

export type CaseCategory =
  | 'daughter_marriage'
  | 'health'
  | 'education'
  | 'ration_food'
  | 'clothing';

export type FundingType = 'zakat_eligible' | 'sadaqah_general';

export type VideoPrivacyMode = 'identity_protected' | 'family_consented';

export type CampaignStatus =
  | 'draft'
  | 'active'
  | 'fully_funded'
  | 'disbursed_to_vendor'
  | 'paused';

export type CaseStatus =
  | 'draft'
  | 'pending_admin_review'
  | 'pending_field_visit'
  | 'field_verified'
  | 'partial_approved'
  | 'approved'
  | 'funded'
  | 'disbursed_to_vendor'
  | 'rejected';

export type PaymentChannel =
  | 'raast'
  | 'jazzcash'
  | 'easypaisa'
  | 'bank_transfer'
  | 'international_wire';

export type DonationStatus =
  | 'pledged_pending_verify'
  | 'partial_approved'
  | 'confirmed'
  | 'paid_to_vendor'
  | 'rejected';

export type OfficerPermissionTier = 'partial_approve' | 'full_approve';

export interface AdminOfficer {
  id: string;
  full_name: string;
  cnic_number: string;
  phone: string;
  whatsapp_phone?: string | null;
  email: string;
  username: string;
  password_hash: string;
  permission_tier: OfficerPermissionTier;
  district_scope: string; // 'all' or specific Punjab district name
  max_approval_pkr: number | null; // null = unlimited (for full_approve)
  telegram_chat_id?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface AdminAuditLog {
  id: string;
  actor_name: string;
  actor_role: 'master_admin' | 'officer_partial' | 'officer_full';
  action: string;
  target_code: string;
  details: string;
  created_at: string;
}

export interface AdminSessionInfo {
  role: 'master_admin' | 'officer';
  actorName: string;
  officer?: AdminOfficer | null;
}

export interface Profile {
  id: string;
  auth_user_id?: string | null;
  email?: string | null;
  full_name: string;
  phone: string;
  role: UserRole;
  district: string;
  tehsil: string;
  cnic_hash: string;
  is_accredited_verifier: boolean;
  verifier_applied?: boolean;
  verifier_badge_title: string | null;
  verifier_qr_secret?: string | null;
  photo_url?: string | null;
  cnic_number?: string | null;
  telegram_chat_id?: string | null;
  whatsapp_phone?: string | null;
  trusted_device_hash?: string | null;
  is_frozen?: boolean;
  frozen_reason?: string | null;
  is_demo?: boolean;
}

export interface CrowdfundingCampaign {
  id: string;
  campaign_code: string;
  title_en: string;
  title_ur: string;
  summary_en: string;
  summary_ur: string;
  category: CampaignCategory;
  funding_type: FundingType;
  district: string;
  target_amount_pkr: number;
  collected_amount_pkr: number;
  pledged_amount_pkr: number;
  donor_count: number;
  vendor_name: string;
  vendor_invoice_url: string;
  disbursement_receipt_url: string | null;
  deadline_date: string;
  status: CampaignStatus;
  created_at: string;
  video_enabled?: boolean;
  video_url?: string | null;
  video_privacy_mode?: VideoPrivacyMode;
  invoice_trust_score?: number | null;
  invoice_ai_summary?: string | null;
  is_demo?: boolean;
}

export interface WelfareCase {
  id: string;
  case_code: string;
  category: CaseCategory;
  funding_type: FundingType;
  district: string;
  tehsil: string;
  anonymized_story_en: string;
  anonymized_story_ur: string;
  target_amount_pkr: number;
  raised_amount_pkr: number;
  pledged_amount_pkr: number;
  status: CaseStatus;
  beneficiary_id: string | null;
  assigned_verifier_id: string | null;
  vendor_name: string;
  vendor_type: string;
  vendor_invoice_url: string;
  disbursement_receipt_url: string | null;
  created_at: string;
  // Strictly Confidential — NEVER shown on public donor cards; visible only to Admin & Approved Assigned Field Verifier
  beneficiary_name?: string;
  beneficiary_cnic?: string;
  beneficiary_phone?: string;
  beneficiary_lat?: number | null;
  beneficiary_lng?: number | null;
  beneficiary_address_note?: string;
  beneficiary_account_email?: string;
  rejection_reason?: string | null;
  visit_handshake_pin?: string | null;
  prior_application_count?: number;
  prior_served_pkr?: number;
  prior_case_codes?: string | null;
  partial_approved_by?: string | null;
  video_enabled?: boolean;
  video_url?: string | null;
  video_privacy_mode?: VideoPrivacyMode;
  invoice_trust_score?: number | null;
  invoice_ai_summary?: string | null;
  submitter_device_hash?: string | null;
  is_demo?: boolean;
}

export type VerifierRecommendation =
  | 'highly_deserving'
  | 'moderate_need'
  | 'revisit_needed'
  | 'not_eligible';

export type DeviceIntegrityStatus =
  | 'trusted_device'
  | 'unregistered_device'
  | 'same_device_hardware'
  | 'impossible_travel';

export interface FieldVerification {
  id: string;
  case_id: string;
  verifier_id: string;
  visit_notes: string;
  recommendation?: VerifierRecommendation | null;
  household_members: number;
  monthly_income_pkr: number;
  evidence_urls: string[];
  gps_tehsil_tag: string;
  verifier_lat?: number | null;
  verifier_lng?: number | null;
  distance_from_applicant_km?: number | null;
  verified_at: string;
  synced?: boolean;
  handshake_pin_verified?: boolean;
  verifier_device_hash?: string | null;
  device_integrity_status?: DeviceIntegrityStatus | null;
  device_integrity_note?: string | null;
  is_demo?: boolean;
}

export interface Donation {
  id: string;
  donor_id: string | null;
  donor_email?: string | null;
  case_id: string | null;
  campaign_id: string | null;
  amount_pkr: number;
  payment_channel: PaymentChannel;
  transaction_ref: string;
  payment_proof_url: string | null;
  status: DonationStatus;
  receipt_qr_hash: string;
  created_at: string;
  donor_note?: string;
  rejection_reason?: string | null;
  payment_proof_hash?: string | null;
  normalized_tx_ref?: string | null;
  receipt_dhash?: string | null;
  receipt_trust_score?: number | null;
  receipt_ai_verdict?: 'high_trust' | 'needs_review' | 'quarantined' | 'blocked' | null;
  receipt_ai_summary?: string | null;
  partial_approved_by?: string | null;
  video_enabled?: boolean;
  video_url?: string | null;
  video_privacy_mode?: VideoPrivacyMode;
  invoice_trust_score?: number | null;
  invoice_ai_summary?: string | null;
  is_demo?: boolean;
}

export interface AuthUserSession {
  id: string;
  email: string;
  full_name: string;
  role: 'donor' | 'beneficiary' | 'verifier';
  provider: 'google' | 'email';
  district: string;
  tehsil: string;
  phone?: string | null;
  whatsapp_phone?: string | null;
  profile_id?: string;
}

export interface DonationTarget {
  type: 'campaign' | 'case';
  id: string;
  code: string;
  title_en: string;
  title_ur: string;
  district: string;
  vendor_name: string;
  vendor_invoice_url: string;
  funding_type: FundingType;
  target_amount_pkr: number;
  collected_amount_pkr: number;
  pledged_amount_pkr: number;
  status: string;
}

export interface SocialLinks {
  tiktok: string;
  facebook: string;
  x: string;
  youtube: string;
  whatsapp: string;
  email: string;
  telegram: string;
}

export interface EscrowAccountEntry {
  label: string;
  accountTitle: string;
  value: string;
}

export interface EscrowAccounts {
  raast: EscrowAccountEntry;
  jazzcash: EscrowAccountEntry;
  easypaisa: EscrowAccountEntry;
  bank_transfer: EscrowAccountEntry;
  international_wire: EscrowAccountEntry;
}

export interface TelegramSecurityConfig {
  botToken: string;
  chatId: string;
  requireRealTelegramOtp: boolean;
}

export interface EmailGatewayConfig {
  senderEmail: string;
  senderName: string;
  gmailAppPasswordConfigured: boolean;
  edgeFunctionUrl: string;
}

export interface SecurityControlsConfig {
  verifierInviteOnly: boolean;
  verifierInviteCode: string;
  turnstileSiteKey: string;
}

export interface WhatsAppGatewayConfig {
  enabled: boolean;
  gatewayUrl: string;
  apiKey: string;
  adminWhatsApp: string;
  adminOtpWhatsApp?: string;
}

export interface AppSettings {
  id: 'global';
  app_mode?: AppDataMode;
  social_links: SocialLinks;
  escrow_accounts: EscrowAccounts;
  telegram_config: TelegramSecurityConfig;
  email_gateway?: EmailGatewayConfig;
  whatsapp_gateway?: WhatsAppGatewayConfig;
  security_controls?: SecurityControlsConfig;
  admin_password_hash: string;
  recovery_code_hash?: string | null;
  recovery_expires_at?: string | null;
  updated_at: string;
}

export type NotificationEventType =
  | 'case_submitted'
  | 'field_verified'
  | 'case_approved_live'
  | 'campaign_launched'
  | 'donation_pledged'
  | 'funding_milestone'
  | 'fully_funded_locked'
  | 'disbursed_to_vendor';

export type NotificationAudience = 'donor' | 'beneficiary' | 'both';

export type ChannelDeliveryState = 'delivered' | 'queued' | 'preview' | 'failed';

export interface NotificationSubscription {
  id: string;
  role: 'donor' | 'beneficiary';
  case_id: string | null;
  campaign_id: string | null;
  email: string | null;
  telegram_chat_id: string | null;
  whatsapp_phone?: string | null;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  event_type: NotificationEventType;
  audience: NotificationAudience;
  target_code: string;
  case_id: string | null;
  campaign_id: string | null;
  milestone_pct: number | null;
  title_en: string;
  title_ur: string;
  body_en: string;
  body_ur: string;
  email_subject: string;
  email_html: string;
  telegram_text: string;
  recipient_emails: string[];
  recipient_telegram_ids: string[];
  channels_status: {
    app: ChannelDeliveryState;
    email: ChannelDeliveryState;
    telegram: ChannelDeliveryState;
    whatsapp?: ChannelDeliveryState;
  };
  read: boolean;
  created_at: string;
  dismissed_by_emails?: string[];
  read_by_emails?: string[];
}
