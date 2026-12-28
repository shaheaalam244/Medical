// Generated/committed contract types aligned with backend/openapi.yaml

interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  isPublished?: boolean;
}

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  meta?: ApiMeta;
  error?: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
  requestId: string;
}

type PublicStoreState =
  | 'missing_setup'
  | 'draft'
  | 'published_empty'
  | 'published_with_data'
  | 'api_error';

export interface PublicStoreInfo {
  storeName: string;
  storeNameHi: string;
  storeNameMr?: string;
  tagline: string;
  taglineHi: string;
  taglineMr?: string;
  locality?: string;
  localityHi?: string;
  localityMr?: string;
  lowStockThreshold?: number;
  businessType?: 'retail' | 'hospital';
  developerCredit?: string;
  officialNoticeUrl?: string;
  enableHindi?: boolean;
  enableMarathi?: boolean;
  showLanguageSwitch?: boolean;
  showCallButton?: boolean;
  showVisitBanner?: boolean;
  showQuickAccess?: boolean;
  quickAccessCards?: {
    priceList: boolean;
    saved: boolean;
    storeInfo: boolean;
    help: boolean;
  };
  heroLine1En?: string;
  heroLine1Hi?: string;
  heroLine1Mr?: string;
  heroLine2En?: string;
  heroLine2Hi?: string;
  heroLine2Mr?: string;
  searchPlaceholderEn?: string;
  searchPlaceholderHi?: string;
  searchPlaceholderMr?: string;
  popularSearches?: string[];
  noticeEnabled?: boolean;
  noticeTextEn?: string;
  noticeTextHi?: string;
  noticeTextMr?: string;
  showStaffButton?: boolean;
  staffButtonAction?: 'login' | 'call';
  isDemoMode?: boolean;
  latitude?: string;
  longitude?: string;
  locationConfirmed?: boolean;
  logoUrl: string | null;
  storePhotoUrl?: string | null;
  heroPhotoUrl?: string | null;
  visitPhotoUrl?: string | null;
  themeColor: string;
  defaultLanguage?: 'en' | 'hi';
  licenceHolderName: string;
  licensedAddress: string;
  licensedAddressHi: string;
  licensedAddressMr?: string;
  phone: string;
  whatsappNumber?: string;
  landmark?: string;
  landmarkHi?: string;
  landmarkMr?: string;
  cityDistrict?: string;
  statePin?: string;
  weeklySchedule?: {
    monday: string;
    tuesday: string;
    wednesday: string;
    thursday: string;
    friday: string;
    saturday: string;
    sunday: string;
  };
  email: string | null;
  openingHours: string;
  openingHoursHi: string;
  openingHoursMr?: string;
  openTime24?: string;
  closeTime24?: string;
  weeklyHolidays?: string;
  specialClosures?: string;
  beforeVisitEn?: string;
  beforeVisitHi?: string;
  beforeVisitMr?: string;
  beforeVisitSubEn?: string;
  beforeVisitSubHi?: string;
  beforeVisitSubMr?: string;
  mapUrl: string | null;
}

interface PublicLicence {
  id: string;
  licenceType: string;
  licenceNumber: string;
  issuedTo: string;
  issuingAuthority: string;
  validFrom: string | null;
  validUntil: string | null;
}

export type LicenceRegulatoryStatus =
  | 'active'
  | 'pending_verification'
  | 'suspended'
  | 'expired'
  | 'cancelled';

interface LicenceDocumentMeta {
  filename?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string;
}

export interface AdminLicenceItem {
  id: string;
  licenceType: string;
  licenceNumber: string;
  issuedTo: string;
  issuingAuthority: string;
  validFrom: string | null;
  validUntil: string | null;
  retentionFeeDue: string | null;
  hasDocument: boolean;
  documentMeta: LicenceDocumentMeta | null;
  documentHistory: LicenceDocumentMeta[];
  internalNotes: string;
  status: 'active' | 'archived';
  regulatoryStatus: LicenceRegulatoryStatus;
  isPubliclyVisible: boolean;
  archivedAt: string | null;
  archivedBy: string;
  archivedReason: string;
  archivedNotes: string;
  restoredAt: string | null;
  restoredBy: string;
  updatedBy: string;
  updatedAt: string;
  createdAt: string;
}

interface PublicPharmacist {
  id: string;
  name: string;
  nameHi?: string;
  nameMr?: string;
  registrationNumber: string;
  registrationCouncil?: string;
  qualification: string;
  dutyHours?: string;
  photoUrl: string | null;
  appointedDate: string | null;
}

interface PharmacistDayTiming {
  enabled: boolean;
  start: string;
  end: string;
}

export interface PharmacistDutySchedule {
  mode: 'same' | 'custom';
  workingDays: string[];
  startTime: string;
  endTime: string;
  dayTimings: Record<string, PharmacistDayTiming>;
  showOnPublicWebsite: boolean;
}

interface EmploymentHistoryEntry {
  action: 'appointed' | 'marked_former' | 'reappointed';
  date: string;
  reason?: string;
  actor: string;
}

export interface AdminPharmacistItem {
  id: string;
  name: string;
  registrationNumber: string;
  registrationCouncil: string;
  qualification: string;
  dutyHours: string;
  dutySchedule: PharmacistDutySchedule | null;
  photoUrl: string | null;
  appointmentStatus: 'active' | 'inactive' | 'archived';
  appointedDate: string | null;
  leftDate: string | null;
  leftReason: string;
  reappointedAt: string | null;
  employmentHistory: EmploymentHistoryEntry[];
  registrationIssueDate: string | null;
  registrationRenewalDate: string | null;
  internalNotes: string;
  hasCertificate: boolean;
  privateDocumentMeta: LicenceDocumentMeta | null;
  updatedBy: string;
  updatedAt: string;
  createdAt: string;
}

export interface ReviewStatus {
  lastReviewedAt: string | null;
  lastReviewedAtIst: string | null;
  lastInventoryUpdatedAt?: string | null;
  lastInventoryUpdatedAtIst?: string | null;
  daysSinceReview: number | null;
  daysRemaining?: number | null;
  reviewIntervalDays: number;
  reminderDays: number[];
  isStale: boolean;
  isReminderDue: boolean;
  reminderStage?: 'none' | 'due_in_2' | 'due_tomorrow' | 'due_today' | 'overdue' | 'pending_first';
  reminderMessage?: string | null;
  dueDate: string | null;
  dueDateIst?: string | null;
  reviewedBy?: string | null;
}

export interface PublicFAQ {
  id: string;
  questionEn: string;
  questionHi: string;
  questionMr?: string;
  answerEn: string;
  answerHi: string;
  answerMr?: string;
}

export interface PublicCategory {
  id: string;
  name: string;
  nameHindi: string;
  nameMarathi?: string;
  slug: string;
  image: string;
  backgroundColor: string;
  displayOrder: number;
  isFeatured: boolean;
  productCount?: number;
}

export interface PublicStorePayload {
  state: PublicStoreState;
  isPublished: boolean;
  isAuthenticatedPreview?: boolean;
  totalProducts?: number;
  errorMessage?: string;
  store?: PublicStoreInfo;
  licences?: PublicLicence[];
  pharmacists?: PublicPharmacist[];
  faqs?: PublicFAQ[];
  categories?: PublicCategory[];
  uncategorizedCount?: number;
  review?: ReviewStatus;
}

export interface PublicMedicineItem {
  id: string;
  sku: string;
  medicineName: string;
  genericName?: string;
  brandName?: string;
  hindiAliases?: string;
  salt: string;
  strength: string;
  form: string;
  manufacturer: string;
  packSize: string;
  unit: string;
  categorySlug?: string;
  imageUrl?: string;
  isFeatured?: boolean;
  homepageOrder?: number;
  prescriptionRequired?: boolean;
  availableQuantity: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  mrpPaise: number;
  sellingPricePaise: number;
}

export interface AdminUserInfo {
  id: string;
  username: string;
  displayName: string;
  role?: 'owner' | 'manager' | 'staff';
  preferredLanguage?: 'en' | 'hi';
  mustChangePassword: boolean;
  lastLoginAt?: string | null;
}
