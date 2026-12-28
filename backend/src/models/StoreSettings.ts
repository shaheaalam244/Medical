import mongoose, { Schema, Document } from 'mongoose';

export interface IStoreSettings extends Document {
  singletonKey: string;
  storeName: string;
  storeNameHi: string;
  storeNameMr: string;
  tagline: string;
  taglineHi: string;
  taglineMr: string;
  logoFilename: string | null;
  faviconFilename: string | null;
  themeColor: string;
  defaultLanguage: 'en' | 'hi';
  storePhotoFilename: string | null;
  interiorPhotoFilename: string | null;
  heroPhotoFilename: string | null;
  visitPhotoFilename: string | null;
  latitude: string;
  longitude: string;
  location?: {
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    source: 'gps' | 'manual';
    confirmed: boolean;
    updatedAt: Date | null;
    updatedBy: string;
  };
  locality: string;
  localityHi: string;
  localityMr: string;
  lowStockThreshold: number;
  businessType: 'retail' | 'hospital';
  developerCredit: string;
  officialNoticeUrl: string;
  enableHindi?: boolean;
  enableMarathi?: boolean;
  showLanguageSwitch: boolean;
  showCallButton: boolean;
  showVisitBanner: boolean;
  showQuickAccess: boolean;
  quickAccessCards: {
    priceList: boolean;
    saved: boolean;
    storeInfo: boolean;
    help: boolean;
  };
  heroLine1En: string;
  heroLine1Hi: string;
  heroLine1Mr: string;
  heroLine2En: string;
  heroLine2Hi: string;
  heroLine2Mr: string;
  searchPlaceholderEn: string;
  searchPlaceholderHi: string;
  searchPlaceholderMr: string;
  popularSearches: string[];
  noticeEnabled: boolean;
  noticeTextEn: string;
  noticeTextHi: string;
  noticeTextMr: string;
  showStaffButton: boolean;
  staffButtonAction: 'login' | 'call';
  ownerName: string;
  licenceHolderName: string;
  licensedAddress: string;
  licensedAddressHi: string;
  licensedAddressMr: string;
  city: string;
  district: string;
  stateName: string;
  pinCode: string;
  altPhone: string;
  whatsappNumber: string;
  is24Hours: boolean;
  specialHolidays: string;
  temporaryClosure: boolean;
  structuredHours: Record<string, { open: boolean; openTime: string; closeTime: string }> | null;
  landmark: string;
  landmarkHi: string;
  landmarkMr: string;
  cityDistrict: string;
  statePin: string;
  weeklySchedule: {
    monday: string;
    tuesday: string;
    wednesday: string;
    thursday: string;
    friday: string;
    saturday: string;
    sunday: string;
  };
  phone: string;
  email: string;
  openingHours: string;
  openingHoursHi: string;
  openingHoursMr: string;
  openTime24: string;
  closeTime24: string;
  weeklyHolidays: string;
  specialClosures: string;
  beforeVisitEn: string;
  beforeVisitHi: string;
  beforeVisitMr: string;
  beforeVisitSubEn: string;
  beforeVisitSubHi: string;
  beforeVisitSubMr: string;
  mapUrl: string;
  reviewIntervalDays: number;
  reviewReminderDays: number[];
  isPublished: boolean;
  activeInventoryVersion: number;
  lastReviewedAt: Date | null;
  lastReviewedBy: string | null;
  lastInventoryUpdatedAt: Date | null;
  lastPublicDataUpdatedAt: Date | null;
  expiryAlertSettings?: {
    enabled: boolean;
    intervals: number[];
    dashboardAlerts: boolean;
    emailAlerts: boolean;
    recipients: string;
    defaultFilter: string;
    dailySummary: boolean;
  };
  updatedBy: string;
  translations?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const StoreSettingsSchema = new Schema<IStoreSettings>(
  {
    singletonKey: { type: String, required: true, unique: true, default: 'STORE_SINGLETON' },
    storeName: { type: String, default: '' },
    storeNameHi: { type: String, default: '' },
    storeNameMr: { type: String, default: '' },
    tagline: { type: String, default: '' },
    taglineHi: { type: String, default: '' },
    taglineMr: { type: String, default: '' },
    logoFilename: { type: String, default: null },
    faviconFilename: { type: String, default: null },
    themeColor: { type: String, default: '#063E40' },
    defaultLanguage: { type: String, enum: ['en', 'hi'], default: 'en' },
    storePhotoFilename: { type: String, default: null },
    interiorPhotoFilename: { type: String, default: null },
    heroPhotoFilename: { type: String, default: null },
    visitPhotoFilename: { type: String, default: null },
    latitude: { type: String, default: '' },
    longitude: { type: String, default: '' },
    location: {
      type: {
        latitude: { type: Number, default: null },
        longitude: { type: Number, default: null },
        accuracy: { type: Number, default: null },
        source: { type: String, enum: ['gps', 'manual'], default: 'manual' },
        confirmed: { type: Boolean, default: false },
        updatedAt: { type: Date, default: null },
        updatedBy: { type: String, default: '' },
      },
      default: {
        latitude: null,
        longitude: null,
        accuracy: null,
        source: 'manual',
        confirmed: false,
        updatedAt: null,
        updatedBy: '',
      },
    },
    locality: { type: String, default: '' },
    localityHi: { type: String, default: '' },
    localityMr: { type: String, default: '' },
    lowStockThreshold: { type: Number, default: 5, min: 0, max: 500 },
    businessType: { type: String, enum: ['retail', 'hospital'], default: 'retail' },
    developerCredit: { type: String, default: '' },
    officialNoticeUrl: {
      type: String,
      default:
        'https://information.up.gov.in/admin/UploadDocument/OtherPress/compressed_3c9436ef-2fba-4503-9d72-81340ec9eba5.pdf',
    },
    enableHindi: { type: Boolean, default: undefined },
    enableMarathi: { type: Boolean, default: false },
    showLanguageSwitch: { type: Boolean, default: true },
    showCallButton: { type: Boolean, default: true },
    showVisitBanner: { type: Boolean, default: true },
    showQuickAccess: { type: Boolean, default: true },
    quickAccessCards: {
      type: {
        priceList: { type: Boolean, default: true },
        saved: { type: Boolean, default: true },
        storeInfo: { type: Boolean, default: true },
        help: { type: Boolean, default: true },
      },
      default: { priceList: true, saved: true, storeInfo: true, help: true },
    },
    heroLine1En: { type: String, default: 'Find medicines' },
    heroLine1Hi: { type: String, default: 'अपने नज़दीक' },
    heroLine1Mr: { type: String, default: 'तुमच्या जवळ' },
    heroLine2En: { type: String, default: 'near you.' },
    heroLine2Hi: { type: String, default: 'दवाइयाँ खोजें।' },
    heroLine2Mr: { type: String, default: 'औषधे शोधा.' },
    searchPlaceholderEn: { type: String, default: 'Medicine name or salt' },
    searchPlaceholderHi: { type: String, default: 'दवा का नाम या साल्ट लिखें' },
    searchPlaceholderMr: { type: String, default: 'औषधाचे नाव किंवा सॉल्ट लिहा' },
    popularSearches: { type: [String], default: ['Dolo 650', 'Vitamin C', 'ORS'] },
    noticeEnabled: { type: Boolean, default: true },
    noticeTextEn: { type: String, default: '' },
    noticeTextHi: { type: String, default: '' },
    noticeTextMr: { type: String, default: '' },
    showStaffButton: { type: Boolean, default: true },
    staffButtonAction: { type: String, enum: ['login', 'call'], default: 'login' },
    ownerName: { type: String, default: '' },
    licenceHolderName: { type: String, default: '' },
    licensedAddress: { type: String, default: '' },
    licensedAddressHi: { type: String, default: '' },
    licensedAddressMr: { type: String, default: '' },
    city: { type: String, default: '' },
    district: { type: String, default: '' },
    stateName: { type: String, default: '' },
    pinCode: { type: String, default: '' },
    altPhone: { type: String, default: '' },
    whatsappNumber: { type: String, default: '' },
    is24Hours: { type: Boolean, default: false },
    specialHolidays: { type: String, default: '' },
    temporaryClosure: { type: Boolean, default: false },
    structuredHours: { type: Schema.Types.Mixed, default: null },
    landmark: { type: String, default: '' },
    landmarkHi: { type: String, default: '' },
    landmarkMr: { type: String, default: '' },
    cityDistrict: { type: String, default: '' },
    statePin: { type: String, default: '' },
    weeklySchedule: {
      type: {
        monday: { type: String, default: '' },
        tuesday: { type: String, default: '' },
        wednesday: { type: String, default: '' },
        thursday: { type: String, default: '' },
        friday: { type: String, default: '' },
        saturday: { type: String, default: '' },
        sunday: { type: String, default: '' },
      },
      default: {
        monday: '',
        tuesday: '',
        wednesday: '',
        thursday: '',
        friday: '',
        saturday: '',
        sunday: '',
      },
    },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    openingHours: { type: String, default: '' },
    openingHoursHi: { type: String, default: '' },
    openingHoursMr: { type: String, default: '' },
    openTime24: { type: String, default: '09:00' },
    closeTime24: { type: String, default: '21:00' },
    weeklyHolidays: { type: String, default: '' },
    specialClosures: { type: String, default: '' },
    beforeVisitEn: {
      type: String,
      default:
        'Please bring a valid prescription for prescription medicines. Medicine prices and availability may change. Contact the store before visiting to confirm current stock.',
    },
    beforeVisitHi: {
      type: String,
      default:
        'कृपया प्रिस्क्रिप्शन दवाओं के लिए वैध प्रिस्क्रिप्शन साथ लाएँ। दवाओं की कीमत और उपलब्धता बदल सकती है। आने से पहले स्टॉक की पुष्टि के लिए स्टोर से संपर्क करें।',
    },
    beforeVisitMr: {
      type: String,
      default:
        'कृपया प्रिस्क्रिप्शन औषधांसाठी वैध प्रिस्क्रिप्शन सोबत आणा. औषधांच्या किमती आणि उपलब्धता बदलू शकतात. स्टोअरला भेट देण्यापूर्वी सध्याचा साठा तपासण्यासाठी संपर्क साधा.',
    },
    beforeVisitSubEn: {
      type: String,
      default: 'Medicines are supplied directly at the pharmacy.',
    },
    beforeVisitSubHi: {
      type: String,
      default: 'दवाइयाँ सीधे फार्मेसी काउंटर पर दी जाती हैं।',
    },
    beforeVisitSubMr: {
      type: String,
      default: 'औषधे थेट फार्मसी काउंटरवर दिली जातात.',
    },
    mapUrl: { type: String, default: '' },
    reviewIntervalDays: { type: Number, default: 7, min: 1, max: 30 },
    reviewReminderDays: { type: [Number], default: [5, 6] },
    isPublished: { type: Boolean, default: false },
    activeInventoryVersion: { type: Number, default: 1, min: 1 },
    lastReviewedAt: { type: Date, default: null },
    lastReviewedBy: { type: String, default: null },
    lastInventoryUpdatedAt: { type: Date, default: null },
    lastPublicDataUpdatedAt: { type: Date, default: null },
    expiryAlertSettings: {
      type: {
        enabled: { type: Boolean, default: true },
        intervals: { type: [Number], default: [90, 60, 30, 15, 7, 1, 0] },
        dashboardAlerts: { type: Boolean, default: true },
        emailAlerts: { type: Boolean, default: false },
        recipients: { type: String, default: '' },
        defaultFilter: { type: String, default: '30' },
        dailySummary: { type: Boolean, default: true },
      },
      default: {
        enabled: true,
        intervals: [90, 60, 30, 15, 7, 1, 0],
        dashboardAlerts: true,
        emailAlerts: false,
        recipients: '',
        defaultFilter: '30',
        dailySummary: true,
      },
    },
    updatedBy: { type: String, default: 'system' },
    translations: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

export const StoreSettings = mongoose.model<IStoreSettings>('StoreSettings', StoreSettingsSchema);
