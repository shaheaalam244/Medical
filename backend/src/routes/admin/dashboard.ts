import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AuthenticatedRequest, requireAdminAuth, requireRole } from '../../middleware/auth.js';
import { AdminUser } from '../../models/AdminUser.js';
import { Session } from '../../models/Session.js';
import { Category } from '../../models/Category.js';
import { Product } from '../../models/Product.js';
import { Batch } from '../../models/Batch.js';
import { ImportJob } from '../../models/ImportJob.js';
import { AuditEvent } from '../../models/AuditEvent.js';
import { Licence } from '../../models/Licence.js';
import { Pharmacist } from '../../models/Pharmacist.js';
import { InventoryReview } from '../../models/InventoryReview.js';
import { StoreSettings } from '../../models/StoreSettings.js';
import { buildStoreFrontPayload, ensureStoreSettings } from '../../services/store.js';
import { recordAuditEvent } from '../../services/audit.js';
import { resolvePublicImageUrl, savePublicImage } from '../../services/uploads.js';
import { computeReviewStatus } from '../../utils/date.js';
import { contrastRatioWithWhite, hashPassword, isPermittedMapUrl } from '../../utils/security.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';
import { zCleanString } from '../../utils/normalize.js';
import {
  syncBilingualField,
  syncMarathiField,
  translateEnglishToHindi,
  translateEnglishToMarathi,
  TranslationMetaMap,
  TranslationMode,
} from '../../services/translation.js';
import { FAQ } from '../../models/FAQ.js';

export const adminDashboardRouter = Router();
adminDashboardRouter.use(requireAdminAuth);

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

adminDashboardRouter.get('/dashboard', async (_req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [
    totalProducts,
    stockRows,
    expiringBatchesCount,
    expiredBatchesCount,
    expiryQueue,
    latestImport,
    recentAudit,
    activeLicencesCount,
    activePharmacistsCount,
    pharmacistPhotoCount,
  ] = await Promise.all([
    Product.countDocuments({ inventoryVersion: ver, status: 'active', isDeleted: { $ne: true } }),
    Product.aggregate([
      { $match: { inventoryVersion: ver, status: 'active', isDeleted: { $ne: true } } },
      {
        $lookup: {
          from: Batch.collection.name,
          let: { prodId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$productId', '$$prodId'] },
                    { $eq: ['$inventoryVersion', ver] },
                  ],
                },
              },
            },
            { $sort: { expiryDate: 1 } },
          ],
          as: 'allBatches',
        },
      },
      {
        $project: {
          sku: 1,
          medicineName: 1,
          imageUrl: 1,
          packSize: 1,
          unit: 1,
          salt: 1,
          manufacturer: 1,
          mrpPaise: 1,
          sellingPricePaise: 1,
          isPublished: 1,
          lowStockThreshold: 1,
          updatedAt: 1,
          allBatches: 1,
        },
      },
    ]),
    Batch.countDocuments({
      inventoryVersion: ver,
      status: 'active',
      quantity: { $gt: 0 },
      expiryDate: { $gt: now, $lte: soon },
    }),
    Batch.countDocuments({
      inventoryVersion: ver,
      status: 'active',
      quantity: { $gt: 0 },
      expiryDate: { $lte: now },
    }),
    Batch.find({
      inventoryVersion: ver,
      status: 'active',
      quantity: { $gt: 0 },
      expiryDate: { $lte: soon },
    })
      .sort({ expiryDate: 1 })
      .limit(20)
      .lean(),
    ImportJob.findOne().sort({ createdAt: -1 }).lean(),
    AuditEvent.find({
      action: {
        $in: [
          'medicine.created',
          'medicine.updated',
          'medicine.deleted',
          'medicine.restored',
          'batch.created',
          'batch.stock_adjusted',
          'batch.status_updated',
          'price.changed',
          'import.committed',
          'bulk_import.committed',
          'import.rolled_back',
          'settings.updated',
          'store.published',
          'licence.created',
          'licence.updated',
          'pharmacist.created',
          'pharmacist.updated',
        ],
      },
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    Licence.countDocuments({ status: 'active' }),
    Pharmacist.countDocuments({ appointmentStatus: 'active' }),
    Pharmacist.countDocuments({ appointmentStatus: 'active', photoFilename: { $ne: null } }),
  ]);

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let draftCount = 0;
  let missingPriceCount = 0;
  let incompleteDetailsCount = 0;
  let noBatchCount = 0;

  interface ActionMedItem {
    id: string;
    sku: string;
    medicineName: string;
    imageUrl: string;
    packSize: string;
    unit: string;
    availableQuantity: number;
    nearestExpiry: Date | null;
    hasBatches: boolean;
    status: string;
    missingReason?: string;
  }

  const outOfStockItems: ActionMedItem[] = [];
  const lowStockItems: {
    id: string;
    sku: string;
    medicineName: string;
    imageUrl: string;
    packSize: string;
    unit: string;
    quantity: number;
    lowStockThreshold: number;
    shortage: number;
    nearestExpiry: Date | null;
    hasBatches: boolean;
    updatedAt: Date;
    primaryBatchId: string | null;
  }[] = [];
  const incompleteItems: ActionMedItem[] = [];
  const recentCandidates: {
    id: string;
    medicineName: string;
    imageUrl: string;
    sellingPricePaise: number;
    mrpPaise: number;
    availableQuantity: number;
    unit: string;
    updatedAt: Date;
  }[] = [];

  for (const row of stockRows) {
    const thresh = typeof row.lowStockThreshold === 'number' ? row.lowStockThreshold : globalThreshold;
    const batches = (row.allBatches as Array<{
      _id: unknown;
      status: string;
      expiryDate: Date;
      quantity: number;
    }>) || [];
    const saleable = batches.filter(
      (b) => b.status === 'active' && new Date(b.expiryDate) > now
    );
    const qty = saleable.reduce((sum, b) => sum + Number(b.quantity || 0), 0);
    const nearestExpiry = saleable[0]?.expiryDate || null;
    const primaryBatchId = saleable[0]?._id ? String(saleable[0]._id) : null;
    const hasBatches = batches.length > 0;
    const img = row.imageUrl ? resolvePublicImageUrl(row.imageUrl) : '';

    if (row.isPublished === false) draftCount++;
    if (!hasBatches) noBatchCount++;

    const missingReasons: string[] = [];
    if (Number(row.mrpPaise || 0) <= 0 || Number(row.sellingPricePaise || 0) <= 0) {
      missingPriceCount++;
      missingReasons.push('Missing price');
    }
    if (!row.salt?.trim() || !row.manufacturer?.trim() || !row.packSize?.trim()) {
      incompleteDetailsCount++;
      missingReasons.push('Missing details');
    }
    if (missingReasons.length > 0 && incompleteItems.length < 5) {
      incompleteItems.push({
        id: row._id.toString(),
        sku: row.sku,
        medicineName: row.medicineName,
        imageUrl: img,
        packSize: row.packSize || '',
        unit: row.unit || 'strip',
        availableQuantity: qty,
        nearestExpiry,
        hasBatches,
        status: row.isPublished === false ? 'Draft' : 'Incomplete',
        missingReason: missingReasons.join(' · '),
      });
    }

    if (qty <= 0) {
      outOfStockCount++;
      if (outOfStockItems.length < 5) {
        outOfStockItems.push({
          id: row._id.toString(),
          sku: row.sku,
          medicineName: row.medicineName,
          imageUrl: img,
          packSize: row.packSize || '',
          unit: row.unit || 'strip',
          availableQuantity: 0,
          nearestExpiry,
          hasBatches,
          status: 'Out of Stock',
        });
      }
    } else if (qty <= thresh) {
      lowStockCount++;
      if (lowStockItems.length < 5) {
        lowStockItems.push({
          id: row._id.toString(),
          sku: row.sku,
          medicineName: row.medicineName,
          imageUrl: img,
          packSize: row.packSize || '',
          unit: row.unit || 'strip',
          quantity: qty,
          lowStockThreshold: thresh,
          shortage: Math.max(1, thresh - qty + 1),
          nearestExpiry,
          hasBatches,
          updatedAt: row.updatedAt,
          primaryBatchId,
        });
      }
    } else {
      inStockCount++;
    }

    recentCandidates.push({
      id: row._id.toString(),
      medicineName: row.medicineName,
      imageUrl: img,
      sellingPricePaise: Number(row.sellingPricePaise || 0),
      mrpPaise: Number(row.mrpPaise || 0),
      availableQuantity: qty,
      unit: row.unit || 'strip',
      updatedAt: row.updatedAt,
    });
  }

  const recentlyUpdatedMedicines = recentCandidates
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);

  const expiryProdIds = Array.from(new Set(expiryQueue.map((b) => b.productId.toString())));
  const expiryProds = expiryProdIds.length
    ? await Product.find({ _id: { $in: expiryProdIds } })
        .select('medicineName imageUrl packSize unit')
        .lean()
    : [];
  const prodInfoMap = new Map(
    expiryProds.map((p) => [
      p._id.toString(),
      {
        medicineName: p.medicineName,
        imageUrl: p.imageUrl ? resolvePublicImageUrl(p.imageUrl) : '',
        packSize: p.packSize || '',
        unit: p.unit || 'strip',
      },
    ])
  );

  const expiringSoonItems: Array<{
    id: string;
    productId: string;
    medicineName: string;
    imageUrl: string;
    packSize: string;
    unit: string;
    batchNo: string;
    quantity: number;
    expiryDate: Date;
    isExpired: boolean;
  }> = [];
  const expiredItems: typeof expiringSoonItems = [];

  for (const b of expiryQueue) {
    const pid = b.productId.toString();
    const info = prodInfoMap.get(pid);
    const isExpired = b.expiryDate <= now;
    const item = {
      id: b._id.toString(),
      productId: pid,
      medicineName: info?.medicineName || b.sku,
      imageUrl: info?.imageUrl || '',
      packSize: info?.packSize || '',
      unit: info?.unit || 'strip',
      batchNo: b.batchNo,
      quantity: b.quantity,
      expiryDate: b.expiryDate,
      isExpired,
    };
    if (isExpired) {
      if (expiredItems.length < 5) expiredItems.push(item);
    } else if (expiringSoonItems.length < 5) {
      expiringSoonItems.push(item);
    }
  }

  const review = computeReviewStatus(
    settings.lastReviewedAt,
    settings.reviewIntervalDays,
    settings.reviewReminderDays,
    settings.lastInventoryUpdatedAt
  );
  if (!settings.isPublished) {
    review.isStale = false;
  }

  const checklist = {
    hasStoreName: Boolean(settings.storeName.trim()),
    hasLogo: Boolean(settings.logoFilename),
    hasAddressAndPhone: Boolean(settings.licensedAddress.trim() && settings.phone.trim()),
    hasLocation: Boolean(settings.location?.confirmed || (settings.latitude && settings.longitude)),
    hasOpeningHours: Boolean(settings.openingHours && settings.openingHours.trim()),
    hasActiveLicence: activeLicencesCount > 0,
    hasActivePharmacist: activePharmacistsCount > 0,
    hasPharmacistPhoto: pharmacistPhotoCount > 0,
    hasInventory: totalProducts > 0,
    hasReview: Boolean(settings.lastReviewedAt),
    isPublished: settings.isPublished,
  };

  return sendSuccess(res, {
    metrics: {
      totalMedicines: totalProducts,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      zeroStockCount: outOfStockCount,
      expiringBatchesCount,
      expiredBatchesCount,
      draftCount,
      missingPriceCount,
      incompleteDetailsCount,
      noBatchCount,
      activeInventoryVersion: ver,
    },
    review,
    latestImport: latestImport
      ? {
          id: latestImport._id.toString(),
          filename: latestImport.filename,
          mode: latestImport.mode,
          status: latestImport.status,
          summary: latestImport.summary,
          createdAt: latestImport.createdAt,
        }
      : null,
    checklist,
    lowStockItems,
    actionRequired: {
      outOfStock: { count: outOfStockCount, items: outOfStockItems },
      lowStock: { count: lowStockCount, items: lowStockItems },
      expiringSoon: { count: expiringBatchesCount, items: expiringSoonItems },
      expired: { count: expiredBatchesCount, items: expiredItems },
      incomplete: { count: incompleteItems.length, items: incompleteItems },
    },
    recentlyUpdatedMedicines,
    expiryQueue: [...expiredItems, ...expiringSoonItems],
    recentActivity: recentAudit.map((a) => ({
      id: a._id.toString(),
      action: a.action,
      entityType: a.entityType,
      summary: a.summary,
      actor: a.actor,
      createdAt: a.createdAt,
    })),
  });
});

adminDashboardRouter.get('/settings', async (_req, res) => {
  const settings = await ensureStoreSettings();
  return sendSuccess(res, {
    storeName: settings.storeName,
    storeNameHi: settings.storeNameHi,
    storeNameMr: settings.storeNameMr || '',
    tagline: settings.tagline,
    taglineHi: settings.taglineHi,
    taglineMr: settings.taglineMr || '',
    logoUrl: settings.logoFilename ? resolvePublicImageUrl(settings.logoFilename) : null,
    faviconUrl: settings.faviconFilename ? resolvePublicImageUrl(settings.faviconFilename) : null,
    storePhotoUrl: settings.storePhotoFilename
      ? resolvePublicImageUrl(settings.storePhotoFilename)
      : null,
    interiorPhotoUrl: settings.interiorPhotoFilename
      ? resolvePublicImageUrl(settings.interiorPhotoFilename)
      : null,
    heroPhotoUrl: settings.heroPhotoFilename
      ? resolvePublicImageUrl(settings.heroPhotoFilename)
      : null,
    visitPhotoUrl: settings.visitPhotoFilename
      ? resolvePublicImageUrl(settings.visitPhotoFilename)
      : null,
    latitude: settings.latitude || '',
    longitude: settings.longitude || '',
    location: settings.location || {
      latitude: settings.latitude ? Number(settings.latitude) : null,
      longitude: settings.longitude ? Number(settings.longitude) : null,
      accuracy: null,
      source: 'manual',
      confirmed: Boolean(settings.latitude && settings.longitude),
      updatedAt: null,
      updatedBy: '',
    },
    themeColor: settings.themeColor,
    defaultLanguage: 'en',
    locality: settings.locality || '',
    localityHi: settings.localityHi || '',
    localityMr: settings.localityMr || '',
    lowStockThreshold: settings.lowStockThreshold ?? 5,
    businessType: settings.businessType || 'retail',
    developerCredit: settings.developerCredit || '',
    officialNoticeUrl: settings.officialNoticeUrl || '',
    enableHindi: settings.enableHindi !== false,
    enableMarathi: settings.enableMarathi === true,
    showLanguageSwitch: settings.showLanguageSwitch !== false,
    showCallButton: settings.showCallButton !== false,
    showVisitBanner: settings.showVisitBanner !== false,
    showQuickAccess: settings.showQuickAccess !== false,
    quickAccessCards: settings.quickAccessCards || {
      priceList: true,
      saved: true,
      storeInfo: true,
      help: true,
    },
    heroLine1En: settings.heroLine1En || 'Find medicines',
    heroLine1Hi: settings.heroLine1Hi || 'अपने नज़दीक',
    heroLine1Mr: settings.heroLine1Mr || 'तुमच्या जवळ',
    heroLine2En: settings.heroLine2En || 'near you.',
    heroLine2Hi: settings.heroLine2Hi || 'दवाइयाँ खोजें।',
    heroLine2Mr: settings.heroLine2Mr || 'औषधे शोधा.',
    searchPlaceholderEn: settings.searchPlaceholderEn || 'Medicine name or salt',
    searchPlaceholderHi: settings.searchPlaceholderHi || 'दवा का नाम या साल्ट लिखें',
    searchPlaceholderMr: settings.searchPlaceholderMr || 'औषधाचे नाव किंवा सॉल्ट लिहा',
    popularSearches:
      Array.isArray(settings.popularSearches) && settings.popularSearches.length > 0
        ? settings.popularSearches
        : ['Dolo 650', 'Vitamin C', 'ORS'],
    noticeEnabled: settings.noticeEnabled !== false,
    noticeTextEn: settings.noticeTextEn || '',
    noticeTextHi: settings.noticeTextHi || '',
    noticeTextMr: settings.noticeTextMr || '',
    translations: settings.translations || {},
    showStaffButton: settings.showStaffButton !== false,
    staffButtonAction: settings.staffButtonAction || 'login',
    ownerName: settings.ownerName || '',
    licenceHolderName: settings.licenceHolderName,
    licensedAddress: settings.licensedAddress,
    licensedAddressHi: settings.licensedAddressHi,
    licensedAddressMr: settings.licensedAddressMr || '',
    city: settings.city || '',
    district: settings.district || '',
    stateName: settings.stateName || '',
    pinCode: settings.pinCode || '',
    phone: settings.phone,
    altPhone: settings.altPhone || '',
    whatsappNumber: settings.whatsappNumber || '',
    landmark: settings.landmark || '',
    landmarkHi: settings.landmarkHi || '',
    landmarkMr: settings.landmarkMr || '',
    cityDistrict: settings.cityDistrict || '',
    statePin: settings.statePin || '',
    is24Hours: Boolean(settings.is24Hours),
    specialHolidays: settings.specialHolidays || '',
    temporaryClosure: Boolean(settings.temporaryClosure),
    structuredHours: settings.structuredHours || null,
    weeklySchedule: settings.weeklySchedule || {
      monday: '',
      tuesday: '',
      wednesday: '',
      thursday: '',
      friday: '',
      saturday: '',
      sunday: '',
    },
    email: settings.email,
    openingHours: settings.openingHours,
    openingHoursHi: settings.openingHoursHi,
    openingHoursMr: settings.openingHoursMr || '',
    openTime24: settings.openTime24 || '09:00',
    closeTime24: settings.closeTime24 || '21:00',
    weeklyHolidays: settings.weeklyHolidays || '',
    specialClosures: settings.specialClosures || '',
    beforeVisitEn: settings.beforeVisitEn || '',
    beforeVisitHi: settings.beforeVisitHi || '',
    beforeVisitMr: settings.beforeVisitMr || '',
    beforeVisitSubEn: settings.beforeVisitSubEn || '',
    beforeVisitSubHi: settings.beforeVisitSubHi || '',
    beforeVisitSubMr: settings.beforeVisitSubMr || '',
    mapUrl: settings.mapUrl,
    reviewIntervalDays: settings.reviewIntervalDays,
    reviewReminderDays: settings.reviewReminderDays,
    isPublished: settings.isPublished,
    updatedBy: settings.updatedBy,
    updatedAt: settings.updatedAt,
  });
});

const UpdateSettingsSchema = z.object({
  storeName: zCleanString({ min: 2, max: 120, message: 'Store name is required' }),
  storeNameHi: zCleanString({ max: 120 }).default(''),
  storeNameMr: zCleanString({ max: 120 }).optional(),
  tagline: zCleanString({ max: 160 }).default(''),
  taglineHi: zCleanString({ max: 160 }).default(''),
  taglineMr: zCleanString({ max: 160 }).optional(),
  themeColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Theme color must be a 6-digit hex color'),
  defaultLanguage: z.enum(['en', 'hi']).optional(),
  locality: z.string().trim().max(120).optional(),
  localityHi: z.string().trim().max(120).optional(),
  localityMr: z.string().trim().max(120).optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(500).optional(),
  businessType: z.enum(['retail', 'hospital']).optional(),
  developerCredit: z.string().trim().max(160).optional(),
  officialNoticeUrl: z.string().trim().max(500).optional(),
  enableHindi: z.boolean().optional(),
  enableMarathi: z.boolean().optional(),
  showLanguageSwitch: z.boolean().optional(),
  showCallButton: z.boolean().optional(),
  showVisitBanner: z.boolean().optional(),
  showQuickAccess: z.boolean().optional(),
  quickAccessCards: z
    .object({
      priceList: z.boolean().default(true),
      saved: z.boolean().default(true),
      storeInfo: z.boolean().default(true),
      help: z.boolean().default(true),
    })
    .optional(),
  heroLine1En: z.string().trim().max(80).optional(),
  heroLine1Hi: z.string().trim().max(80).optional(),
  heroLine1Mr: z.string().trim().max(80).optional(),
  heroLine2En: z.string().trim().max(80).optional(),
  heroLine2Hi: z.string().trim().max(80).optional(),
  heroLine2Mr: z.string().trim().max(80).optional(),
  searchPlaceholderEn: z.string().trim().max(80).optional(),
  searchPlaceholderHi: z.string().trim().max(80).optional(),
  searchPlaceholderMr: z.string().trim().max(80).optional(),
  popularSearches: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  noticeEnabled: z.boolean().optional(),
  noticeTextEn: z.string().trim().max(240).optional(),
  noticeTextHi: z.string().trim().max(240).optional(),
  noticeTextMr: z.string().trim().max(240).optional(),
  showStaffButton: z.boolean().optional(),
  staffButtonAction: z.enum(['login', 'call']).optional(),
  latitude: z.string().trim().max(40).optional(),
  longitude: z.string().trim().max(40).optional(),
  ownerName: z.string().trim().max(120).optional(),
  licenceHolderName: z.string().trim().min(2, 'Licence holder name is required').max(120),
  licensedAddress: z.string().trim().min(5, 'Licensed address is required').max(300),
  licensedAddressHi: z.string().trim().max(300).default(''),
  licensedAddressMr: z.string().trim().max(300).optional(),
  city: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional(),
  stateName: z.string().trim().max(80).optional(),
  pinCode: z.string().trim().max(16).optional(),
  phone: z.string().trim().min(6, 'Phone number is required').max(30),
  altPhone: z.string().trim().max(30).optional(),
  whatsappNumber: z.string().trim().max(30).optional(),
  is24Hours: z.boolean().optional(),
  specialHolidays: z.string().trim().max(300).optional(),
  temporaryClosure: z.boolean().optional(),
  structuredHours: z
    .record(
      z.string(),
      z.object({
        open: z.boolean(),
        openTime: z.string().max(10),
        closeTime: z.string().max(10),
      })
    )
    .optional()
    .nullable(),
  landmark: z.string().trim().max(160).optional(),
  landmarkHi: z.string().trim().max(160).optional(),
  landmarkMr: z.string().trim().max(160).optional(),
  cityDistrict: z.string().trim().max(120).optional(),
  statePin: z.string().trim().max(120).optional(),
  weeklySchedule: z
    .object({
      monday: z.string().trim().max(80).default(''),
      tuesday: z.string().trim().max(80).default(''),
      wednesday: z.string().trim().max(80).default(''),
      thursday: z.string().trim().max(80).default(''),
      friday: z.string().trim().max(80).default(''),
      saturday: z.string().trim().max(80).default(''),
      sunday: z.string().trim().max(80).default(''),
    })
    .optional(),
  email: z.string().trim().email('Invalid email').or(z.literal('')).default(''),
  openingHours: z.string().trim().min(2, 'Opening hours are required').max(120),
  openingHoursHi: z.string().trim().max(120).default(''),
  openingHoursMr: z.string().trim().max(120).optional(),
  openTime24: z.string().trim().max(10).optional(),
  closeTime24: z.string().trim().max(10).optional(),
  weeklyHolidays: z.string().trim().max(120).optional(),
  specialClosures: z.string().trim().max(300).optional(),
  beforeVisitEn: z.string().trim().max(500).optional(),
  beforeVisitHi: z.string().trim().max(500).optional(),
  beforeVisitMr: z.string().trim().max(500).optional(),
  beforeVisitSubEn: z.string().trim().max(240).optional(),
  beforeVisitSubHi: z.string().trim().max(240).optional(),
  beforeVisitSubMr: z.string().trim().max(240).optional(),
  mapUrl: z.string().trim().max(500).default(''),
  reviewIntervalDays: z.coerce.number().int().min(1).max(30).default(7),
  isPublished: z.boolean().optional(),
});

adminDashboardRouter.put('/settings', async (req: AuthenticatedRequest, res) => {
  const parsed = UpdateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fields[issue.path.join('.')] = issue.message;
    }
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid store settings', fields);
  }

  const data = parsed.data;
  const contrast = contrastRatioWithWhite(data.themeColor);
  if (contrast === null || contrast < 4.5) {
    return sendError(res, 400, 'LOW_CONTRAST', 'Theme color must have at least 4.5:1 contrast with white text', {
      themeColor: 'Choose a darker color with >= 4.5:1 contrast against white',
    });
  }

  if (!isPermittedMapUrl(data.mapUrl)) {
    return sendError(res, 400, 'INVALID_URL', 'Map URL must be an http:// or https:// link', {
      mapUrl: 'Only http:// or https:// URLs are allowed',
    });
  }

  const settings = await ensureStoreSettings();
  const prevTrans: TranslationMetaMap =
    (settings.translations as TranslationMetaMap | undefined) || {};
  const nextTrans: TranslationMetaMap = { ...prevTrans };

  const runFieldSync = async (
    key: string,
    sourceText: string,
    currentHindi: string,
    incomingHindi: string | undefined,
    mode: TranslationMode
  ) => {
    const synced = await syncBilingualField({
      sourceText,
      currentHindi,
      incomingHindi,
      meta: prevTrans[key],
      mode,
    });
    nextTrans[key] = synced.meta;
    return synced.hindi;
  };

  const runFieldSyncMr = async (
    key: string,
    sourceText: string,
    currentMarathi: string,
    incomingMarathi: string | undefined,
    mode: TranslationMode
  ) => {
    const mrKey = `${key}Mr`;
    const synced = await syncMarathiField({
      sourceText,
      currentMarathi,
      incomingMarathi,
      meta: prevTrans[mrKey],
      mode,
    });
    nextTrans[mrKey] = synced.meta;
    return synced.marathi;
  };

  settings.storeName = data.storeName;
  settings.storeNameHi = await runFieldSync(
    'storeName',
    data.storeName,
    settings.storeNameHi,
    data.storeNameHi,
    'transliterate'
  );
  settings.storeNameMr = await runFieldSyncMr(
    'storeName',
    data.storeName,
    settings.storeNameMr || '',
    data.storeNameMr,
    'transliterate'
  );
  settings.tagline = data.tagline;
  settings.taglineHi = await runFieldSync(
    'tagline',
    data.tagline,
    settings.taglineHi,
    data.taglineHi,
    'translate'
  );
  settings.taglineMr = await runFieldSyncMr(
    'tagline',
    data.tagline,
    settings.taglineMr || '',
    data.taglineMr,
    'translate'
  );
  settings.themeColor = data.themeColor;
  if (typeof data.enableHindi === 'boolean') settings.enableHindi = data.enableHindi;
  if (typeof data.enableMarathi === 'boolean') settings.enableMarathi = data.enableMarathi;
  settings.defaultLanguage = 'en';
  if (typeof data.locality === 'string') {
    settings.locality = data.locality;
    settings.localityHi = await runFieldSync(
      'locality',
      data.locality,
      settings.localityHi,
      data.localityHi,
      'transliterate'
    );
    settings.localityMr = await runFieldSyncMr(
      'locality',
      data.locality,
      settings.localityMr || '',
      data.localityMr,
      'transliterate'
    );
  } else {
    if (typeof data.localityHi === 'string') settings.localityHi = data.localityHi;
    if (typeof data.localityMr === 'string') settings.localityMr = data.localityMr;
  }
  if (typeof data.lowStockThreshold === 'number') settings.lowStockThreshold = data.lowStockThreshold;
  if (data.businessType) settings.businessType = data.businessType;
  if (typeof data.developerCredit === 'string') settings.developerCredit = data.developerCredit;
  if (typeof data.officialNoticeUrl === 'string') settings.officialNoticeUrl = data.officialNoticeUrl;
  if (typeof data.showLanguageSwitch === 'boolean') settings.showLanguageSwitch = data.showLanguageSwitch;
  if (typeof data.showCallButton === 'boolean') settings.showCallButton = data.showCallButton;
  if (typeof data.showVisitBanner === 'boolean') settings.showVisitBanner = data.showVisitBanner;
  if (typeof data.showQuickAccess === 'boolean') settings.showQuickAccess = data.showQuickAccess;
  if (data.quickAccessCards) settings.quickAccessCards = data.quickAccessCards;
  if (typeof data.heroLine1En === 'string') {
    settings.heroLine1En = data.heroLine1En;
    settings.heroLine1Hi = await runFieldSync(
      'heroLine1',
      data.heroLine1En,
      settings.heroLine1Hi,
      data.heroLine1Hi,
      'translate'
    );
    settings.heroLine1Mr = await runFieldSyncMr(
      'heroLine1',
      data.heroLine1En,
      settings.heroLine1Mr || '',
      data.heroLine1Mr,
      'translate'
    );
  } else {
    if (typeof data.heroLine1Hi === 'string') settings.heroLine1Hi = data.heroLine1Hi;
    if (typeof data.heroLine1Mr === 'string') settings.heroLine1Mr = data.heroLine1Mr;
  }
  if (typeof data.heroLine2En === 'string') {
    settings.heroLine2En = data.heroLine2En;
    settings.heroLine2Hi = await runFieldSync(
      'heroLine2',
      data.heroLine2En,
      settings.heroLine2Hi,
      data.heroLine2Hi,
      'translate'
    );
    settings.heroLine2Mr = await runFieldSyncMr(
      'heroLine2',
      data.heroLine2En,
      settings.heroLine2Mr || '',
      data.heroLine2Mr,
      'translate'
    );
  } else {
    if (typeof data.heroLine2Hi === 'string') settings.heroLine2Hi = data.heroLine2Hi;
    if (typeof data.heroLine2Mr === 'string') settings.heroLine2Mr = data.heroLine2Mr;
  }
  if (typeof data.searchPlaceholderEn === 'string') {
    settings.searchPlaceholderEn = data.searchPlaceholderEn;
    settings.searchPlaceholderHi = await runFieldSync(
      'searchPlaceholder',
      data.searchPlaceholderEn,
      settings.searchPlaceholderHi,
      data.searchPlaceholderHi,
      'translate'
    );
    settings.searchPlaceholderMr = await runFieldSyncMr(
      'searchPlaceholder',
      data.searchPlaceholderEn,
      settings.searchPlaceholderMr || '',
      data.searchPlaceholderMr,
      'translate'
    );
  } else {
    if (typeof data.searchPlaceholderHi === 'string') settings.searchPlaceholderHi = data.searchPlaceholderHi;
    if (typeof data.searchPlaceholderMr === 'string') settings.searchPlaceholderMr = data.searchPlaceholderMr;
  }
  if (Array.isArray(data.popularSearches)) settings.popularSearches = data.popularSearches;
  if (typeof data.noticeEnabled === 'boolean') settings.noticeEnabled = data.noticeEnabled;
  if (typeof data.noticeTextEn === 'string') {
    settings.noticeTextEn = data.noticeTextEn;
    settings.noticeTextHi = await runFieldSync(
      'noticeText',
      data.noticeTextEn,
      settings.noticeTextHi,
      data.noticeTextHi,
      'translate'
    );
    settings.noticeTextMr = await runFieldSyncMr(
      'noticeText',
      data.noticeTextEn,
      settings.noticeTextMr || '',
      data.noticeTextMr,
      'translate'
    );
  } else {
    if (typeof data.noticeTextHi === 'string') settings.noticeTextHi = data.noticeTextHi;
    if (typeof data.noticeTextMr === 'string') settings.noticeTextMr = data.noticeTextMr;
  }
  if (typeof data.showStaffButton === 'boolean') settings.showStaffButton = data.showStaffButton;
  if (data.staffButtonAction) settings.staffButtonAction = data.staffButtonAction;
  if (typeof data.latitude === 'string') settings.latitude = data.latitude;
  if (typeof data.longitude === 'string') settings.longitude = data.longitude;
  if (typeof data.ownerName === 'string') settings.ownerName = data.ownerName;
  if (typeof data.city === 'string') settings.city = data.city;
  if (typeof data.district === 'string') settings.district = data.district;
  if (typeof data.stateName === 'string') settings.stateName = data.stateName;
  if (typeof data.pinCode === 'string') settings.pinCode = data.pinCode;
  if (typeof data.altPhone === 'string') settings.altPhone = data.altPhone;
  if (typeof data.is24Hours === 'boolean') settings.is24Hours = data.is24Hours;
  if (typeof data.specialHolidays === 'string') settings.specialHolidays = data.specialHolidays;
  if (typeof data.temporaryClosure === 'boolean') settings.temporaryClosure = data.temporaryClosure;
  if (data.structuredHours !== undefined) settings.structuredHours = data.structuredHours;
  if (data.city || data.district) {
    settings.cityDistrict = [data.city || settings.city, data.district || settings.district]
      .filter(Boolean)
      .join(', ');
  }
  if (data.stateName || data.pinCode) {
    settings.statePin = [data.stateName || settings.stateName, data.pinCode || settings.pinCode]
      .filter(Boolean)
      .join(' - ');
  }
  settings.licenceHolderName = data.licenceHolderName;
  settings.licensedAddress = data.licensedAddress;
  settings.licensedAddressHi = await runFieldSync(
    'licensedAddress',
    data.licensedAddress,
    settings.licensedAddressHi,
    data.licensedAddressHi,
    'transliterate'
  );
  settings.licensedAddressMr = await runFieldSyncMr(
    'licensedAddress',
    data.licensedAddress,
    settings.licensedAddressMr || '',
    data.licensedAddressMr,
    'transliterate'
  );
  settings.phone = data.phone;
  if (typeof data.whatsappNumber === 'string') settings.whatsappNumber = data.whatsappNumber;
  if (typeof data.landmark === 'string') {
    settings.landmark = data.landmark;
    settings.landmarkHi = await runFieldSync(
      'landmark',
      data.landmark,
      settings.landmarkHi,
      data.landmarkHi,
      'transliterate'
    );
    settings.landmarkMr = await runFieldSyncMr(
      'landmark',
      data.landmark,
      settings.landmarkMr || '',
      data.landmarkMr,
      'transliterate'
    );
  } else {
    if (typeof data.landmarkHi === 'string') settings.landmarkHi = data.landmarkHi;
    if (typeof data.landmarkMr === 'string') settings.landmarkMr = data.landmarkMr;
  }
  if (typeof data.cityDistrict === 'string') settings.cityDistrict = data.cityDistrict;
  if (typeof data.statePin === 'string') settings.statePin = data.statePin;
  if (data.weeklySchedule) settings.weeklySchedule = data.weeklySchedule;
  settings.email = data.email;
  settings.openingHours = data.openingHours;
  settings.openingHoursHi = await runFieldSync(
    'openingHours',
    data.openingHours,
    settings.openingHoursHi,
    data.openingHoursHi,
    'hours'
  );
  settings.openingHoursMr = await runFieldSyncMr(
    'openingHours',
    data.openingHours,
    settings.openingHoursMr || '',
    data.openingHoursMr,
    'hours'
  );
  if (typeof data.openTime24 === 'string') settings.openTime24 = data.openTime24;
  if (typeof data.closeTime24 === 'string') settings.closeTime24 = data.closeTime24;
  if (typeof data.weeklyHolidays === 'string') settings.weeklyHolidays = data.weeklyHolidays;
  if (typeof data.specialClosures === 'string') settings.specialClosures = data.specialClosures;
  if (typeof data.beforeVisitEn === 'string') {
    settings.beforeVisitEn = data.beforeVisitEn;
    settings.beforeVisitHi = await runFieldSync(
      'beforeVisit',
      data.beforeVisitEn,
      settings.beforeVisitHi,
      data.beforeVisitHi,
      'translate'
    );
    settings.beforeVisitMr = await runFieldSyncMr(
      'beforeVisit',
      data.beforeVisitEn,
      settings.beforeVisitMr || '',
      data.beforeVisitMr,
      'translate'
    );
  } else {
    if (typeof data.beforeVisitHi === 'string') settings.beforeVisitHi = data.beforeVisitHi;
    if (typeof data.beforeVisitMr === 'string') settings.beforeVisitMr = data.beforeVisitMr;
  }
  if (typeof data.beforeVisitSubEn === 'string') {
    settings.beforeVisitSubEn = data.beforeVisitSubEn;
    settings.beforeVisitSubHi = await runFieldSync(
      'beforeVisitSub',
      data.beforeVisitSubEn,
      settings.beforeVisitSubHi,
      data.beforeVisitSubHi,
      'translate'
    );
    settings.beforeVisitSubMr = await runFieldSyncMr(
      'beforeVisitSub',
      data.beforeVisitSubEn,
      settings.beforeVisitSubMr || '',
      data.beforeVisitSubMr,
      'translate'
    );
  } else {
    if (typeof data.beforeVisitSubHi === 'string') settings.beforeVisitSubHi = data.beforeVisitSubHi;
    if (typeof data.beforeVisitSubMr === 'string') settings.beforeVisitSubMr = data.beforeVisitSubMr;
  }
  settings.translations = nextTrans;
  settings.mapUrl = data.mapUrl;
  settings.reviewIntervalDays = data.reviewIntervalDays;
  if (typeof data.isPublished === 'boolean') {
    settings.isPublished = data.isPublished;
  }
  settings.lastPublicDataUpdatedAt = new Date();
  settings.updatedBy = req.auth!.username;
  await settings.save();

  await recordAuditEvent({
    action: 'settings.updated',
    entityType: 'StoreSettings',
    entityId: settings._id.toString(),
    summary: `Updated store settings (published=${settings.isPublished})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    storeName: settings.storeName,
    isPublished: settings.isPublished,
    themeColor: settings.themeColor,
    updatedAt: settings.updatedAt,
  });
});

adminDashboardRouter.post(
  '/settings/logo',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Logo image file is required');
    }
    try {
      const filename = await savePublicImage(req.file.buffer, 'logo');
      const settings = await ensureStoreSettings();
      settings.logoFilename = filename;
      settings.updatedBy = req.auth!.username;
      await settings.save();

      await recordAuditEvent({
        action: 'settings.logo_updated',
        entityType: 'StoreSettings',
        entityId: settings._id.toString(),
        summary: 'Uploaded new store logo',
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        url: resolvePublicImageUrl(filename),
        logoUrl: resolvePublicImageUrl(filename),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_IMAGE',
        err instanceof Error ? err.message : 'Unable to process image'
      );
    }
  }
);

adminDashboardRouter.post(
  '/settings/photo',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Store photo image file is required');
    }
    try {
      const filename = await savePublicImage(req.file.buffer, 'store');
      const settings = await ensureStoreSettings();
      settings.storePhotoFilename = filename;
      settings.updatedBy = req.auth!.username;
      await settings.save();

      await recordAuditEvent({
        action: 'settings.photo_updated',
        entityType: 'StoreSettings',
        entityId: settings._id.toString(),
        summary: 'Uploaded store premises photo',
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        url: resolvePublicImageUrl(filename),
        storePhotoUrl: resolvePublicImageUrl(filename),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_IMAGE',
        err instanceof Error ? err.message : 'Unable to process image'
      );
    }
  }
);

adminDashboardRouter.post(
  '/settings/hero-photo',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Hero banner image file is required');
    }
    try {
      const filename = await savePublicImage(req.file.buffer, 'store');
      const settings = await ensureStoreSettings();
      settings.heroPhotoFilename = filename;
      settings.updatedBy = req.auth!.username;
      await settings.save();

      await recordAuditEvent({
        action: 'settings.hero_photo_updated',
        entityType: 'StoreSettings',
        entityId: settings._id.toString(),
        summary: 'Uploaded homepage hero product photo',
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        heroPhotoUrl: resolvePublicImageUrl(filename),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_IMAGE',
        err instanceof Error ? err.message : 'Unable to process image'
      );
    }
  }
);

adminDashboardRouter.post(
  '/settings/favicon',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Favicon image file is required');
    try {
      const filename = await savePublicImage(req.file.buffer, 'logo');
      const settings = await ensureStoreSettings();
      settings.faviconFilename = filename;
      settings.updatedBy = req.auth!.username;
      await settings.save();
      return sendSuccess(res, { faviconUrl: resolvePublicImageUrl(filename) });
    } catch (err) {
      return sendError(res, 400, 'INVALID_IMAGE', err instanceof Error ? err.message : 'Unable to process image');
    }
  }
);

adminDashboardRouter.post(
  '/settings/interior-photo',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Interior image file is required');
    try {
      const filename = await savePublicImage(req.file.buffer, 'store');
      const settings = await ensureStoreSettings();
      settings.interiorPhotoFilename = filename;
      settings.updatedBy = req.auth!.username;
      await settings.save();
      return sendSuccess(res, {
        url: resolvePublicImageUrl(filename),
        interiorPhotoUrl: resolvePublicImageUrl(filename),
      });
    } catch (err) {
      return sendError(res, 400, 'INVALID_IMAGE', err instanceof Error ? err.message : 'Unable to process image');
    }
  }
);

adminDashboardRouter.delete('/settings/image/:kind', async (req: AuthenticatedRequest, res) => {
  const settings = await ensureStoreSettings();
  const kind = req.params.kind;
  if (kind === 'logo') settings.logoFilename = null;
  else if (kind === 'favicon') settings.faviconFilename = null;
  else if (kind === 'photo' || kind === 'store-photo') settings.storePhotoFilename = null;
  else if (kind === 'interior' || kind === 'interior-photo') settings.interiorPhotoFilename = null;
  else if (kind === 'hero') settings.heroPhotoFilename = null;
  else if (kind === 'visit') settings.visitPhotoFilename = null;
  else return sendError(res, 400, 'INVALID_KIND', 'Unknown image type');
  settings.lastPublicDataUpdatedAt = new Date();
  settings.updatedBy = req.auth!.username;
  await settings.save();
  return sendSuccess(res, { removed: kind });
});

adminDashboardRouter.post(
  '/settings/visit-photo',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Visit banner image file is required');
    }
    try {
      const filename = await savePublicImage(req.file.buffer, 'visit');
      const settings = await ensureStoreSettings();
      settings.visitPhotoFilename = filename;
      settings.updatedBy = req.auth!.username;
      await settings.save();

      await recordAuditEvent({
        action: 'settings.visit_photo_updated',
        entityType: 'StoreSettings',
        entityId: settings._id.toString(),
        summary: 'Uploaded Visit the Pharmacy banner photo',
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        visitPhotoUrl: resolvePublicImageUrl(filename),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_IMAGE',
        err instanceof Error ? err.message : 'Unable to process image'
      );
    }
  }
);

adminDashboardRouter.post(
  '/settings/location',
  requireRole('owner', 'manager'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      latitude: z.coerce.number().min(-90).max(90),
      longitude: z.coerce.number().min(-180).max(180),
      accuracy: z.coerce.number().min(0).max(100000).nullable().optional(),
      source: z.enum(['gps', 'manual']).default('gps'),
      confirmed: z.literal(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Valid confirmed coordinates are required.');
    }

    const d = parsed.data;
    const settings = await ensureStoreSettings();
    const now = new Date();
    const latStr = d.latitude.toFixed(6);
    const lngStr = d.longitude.toFixed(6);

    settings.location = {
      latitude: d.latitude,
      longitude: d.longitude,
      accuracy: typeof d.accuracy === 'number' ? Math.round(d.accuracy) : null,
      source: d.source,
      confirmed: true,
      updatedAt: now,
      updatedBy: req.auth!.username,
    };
    settings.latitude = latStr;
    settings.longitude = lngStr;
    settings.mapUrl = `https://www.google.com/maps/dir/?api=1&destination=${latStr},${lngStr}`;
    settings.updatedBy = req.auth!.username;
    await settings.save();

    await recordAuditEvent({
      action: 'store.location_updated',
      entityType: 'StoreSettings',
      entityId: settings._id.toString(),
      summary: `Confirmed store GPS pin (${d.source}${typeof d.accuracy === 'number' ? `, ±${Math.round(d.accuracy)}m` : ''})`,
      actor: req.auth!.username,
      requestId: getRequestId(req),
    });

    return sendSuccess(res, {
      location: settings.location,
      latitude: settings.latitude,
      longitude: settings.longitude,
      mapUrl: settings.mapUrl,
    });
  }
);

adminDashboardRouter.get('/settings/reverse-geocode', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return sendError(res, 400, 'INVALID_COORDS', 'Valid lat and lng query parameters are required.');
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&addressdetails=1`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'SinglePharmacyAdmin/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!r.ok) {
      return sendSuccess(res, { suggestion: null });
    }
    const data = (await r.json()) as {
      display_name?: string;
      address?: {
        suburb?: string;
        neighbourhood?: string;
        road?: string;
        city?: string;
        town?: string;
        village?: string;
        state_district?: string;
        county?: string;
        state?: string;
        postcode?: string;
      };
    };
    const addr = data.address || {};
    const area = addr.suburb || addr.neighbourhood || addr.road || '';
    const city = addr.city || addr.town || addr.village || '';
    const district = addr.state_district || addr.county || '';
    const stateName = addr.state || '';
    const pinCode = (addr.postcode || '').replace(/\D/g, '').slice(0, 6);

    return sendSuccess(res, {
      suggestion: {
        area,
        city,
        district,
        stateName,
        pinCode,
        displayName: data.display_name || '',
      },
    });
  } catch {
    return sendSuccess(res, { suggestion: null });
  }
});

adminDashboardRouter.get('/preview/store', async (_req, res) => {
  const settings = await ensureStoreSettings();
  const payload = await buildStoreFrontPayload(settings, { isAuthenticatedPreview: true });
  return sendSuccess(res, payload);
});

adminDashboardRouter.get('/audit', async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
  const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';

  const filter: Record<string, unknown> = {};
  if (action) filter.action = new RegExp(action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (from || to) {
    const createdAt: Record<string, Date> = {};
    if (from) createdAt.$gte = new Date(from);
    if (to) createdAt.$lte = new Date(`${to}T23:59:59.999Z`);
    filter.createdAt = createdAt;
  }

  const events = await AuditEvent.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  return sendSuccess(res, {
    items: events.map((e) => ({
      id: e._id.toString(),
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      summary: e.summary,
      actor: e.actor,
      requestId: e.requestId,
      before: e.before || null,
      after: e.after || null,
      createdAt: e.createdAt,
    })),
  });
});

// Global Admin Search (Medicine name, Generic name, SKU, Batch number, Category)
adminDashboardRouter.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  if (!q) return sendSuccess(res, { medicines: [], batches: [], categories: [] });
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

  const [medicines, batches, categories] = await Promise.all([
    Product.find({
      inventoryVersion: ver,
      $or: [{ medicineName: rx }, { genericName: rx }, { sku: rx }, { salt: rx }],
    })
      .select('medicineName genericName sku packSize')
      .limit(6)
      .lean(),
    Batch.find({ inventoryVersion: ver, batchNo: rx })
      .select('batchNo sku productId quantity expiryDate')
      .limit(5)
      .lean(),
    Category.find({ $or: [{ name: rx }, { nameHindi: rx }, { slug: rx }] })
      .select('name slug')
      .limit(4)
      .lean(),
  ]);

  return sendSuccess(res, {
    medicines: medicines.map((m) => ({
      id: m._id.toString(),
      medicineName: m.medicineName,
      genericName: m.genericName,
      sku: m.sku,
      packSize: m.packSize,
    })),
    batches: batches.map((b) => ({
      id: b._id.toString(),
      productId: b.productId.toString(),
      batchNo: b.batchNo,
      sku: b.sku,
      quantity: b.quantity,
      expiryDate: b.expiryDate,
    })),
    categories: categories.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      slug: c.slug,
    })),
  });
});

// Notification Centre Feed (deduplicated live alerts)
adminDashboardRouter.get('/notifications', async (_req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const review = computeReviewStatus(
    settings.lastReviewedAt,
    settings.reviewIntervalDays,
    settings.reviewReminderDays,
    settings.lastInventoryUpdatedAt
  );
  if (!settings.isPublished) {
    review.isStale = false;
  }

  const [expiredCount, expiringCount, activeLicences, activePharmacists] = await Promise.all([
    Batch.countDocuments({ inventoryVersion: ver, status: 'active', quantity: { $gt: 0 }, expiryDate: { $lte: now } }),
    Batch.countDocuments({ inventoryVersion: ver, status: 'active', quantity: { $gt: 0 }, expiryDate: { $gt: now, $lte: soon } }),
    Licence.countDocuments({ status: 'active' }),
    Pharmacist.countDocuments({ appointmentStatus: 'active' }),
  ]);

  const items: {
    id: string;
    severity: 'danger' | 'warning' | 'info';
    title: string;
    description: string;
    href: string;
  }[] = [];

  if (expiredCount > 0) {
    items.push({
      id: 'expired-batches',
      severity: 'danger',
      title: `${expiredCount} expired batch${expiredCount > 1 ? 'es' : ''} found`,
      description: 'Quarantine or record disposal in Expiry Alerts.',
      href: '/admin/expiry-alerts?period=expired',
    });
  }
  if (expiringCount > 0) {
    items.push({
      id: 'expiring-batches',
      severity: 'warning',
      title: `${expiringCount} batch${expiringCount > 1 ? 'es' : ''} expiring within 30 days`,
      description: 'Review near-expiry stock before dispatch.',
      href: '/admin/expiry-alerts?period=30',
    });
  }
  if (review.isStale || review.isReminderDue) {
    items.push({
      id: 'weekly-review',
      severity: review.isStale ? 'danger' : 'warning',
      title: review.reminderMessage || (review.isStale ? 'Your weekly stock review is overdue.' : 'Weekly stock review due soon.'),
      description: 'Confirm current stock, prices, and expiry in Weekly Review.',
      href: '/admin/weekly-review',
    });
  }
  if (!settings.storeName || !settings.licensedAddress || activeLicences === 0 || activePharmacists === 0) {
    items.push({
      id: 'store-setup',
      severity: 'info',
      title: 'Store setup incomplete',
      description: 'Complete store profile, drug licences, or pharmacist details.',
      href: '/admin/store-profile',
    });
  }

  return sendSuccess(res, {
    items,
    counts: {
      expiredCount,
      expiringCount,
      expiryAlertsCount: expiredCount + expiringCount,
    },
  });
});

// Staff Management (Owner only)
const CreateStaffSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
  displayName: z.string().trim().min(2).max(80),
  role: z.enum(['owner', 'manager', 'staff']).default('staff'),
  password: z.string().min(10).max(128),
});

adminDashboardRouter.get('/staff', requireRole('owner'), async (_req, res) => {
  const users = await AdminUser.find().select('-passwordHash').sort({ createdAt: 1 }).lean();
  return sendSuccess(res, {
    items: users.map((u) => ({
      id: u._id.toString(),
      username: u.username,
      displayName: u.displayName,
      role: u.role || 'owner',
      isActive: u.isActive !== false,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    })),
  });
});

adminDashboardRouter.post('/staff', requireRole('owner'), async (req: AuthenticatedRequest, res) => {
  const parsed = CreateStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid staff account details');
  }
  const username = parsed.data.username.toLowerCase();
  const existing = await AdminUser.findOne({ username });
  if (existing) {
    return sendError(res, 409, 'CONFLICT', 'Username already exists');
  }
  const passwordHash = await hashPassword(parsed.data.password);
  const created = await AdminUser.create({
    singletonKey: `STAFF_${username}`,
    username,
    displayName: parsed.data.displayName,
    role: parsed.data.role,
    isActive: true,
    passwordHash,
    mustChangePassword: true,
  });

  await recordAuditEvent({
    action: 'staff.created',
    entityType: 'AdminUser',
    entityId: created._id.toString(),
    summary: `Created ${created.role} account for ${created.displayName} (${created.username})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(
    res,
    {
      id: created._id.toString(),
      username: created.username,
      displayName: created.displayName,
      role: created.role,
      isActive: created.isActive,
    },
    201
  );
});

adminDashboardRouter.patch('/staff/:id', requireRole('owner'), async (req: AuthenticatedRequest, res) => {
  const user = await AdminUser.findById(req.params.id);
  if (!user) return sendError(res, 404, 'NOT_FOUND', 'Staff user not found');

  if (req.auth!.adminId === user._id.toString() && req.body?.isActive === false) {
    return sendError(res, 400, 'SELF_DISABLE', 'Cannot disable your own active owner account');
  }

  if (typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2) {
    user.displayName = req.body.displayName.trim();
  }
  if (['owner', 'manager', 'staff'].includes(req.body?.role)) {
    user.role = req.body.role;
  }
  if (typeof req.body?.isActive === 'boolean') {
    user.isActive = req.body.isActive;
    if (!user.isActive) {
      await Session.updateMany({ adminId: user._id, revokedAt: null }, { revokedAt: new Date() });
    }
  }
  await user.save();

  await recordAuditEvent({
    action: 'staff.updated',
    entityType: 'AdminUser',
    entityId: user._id.toString(),
    summary: `Updated staff account ${user.username} (role=${user.role}, active=${user.isActive})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: user._id.toString(), role: user.role, isActive: user.isActive });
});

adminDashboardRouter.post(
  '/staff/:id/reset-password',
  requireRole('owner'),
  async (req: AuthenticatedRequest, res) => {
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 10) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Password must be at least 10 characters');
    }
    const user = await AdminUser.findById(req.params.id);
    if (!user) return sendError(res, 404, 'NOT_FOUND', 'Staff user not found');

    user.passwordHash = await hashPassword(newPassword);
    user.mustChangePassword = true;
    await user.save();
    await Session.updateMany({ adminId: user._id, revokedAt: null }, { revokedAt: new Date() });

    await recordAuditEvent({
      action: 'staff.password_reset',
      entityType: 'AdminUser',
      entityId: user._id.toString(),
      summary: `Reset password and revoked sessions for ${user.username}`,
      actor: req.auth!.username,
      requestId: getRequestId(req),
    });

    return sendSuccess(res, { reset: true });
  }
);

adminDashboardRouter.post('/translations/preview', async (req, res) => {
  const schema = z.object({
    text: z.string().max(2000),
    mode: z.enum(['translate', 'transliterate', 'hours']).default('translate'),
    targetLang: z.enum(['hi', 'mr']).default('hi'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid translation preview request');
  }
  const result =
    parsed.data.targetLang === 'mr'
      ? await translateEnglishToMarathi(parsed.data.text, parsed.data.mode)
      : await translateEnglishToHindi(parsed.data.text, parsed.data.mode);
  return sendSuccess(res, {
    hindi: result.text,
    marathi: result.text,
    translated: result.text,
    targetLang: parsed.data.targetLang,
    provider: result.provider,
    status: result.ok ? 'ready' : 'unavailable',
  });
});

adminDashboardRouter.post('/translations/backfill', async (req: AuthenticatedRequest, res) => {
  const settings = await ensureStoreSettings();
  const prevTrans: TranslationMetaMap = {
    ...((settings.translations as TranslationMetaMap | undefined) || {}),
  };
  let updatedFields = 0;

  const fillSetting = async (
    key: string,
    enVal: string,
    hiField:
      | 'storeNameHi'
      | 'taglineHi'
      | 'localityHi'
      | 'licensedAddressHi'
      | 'landmarkHi'
      | 'openingHoursHi'
      | 'heroLine1Hi'
      | 'heroLine2Hi'
      | 'searchPlaceholderHi'
      | 'noticeTextHi',
    mrField:
      | 'storeNameMr'
      | 'taglineMr'
      | 'localityMr'
      | 'licensedAddressMr'
      | 'landmarkMr'
      | 'openingHoursMr'
      | 'heroLine1Mr'
      | 'heroLine2Mr'
      | 'searchPlaceholderMr'
      | 'noticeTextMr',
    mode: TranslationMode
  ) => {
    if (!enVal?.trim()) return;
    if (!(settings[hiField] && settings[hiField].trim())) {
      const synced = await syncBilingualField({
        sourceText: enVal,
        currentHindi: settings[hiField],
        meta: prevTrans[key],
        mode,
      });
      if (synced.hindi) {
        settings[hiField] = synced.hindi;
        prevTrans[key] = synced.meta;
        updatedFields++;
      }
    }
    if (!(settings[mrField] && settings[mrField].trim())) {
      const mrKey = `${key}Mr`;
      const syncedMr = await syncMarathiField({
        sourceText: enVal,
        currentMarathi: settings[mrField],
        meta: prevTrans[mrKey],
        mode,
      });
      if (syncedMr.marathi) {
        settings[mrField] = syncedMr.marathi;
        prevTrans[mrKey] = syncedMr.meta;
        updatedFields++;
      }
    }
  };

  await fillSetting('storeName', settings.storeName, 'storeNameHi', 'storeNameMr', 'transliterate');
  await fillSetting('tagline', settings.tagline, 'taglineHi', 'taglineMr', 'translate');
  await fillSetting('locality', settings.locality, 'localityHi', 'localityMr', 'transliterate');
  await fillSetting('licensedAddress', settings.licensedAddress, 'licensedAddressHi', 'licensedAddressMr', 'transliterate');
  await fillSetting('landmark', settings.landmark, 'landmarkHi', 'landmarkMr', 'transliterate');
  await fillSetting('openingHours', settings.openingHours, 'openingHoursHi', 'openingHoursMr', 'hours');
  await fillSetting('heroLine1', settings.heroLine1En, 'heroLine1Hi', 'heroLine1Mr', 'translate');
  await fillSetting('heroLine2', settings.heroLine2En, 'heroLine2Hi', 'heroLine2Mr', 'translate');
  await fillSetting('searchPlaceholder', settings.searchPlaceholderEn, 'searchPlaceholderHi', 'searchPlaceholderMr', 'translate');
  await fillSetting('noticeText', settings.noticeTextEn, 'noticeTextHi', 'noticeTextMr', 'translate');

  if (updatedFields > 0) {
    settings.translations = prevTrans;
    settings.updatedBy = req.auth!.username;
    await settings.save();
  }

  const [categories, faqs, pharmacists] = await Promise.all([
    Category.find(),
    FAQ.find(),
    Pharmacist.find(),
  ]);

  let updatedRecords = 0;
  for (const c of categories) {
    let changed = false;
    const t: TranslationMetaMap = {
      ...((c.translations as TranslationMetaMap | undefined) || {}),
    };
    if (c.name && !c.nameHindi?.trim()) {
      const synced = await syncBilingualField({ sourceText: c.name, mode: 'translate' });
      if (synced.hindi) {
        c.nameHindi = synced.hindi;
        t.name = synced.meta;
        changed = true;
      }
    }
    if (c.name && !c.nameMarathi?.trim()) {
      const syncedMr = await syncMarathiField({ sourceText: c.name, mode: 'translate' });
      if (syncedMr.marathi) {
        c.nameMarathi = syncedMr.marathi;
        t.nameMr = syncedMr.meta;
        changed = true;
      }
    }
    if (changed) {
      c.translations = t;
      await c.save();
      updatedRecords++;
    }
  }
  for (const f of faqs) {
    let changed = false;
    const t: TranslationMetaMap = {
      ...((f.translations as TranslationMetaMap | undefined) || {}),
    };
    if (f.questionEn && !f.questionHi?.trim()) {
      const q = await syncBilingualField({ sourceText: f.questionEn, mode: 'translate' });
      if (q.hindi) {
        f.questionHi = q.hindi;
        t.question = q.meta;
        changed = true;
      }
    }
    if (f.questionEn && !f.questionMr?.trim()) {
      const qMr = await syncMarathiField({ sourceText: f.questionEn, mode: 'translate' });
      if (qMr.marathi) {
        f.questionMr = qMr.marathi;
        t.questionMr = qMr.meta;
        changed = true;
      }
    }
    if (f.answerEn && !f.answerHi?.trim()) {
      const a = await syncBilingualField({ sourceText: f.answerEn, mode: 'translate' });
      if (a.hindi) {
        f.answerHi = a.hindi;
        t.answer = a.meta;
        changed = true;
      }
    }
    if (f.answerEn && !f.answerMr?.trim()) {
      const aMr = await syncMarathiField({ sourceText: f.answerEn, mode: 'translate' });
      if (aMr.marathi) {
        f.answerMr = aMr.marathi;
        t.answerMr = aMr.meta;
        changed = true;
      }
    }
    if (changed) {
      f.translations = t;
      await f.save();
      updatedRecords++;
    }
  }
  for (const p of pharmacists) {
    let changed = false;
    const t: TranslationMetaMap = {
      ...((p.translations as TranslationMetaMap | undefined) || {}),
    };
    if (p.name && !p.nameHi?.trim()) {
      const synced = await syncBilingualField({ sourceText: p.name, mode: 'transliterate' });
      if (synced.hindi) {
        p.nameHi = synced.hindi;
        t.name = synced.meta;
        changed = true;
      }
    }
    if (p.name && !p.nameMr?.trim()) {
      const syncedMr = await syncMarathiField({ sourceText: p.name, mode: 'transliterate' });
      if (syncedMr.marathi) {
        p.nameMr = syncedMr.marathi;
        t.nameMr = syncedMr.meta;
        changed = true;
      }
    }
    if (changed) {
      p.translations = t;
      await p.save();
      updatedRecords++;
    }
  }

  return sendSuccess(res, { updatedSettingsFields: updatedFields, updatedRecords });
});

adminDashboardRouter.post('/publish', async (req: AuthenticatedRequest, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion || 1;

  const [activeLicencesCount, activePharmacistsCount, eligibleProductsCount, totalMedicines] =
    await Promise.all([
      Licence.countDocuments({ status: 'active' }),
      Pharmacist.countDocuments({ appointmentStatus: 'active' }),
      Product.countDocuments({
        inventoryVersion: ver,
        status: 'active',
        isDeleted: { $ne: true },
        isPublished: { $ne: false },
        mrpPaise: { $gt: 0 },
        sellingPricePaise: { $gt: 0 },
      }),
      Product.countDocuments({
        inventoryVersion: ver,
        status: 'active',
        isDeleted: { $ne: true },
      }),
    ]);

  const missing: { key: string; label: string; href: string }[] = [];
  if (!settings.storeName.trim()) {
    missing.push({ key: 'storeName', label: 'Store name', href: '/admin/store-profile' });
  }
  if (!settings.logoFilename) {
    missing.push({ key: 'logo', label: 'Store logo', href: '/admin/store-profile?tab=media' });
  }
  if (!settings.licensedAddress.trim() || !settings.phone.trim()) {
    missing.push({
      key: 'contact',
      label: 'Address & phone number',
      href: '/admin/store-profile?tab=location',
    });
  }
  if (!(settings.location?.confirmed || (settings.latitude && settings.longitude))) {
    missing.push({
      key: 'location',
      label: 'Confirmed store location',
      href: '/admin/store-profile?tab=location',
    });
  }
  if (!settings.openingHours.trim()) {
    missing.push({
      key: 'hours',
      label: 'Opening hours',
      href: '/admin/store-profile?tab=hours',
    });
  }
  if (activeLicencesCount === 0) {
    missing.push({ key: 'licence', label: 'Drug licence', href: '/admin/licences' });
  }
  if (activePharmacistsCount === 0) {
    missing.push({ key: 'pharmacist', label: 'Registered pharmacist', href: '/admin/pharmacists' });
  }
  if (eligibleProductsCount === 0) {
    missing.push({
      key: 'medicines',
      label: 'At least one priced, verified medicine',
      href: '/admin/medicines',
    });
  }

  if (missing.length > 0) {
    return sendError(
      res,
      400,
      'PUBLISH_REQUIREMENTS_MISSING',
      'Complete all required store information before publishing.',
      { missing: missing.map((m) => m.label).join(', ') }
    );
  }

  if (!req.body?.confirmInitialStock) {
    return sendError(
      res,
      400,
      'CONFIRMATION_REQUIRED',
      'Please confirm initial stock and price verification before publishing.'
    );
  }

  if (settings.isPublished) {
    return sendSuccess(res, {
      alreadyPublished: true,
      isPublished: true,
      lastReviewedAt: settings.lastReviewedAt,
    });
  }

  const now = new Date();
  const nextDue = new Date(
    now.getTime() + (settings.reviewIntervalDays || 7) * 24 * 60 * 60 * 1000
  );

  await StoreSettings.updateOne(
    { singletonKey: 'STORE_SINGLETON' },
    {
      $set: {
        isPublished: true,
        lastReviewedAt: now,
        lastReviewedBy: req.auth!.username,
        lastPublicDataUpdatedAt: now,
        updatedBy: req.auth!.username,
      },
    }
  );

  await InventoryReview.create({
    status: 'confirmed',
    reviewedAt: now,
    reviewedBy: req.auth!.username,
    notes: 'Initial store publication and stock verification',
    totalProducts: totalMedicines,
    inStockCount: 0,
    lowStockCount: 0,
    zeroStockCount: 0,
    expiredBatchesCount: 0,
    changesCount: 0,
    snapshotVersion: ver,
    nextReviewDueAt: nextDue,
  });

  await recordAuditEvent({
    action: 'store.published',
    entityType: 'StoreSettings',
    entityId: settings._id.toString(),
    summary: `Published website via one-click publish (${eligibleProductsCount} verified medicines)`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    isPublished: true,
    lastReviewedAt: now,
    nextReviewDueAt: nextDue,
  });
});
