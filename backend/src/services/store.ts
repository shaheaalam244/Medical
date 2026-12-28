import mongoose from 'mongoose';
import { StoreSettings, IStoreSettings } from '../models/StoreSettings.js';
import { invalidatePublicQueryCache, syncProductStockSummaries } from './inventory.js';
import { InventoryRevision } from '../models/InventoryRevision.js';
import { Licence } from '../models/Licence.js';
import { Pharmacist } from '../models/Pharmacist.js';
import { FAQ } from '../models/FAQ.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { env } from '../config/env.js';
import { computeReviewStatus } from '../utils/date.js';
import { resolvePublicImageUrl } from './uploads.js';

export async function buildStoreFrontPayload(
  settings: IStoreSettings | mongoose.FlattenMaps<IStoreSettings>,
  options: { isAuthenticatedPreview?: boolean } = {}
) {
  const isAuthenticatedPreview = Boolean(options.isAuthenticatedPreview);
  const [licences, pharmacists, faqs, categories, productCount, categoryAgg] = await Promise.all([
    Licence.find({
      status: 'active',
      $or: [{ regulatoryStatus: 'active' }, { regulatoryStatus: { $exists: false } }],
    })
      .select('licenceType licenceNumber issuedTo issuingAuthority validFrom validUntil')
      .sort({ createdAt: 1 })
      .lean(),
    Pharmacist.find({ appointmentStatus: 'active' })
      .select(
        'name nameHi registrationNumber registrationCouncil qualification dutyHours dutySchedule photoFilename appointedDate updatedAt'
      )
      .sort({ createdAt: 1 })
      .lean(),
    FAQ.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 }).lean(),
    Category.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).lean(),
    Product.countDocuments({
      inventoryVersion: settings.activeInventoryVersion,
      status: 'active',
      isDeleted: { $ne: true },
      isPublished: { $ne: false },
    }),
    Product.aggregate<{ _id: string | null; count: number }>([
      {
        $match: {
          inventoryVersion: settings.activeInventoryVersion,
          status: 'active',
          isDeleted: { $ne: true },
          isPublished: { $ne: false },
          mrpPaise: { $gt: 0 },
          sellingPricePaise: { $gt: 0 },
        },
      },
      { $group: { _id: '$categorySlug', count: { $sum: 1 } } },
    ]),
  ]);

  const countBySlug = new Map<string, number>();
  let uncategorizedCount = 0;
  for (const row of categoryAgg) {
    const slug = (row._id || '').trim().toLowerCase();
    if (!slug) uncategorizedCount += row.count;
    else countBySlug.set(slug, (countBySlug.get(slug) || 0) + row.count);
  }

  const knownSlugs = new Set<string>();
  const mappedCategories = categories.map((c) => {
    const slug = (c.slug || '').trim().toLowerCase();
    knownSlugs.add(slug);
    return {
      id: c._id.toString(),
      name: c.name,
      nameHindi: c.nameHindi,
      nameMarathi: (c as { nameMarathi?: string }).nameMarathi || '',
      slug: c.slug,
      image: c.image,
      backgroundColor: c.backgroundColor,
      displayOrder: c.displayOrder,
      isFeatured: c.isFeatured,
      productCount: countBySlug.get(slug) || 0,
    };
  });

  // Include any category slugs present on active/Excel-imported medicines that lack a Category record
  for (const [slug, count] of countBySlug.entries()) {
    if (!knownSlugs.has(slug) && count > 0) {
      const label = slug
        .split(/[-_]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      mappedCategories.push({
        id: `auto-${slug}`,
        name: label || slug,
        nameHindi: '',
        nameMarathi: '',
        slug,
        image: '',
        backgroundColor: '#F3F8F5',
        displayOrder: 999,
        isFeatured: false,
        productCount: count,
      });
    }
  }

  const review = computeReviewStatus(
    settings.lastReviewedAt,
    settings.reviewIntervalDays,
    settings.reviewReminderDays,
    settings.lastInventoryUpdatedAt
  );

  return {
    state: productCount > 0 ? 'published_with_data' : 'published_empty',
    isPublished: settings.isPublished,
    ...(isAuthenticatedPreview ? { isAuthenticatedPreview: true } : {}),
    totalProducts: productCount,
    store: {
      storeName: settings.storeName || (isAuthenticatedPreview ? 'Draft Store' : ''),
      storeNameHi: settings.storeNameHi,
      storeNameMr: settings.storeNameMr || '',
      tagline: settings.tagline,
      taglineHi: settings.taglineHi,
      taglineMr: settings.taglineMr || '',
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
      showStaffButton: settings.showStaffButton !== false,
      staffButtonAction: settings.staffButtonAction || 'login',
      isDemoMode: env.ALLOW_DEMO_SEED,
      latitude: settings.latitude || '',
      longitude: settings.longitude || '',
      locationConfirmed: Boolean(
        settings.location?.confirmed || (settings.latitude && settings.longitude)
      ),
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
      themeColor: settings.themeColor,
      defaultLanguage: 'en',
      licenceHolderName: settings.licenceHolderName,
      licensedAddress: settings.licensedAddress,
      licensedAddressHi: settings.licensedAddressHi,
      licensedAddressMr: settings.licensedAddressMr || '',
      phone: settings.phone,
      whatsappNumber: settings.whatsappNumber || '',
      landmark: settings.landmark || '',
      landmarkHi: settings.landmarkHi || '',
      landmarkMr: settings.landmarkMr || '',
      cityDistrict: settings.cityDistrict || '',
      statePin: settings.statePin || '',
      weeklySchedule: settings.weeklySchedule || {
        monday: '',
        tuesday: '',
        wednesday: '',
        thursday: '',
        friday: '',
        saturday: '',
        sunday: '',
      },
      email: settings.email || null,
      openingHours: settings.openingHours,
      openingHoursHi: settings.openingHoursHi,
      openingHoursMr: settings.openingHoursMr || '',
      openTime24: settings.openTime24 || '09:00',
      closeTime24: settings.closeTime24 || '21:00',
      weeklyHolidays: settings.weeklyHolidays || '',
      specialClosures: settings.specialClosures || '',
      beforeVisitEn:
        settings.beforeVisitEn ||
        'Please bring a valid prescription for prescription medicines. Medicine prices and availability may change. Contact the store before visiting to confirm current stock.',
      beforeVisitHi:
        settings.beforeVisitHi ||
        'कृपया प्रिस्क्रिप्शन दवाओं के लिए वैध प्रिस्क्रिप्शन साथ लाएँ। दवाओं की कीमत और उपलब्धता बदल सकती है। आने से पहले स्टॉक की पुष्टि के लिए स्टोर से संपर्क करें।',
      beforeVisitMr:
        settings.beforeVisitMr ||
        'कृपया प्रिस्क्रिप्शन औषधांसाठी वैध प्रिस्क्रिप्शन सोबत आणा. औषधांच्या किमती आणि उपलब्धता बदलू शकतात. स्टोअरला भेट देण्यापूर्वी सध्याचा साठा तपासण्यासाठी संपर्क साधा.',
      beforeVisitSubEn:
        settings.beforeVisitSubEn || 'Medicines are supplied directly at the pharmacy.',
      beforeVisitSubHi:
        settings.beforeVisitSubHi || 'दवाइयाँ सीधे फार्मेसी काउंटर पर दी जाती हैं।',
      beforeVisitSubMr:
        settings.beforeVisitSubMr || 'औषधे थेट फार्मसी काउंटरवर दिली जातात.',
      mapUrl: settings.mapUrl || null,
    },
    licences: licences.map((l) => ({
      id: l._id.toString(),
      licenceType: l.licenceType,
      licenceNumber: l.licenceNumber,
      issuedTo: l.issuedTo,
      issuingAuthority: l.issuingAuthority,
      validFrom: l.validFrom,
      validUntil: l.validUntil,
    })),
    pharmacists: pharmacists.map((p) => {
      const showDuty = p.dutySchedule?.showOnPublicWebsite !== false;
      const versionTs = p.updatedAt ? new Date(p.updatedAt).getTime() : '';
      return {
        id: p._id.toString(),
        name: p.name,
        nameHi: (p as { nameHi?: string }).nameHi || '',
        nameMr: (p as { nameMr?: string }).nameMr || '',
        registrationNumber: p.registrationNumber,
        registrationCouncil: p.registrationCouncil || '',
        qualification: p.qualification,
        dutyHours: showDuty ? p.dutyHours || '' : '',
        photoUrl: p.photoFilename
          ? p.photoFilename.startsWith('http')
            ? p.photoFilename
            : `${resolvePublicImageUrl(p.photoFilename)}${versionTs ? `?v=${versionTs}` : ''}`
          : null,
        appointedDate: p.appointedDate,
      };
    }),
    faqs: faqs.map((f) => ({
      id: f._id.toString(),
      questionEn: f.questionEn,
      questionHi: f.questionHi,
      questionMr: (f as { questionMr?: string }).questionMr || '',
      answerEn: f.answerEn,
      answerHi: f.answerHi,
      answerMr: (f as { answerMr?: string }).answerMr || '',
    })),
    categories: mappedCategories,
    uncategorizedCount,
    review,
  };
}

export async function ensureStoreSettings(): Promise<IStoreSettings> {
  const settings = await StoreSettings.findOneAndUpdate(
    { singletonKey: 'STORE_SINGLETON' },
    {
      $setOnInsert: {
        singletonKey: 'STORE_SINGLETON',
        isPublished: false,
        enableHindi: false,
        enableMarathi: false,
        activeInventoryVersion: 1,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  await InventoryRevision.findOneAndUpdate(
    { version: settings.activeInventoryVersion },
    {
      $setOnInsert: {
        version: settings.activeInventoryVersion,
        status: 'active',
        source: 'initial',
        activatedAt: new Date(),
        createdBy: 'system',
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  return settings;
}

export async function touchInventoryTimestamp(
  username = 'system',
  opts?: {
    productIds?: mongoose.Types.ObjectId[];
    reconcileAll?: boolean;
    inventoryVersion?: number;
    lowStockThreshold?: number;
  }
): Promise<void> {
  const now = new Date();
  await StoreSettings.updateOne(
    { singletonKey: 'STORE_SINGLETON' },
    {
      $set: {
        lastInventoryUpdatedAt: now,
        lastPublicDataUpdatedAt: now,
        updatedBy: username,
      },
    }
  );
  if (opts?.productIds && opts.productIds.length > 0) {
    await syncProductStockSummaries(
      opts.productIds,
      opts.inventoryVersion ?? 1,
      opts.lowStockThreshold ?? 5
    );
  } else if (opts?.reconcileAll) {
    await Product.updateMany(
      { inventoryVersion: opts.inventoryVersion ?? 1 },
      { $set: { stockSyncedAt: null } }
    );
  }
  invalidatePublicQueryCache(opts?.inventoryVersion);
}
