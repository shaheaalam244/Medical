import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { StoreSettings } from '../models/StoreSettings.js';
import { Licence } from '../models/Licence.js';
import { Pharmacist } from '../models/Pharmacist.js';
import { FAQ } from '../models/FAQ.js';
import { Category } from '../models/Category.js';
import { getPublicMedicineById, queryPublicMedicines } from '../services/inventory.js';
import { resolvePublicImageUrl, resolveSafeUploadPath } from '../services/uploads.js';
import { computeReviewStatus, formatIstDateTime } from '../utils/date.js';
import { formatInrFromPaise, paiseToRupeesString } from '../utils/currency.js';
import { escapeCsvCell } from '../utils/security.js';
import { sendError, sendSuccess } from '../utils/response.js';
import { hasValidAdminSession } from '../middleware/auth.js';
import { buildStoreFrontPayload } from '../services/store.js';

export const publicRouter = Router();

const exportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    sendError(res, 429, 'RATE_LIMITED', 'Too many export requests. Please try again shortly.');
  },
});

publicRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  next();
});

publicRouter.get('/brand', async (_req, res) => {
  const settings = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();
  if (!settings || !settings.storeName.trim()) {
    return sendSuccess(res, { configured: false, storeName: 'Store Admin', logoUrl: null });
  }
  return sendSuccess(res, {
    configured: true,
    storeName: settings.storeName,
    logoUrl: settings.logoFilename ? resolvePublicImageUrl(settings.logoFilename) : null,
    themeColor: settings.themeColor,
  });
});

publicRouter.get('/store', async (_req, res) => {
  const settings = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();

  if (!settings || (!settings.isPublished && !settings.storeName.trim())) {
    return sendSuccess(res, {
      state: 'missing_setup',
      isPublished: false,
    });
  }

  if (!settings.isPublished) {
    return sendSuccess(res, {
      state: 'draft',
      isPublished: false,
    });
  }

  const payload = await buildStoreFrontPayload(settings);
  return sendSuccess(res, payload);
});

publicRouter.get('/categories', async (_req, res) => {
  const categories = await Category.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).lean();
  return sendSuccess(res, {
    items: categories.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      nameHindi: c.nameHindi,
      nameMarathi: (c as { nameMarathi?: string }).nameMarathi || '',
      slug: c.slug,
      image: c.image,
      backgroundColor: c.backgroundColor,
      displayOrder: c.displayOrder,
      isFeatured: c.isFeatured,
    })),
  });
});

publicRouter.get('/faqs', async (_req, res) => {
  const faqs = await FAQ.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 }).lean();
  return sendSuccess(res, {
    items: faqs.map((f) => ({
      id: f._id.toString(),
      questionEn: f.questionEn,
      questionHi: f.questionHi,
      questionMr: (f as { questionMr?: string }).questionMr || '',
      answerEn: f.answerEn,
      answerHi: f.answerHi,
      answerMr: (f as { answerMr?: string }).answerMr || '',
    })),
  });
});

publicRouter.get('/qr', async (req, res) => {
  const format = req.query.format === 'svg' ? 'svg' : 'png';
  const targetUrl = `${env.PUBLIC_SITE_URL}/#stock`;
  if (format === 'svg') {
    const svg = await QRCode.toString(targetUrl, {
      type: 'svg',
      width: 600,
      margin: 4,
      errorCorrectionLevel: 'H',
    });
    res.setHeader('Content-Type', 'image/svg+xml');
    return res.status(200).send(svg);
  }
  const pngBuffer = await QRCode.toBuffer(targetUrl, {
    type: 'png',
    width: 1500,
    margin: 4,
    errorCorrectionLevel: 'H',
  });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', 'inline; filename="store-qr.png"');
  return res.status(200).send(pngBuffer);
});

publicRouter.get('/medicines', async (req, res) => {
  const settings = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();
  const isAdminPreview = settings && !settings.isPublished ? await hasValidAdminSession(req) : false;
  if (!settings || (!settings.isPublished && !isAdminPreview)) {
    return sendSuccess(
      res,
      { items: [], facets: { forms: [], manufacturers: [] } },
      200,
      { page: 1, limit: 20, total: 0, totalPages: 1, isPublished: false }
    );
  }

  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
  const stockParam = typeof req.query.stock === 'string' ? req.query.stock : 'all';
  const stock =
    stockParam === 'in_stock' || stockParam === 'low_stock' || stockParam === 'out_of_stock'
      ? stockParam
      : 'all';
  const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 80) : '';
  const form = typeof req.query.form === 'string' ? req.query.form.slice(0, 60) : '';
  const manufacturer =
    typeof req.query.manufacturer === 'string' ? req.query.manufacturer.slice(0, 120) : '';
  const sortParam = typeof req.query.sort === 'string' ? req.query.sort : 'name_asc';
  const sort =
    sortParam === 'available_first' ||
    sortParam === 'recently_updated' ||
    sortParam === 'featured' ||
    sortParam === 'name_desc' ||
    sortParam === 'price_asc' ||
    sortParam === 'price_desc'
      ? sortParam
      : 'name_asc';
  const idsParam = typeof req.query.ids === 'string' ? req.query.ids : '';
  const ids = idsParam
    ? idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 200)
    : undefined;

  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));

  const result = await queryPublicMedicines({
    inventoryVersion: settings.activeInventoryVersion,
    lowStockThreshold: settings.lowStockThreshold ?? 5,
    cacheEpoch: settings.lastPublicDataUpdatedAt?.getTime() ?? 0,
    q,
    stock,
    category,
    form,
    manufacturer,
    sort,
    ids,
    page,
    limit,
  });

  return sendSuccess(
    res,
    { items: result.items, facets: result.facets },
    200,
    {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: result.totalPages,
    }
  );
});

publicRouter.get('/medicines/export', exportLimiter, async (req, res) => {
  const settings = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();
  const isAdminPreview = settings && !settings.isPublished ? await hasValidAdminSession(req) : false;
  if (!settings || (!settings.isPublished && !isAdminPreview)) {
    return sendError(res, 404, 'NOT_PUBLISHED', 'Store directory is not published');
  }

  const scope = req.query.scope === 'filtered' ? 'filtered' : 'all';
  const format = req.query.format === 'json' ? 'json' : 'csv';
  const q = scope === 'filtered' && typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
  const stockParam =
    scope === 'filtered' && typeof req.query.stock === 'string' ? req.query.stock : 'all';
  const stock =
    stockParam === 'in_stock' || stockParam === 'low_stock' || stockParam === 'out_of_stock'
      ? stockParam
      : 'all';
  const category =
    scope === 'filtered' && typeof req.query.category === 'string'
      ? req.query.category.slice(0, 80)
      : '';
  const form =
    scope === 'filtered' && typeof req.query.form === 'string' ? req.query.form.slice(0, 60) : '';
  const manufacturer =
    scope === 'filtered' && typeof req.query.manufacturer === 'string'
      ? req.query.manufacturer.slice(0, 120)
      : '';

  const result = await queryPublicMedicines({
    inventoryVersion: settings.activeInventoryVersion,
    lowStockThreshold: settings.lowStockThreshold ?? 5,
    cacheEpoch: settings.lastPublicDataUpdatedAt?.getTime() ?? 0,
    q,
    stock,
    category,
    form,
    manufacturer,
    unpaginated: true,
  });

  if (format === 'json') {
    return sendSuccess(res, {
      scope,
      items: result.items,
      total: result.total,
      review: computeReviewStatus(
        settings.lastReviewedAt,
        settings.reviewIntervalDays,
        settings.reviewReminderDays
      ),
    });
  }

  const headers = [
    'Medicine Name',
    'Salt',
    'Strength',
    'Form',
    'Manufacturer',
    'Pack Size',
    'Unit',
    'Available Qty',
    'Stock Status',
    'MRP (INR)',
    'Selling Price (INR)',
  ];

  const rows = result.items.map((item) =>
    [
      item.medicineName,
      item.salt,
      item.strength,
      item.form,
      item.manufacturer,
      item.packSize,
      item.unit,
      item.availableQuantity,
      item.stockStatus === 'in_stock'
        ? 'In Stock'
        : item.stockStatus === 'low_stock'
          ? 'Low Stock'
          : 'Out of Stock',
      item.mrpPaise > 0 ? paiseToRupeesString(item.mrpPaise) : 'Price unavailable',
      item.sellingPricePaise > 0 ? paiseToRupeesString(item.sellingPricePaise) : 'Price unavailable',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  const filename =
    scope === 'filtered' ? 'medicine-price-list-filtered.csv' : 'medicine-price-list-complete.csv';

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send('\uFEFF' + csvContent);
});

publicRouter.get('/medicines/pdf', exportLimiter, async (req, res) => {
  const settings = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();
  const isAdminPreview = settings && !settings.isPublished ? await hasValidAdminSession(req) : false;
  if (!settings || (!settings.isPublished && !isAdminPreview)) {
    return sendError(res, 404, 'NOT_PUBLISHED', 'Store directory is not published');
  }

  const scope = req.query.scope === 'filtered' ? 'filtered' : 'all';
  const lang = req.query.lang === 'mr' ? 'mr' : req.query.lang === 'hi' ? 'hi' : 'en';
  const q = scope === 'filtered' && typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
  const stockParam =
    scope === 'filtered' && typeof req.query.stock === 'string' ? req.query.stock : 'all';
  const stock =
    stockParam === 'in_stock' || stockParam === 'low_stock' || stockParam === 'out_of_stock'
      ? stockParam
      : 'all';
  const category =
    scope === 'filtered' && typeof req.query.category === 'string'
      ? req.query.category.slice(0, 80)
      : '';
  const sortParam = typeof req.query.sort === 'string' ? req.query.sort : 'name_asc';
  const sort =
    sortParam === 'name_desc' || sortParam === 'price_asc' || sortParam === 'price_desc'
      ? sortParam
      : 'name_asc';

  const [result, licences, pharmacists] = await Promise.all([
    queryPublicMedicines({
      inventoryVersion: settings.activeInventoryVersion,
      lowStockThreshold: settings.lowStockThreshold ?? 5,
      cacheEpoch: settings.lastPublicDataUpdatedAt?.getTime() ?? 0,
      q,
      stock,
      category,
      sort,
      unpaginated: true,
    }),
    Licence.find({
      status: 'active',
      $or: [{ regulatoryStatus: 'active' }, { regulatoryStatus: { $exists: false } }],
    })
      .sort({ createdAt: 1 })
      .lean(),
    Pharmacist.find({ appointmentStatus: 'active' }).sort({ createdAt: 1 }).lean(),
  ]);

  const doc = new PDFDocument({
    size: 'A4',
    layout: 'portrait',
    margin: 36,
    bufferPages: true,
    info: { Title: `${settings.storeName} - Price List` },
  });

  const fontBase = path.resolve(process.cwd(), 'assets/fonts');
  const latinFont = path.join(fontBase, 'NotoSans-Regular.ttf');
  const hindiFont = path.join(fontBase, 'NotoSansDevanagari-Regular.ttf');
  if (fsSync.existsSync(latinFont)) {
    doc.registerFont('Latin', latinFont);
    doc.font('Latin');
  }
  if (fsSync.existsSync(hindiFont)) {
    doc.registerFont('Hindi', hindiFont);
  }
  if ((lang === 'hi' || lang === 'mr') && fsSync.existsSync(hindiFont)) {
    doc.font('Hindi');
  }

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  doc.on('end', () => {
    const pdfBuffer = Buffer.concat(chunks);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="price-list-${scope}.pdf"`);
    res.status(200).send(pdfBuffer);
  });

  const storeTitle =
    lang === 'mr' && settings.storeNameMr
      ? settings.storeNameMr
      : lang === 'hi' && settings.storeNameHi
        ? settings.storeNameHi
        : settings.storeName;
  const storeAddr =
    lang === 'mr' && settings.licensedAddressMr
      ? settings.licensedAddressMr
      : lang === 'hi' && settings.licensedAddressHi
        ? settings.licensedAddressHi
        : settings.licensedAddress;
  const updatedStr = settings.lastReviewedAt
    ? formatIstDateTime(settings.lastReviewedAt)
    : 'Not yet published';

  let headerTextX = 36;
  if (settings.logoFilename) {
    const logoPath = resolveSafeUploadPath('public', settings.logoFilename);
    if (logoPath && fsSync.existsSync(logoPath)) {
      try {
        doc.image(logoPath, 36, 34, { width: 38, height: 38 });
        headerTextX = 84;
      } catch {
        // Skip logo if unreadable
      }
    }
  }

  doc.fontSize(15).fillColor('#103B35').text(storeTitle, headerTextX, 34);
  doc.fontSize(8.5).fillColor('#475569').text(
    `${storeAddr}${settings.phone ? `  |  Ph: ${settings.phone}` : ''}`,
    headerTextX,
    doc.y + 2
  );
  if (licences.length > 0) {
    const licLine = licences.map((l) => `${l.licenceNumber} (${l.licenceType})`).join(' · ');
    doc.fontSize(8).fillColor('#475569').text(`Licences: ${licLine}`, headerTextX, doc.y + 2);
  }
  if (pharmacists.length > 0) {
    const phLine = pharmacists
      .map((p) => `${p.name} (${p.qualification}, Reg: ${p.registrationNumber})`)
      .join(' · ');
    doc.fontSize(8).fillColor('#475569').text(`Pharmacist: ${phLine}`, headerTextX, doc.y + 2);
  }
  doc.moveDown(0.3);
  doc
    .fontSize(9)
    .fillColor('#007D69')
    .text(
      `Medicine Price List (${result.total} items)   |   Last updated: ${updatedStr}`,
      36,
      doc.y
    );
  doc.moveDown(0.4);

  const colX = [36, 66, 240, 326, 386, 448, 502];
  const colW = [28, 170, 82, 56, 58, 50, 58];
  const drawTableHeader = (yPos: number) => {
    doc.rect(36, yPos, 523, 22).fill('#E7F5EE');
    doc.fillColor('#103B35').fontSize(8.5);
    doc.text('S.No', colX[0], yPos + 6, { width: colW[0] });
    doc.text('Medicine name', colX[1], yPos + 6, { width: colW[1] });
    doc.text('Pack size', colX[2], yPos + 6, { width: colW[2] });
    doc.text('MRP', colX[3], yPos + 6, { width: colW[3], align: 'right' });
    doc.text('Store price', colX[4], yPos + 6, { width: colW[4], align: 'right' });
    doc.text('You save', colX[5], yPos + 6, { width: colW[5], align: 'right' });
    doc.text('Availability', colX[6], yPos + 6, { width: colW[6], align: 'right' });
    return yPos + 24;
  };

  let y = drawTableHeader(doc.y);
  result.items.forEach((item, idx) => {
    if (y > 760) {
      doc.addPage();
      y = drawTableHeader(36);
    }
    const hasBothPrices = item.mrpPaise > 0 && item.sellingPricePaise > 0;
    const savePaise = hasBothPrices ? Math.max(0, item.mrpPaise - item.sellingPricePaise) : 0;
    const saveText = savePaise > 0 ? formatInrFromPaise(savePaise) : '-';
    const mrpText = item.mrpPaise > 0 ? formatInrFromPaise(item.mrpPaise) : 'Price unavailable';
    const sellingText =
      item.sellingPricePaise > 0 ? formatInrFromPaise(item.sellingPricePaise) : 'Price unavailable';
    const availText =
      item.stockStatus === 'out_of_stock'
        ? 'Out of stock'
        : item.stockStatus === 'low_stock'
          ? 'Low stock'
          : 'In stock';

    doc.fillColor('#142F2D').fontSize(8.5);
    doc.text(String(idx + 1).padStart(2, '0'), colX[0], y + 3, { width: colW[0] });
    doc.text(item.medicineName, colX[1], y + 3, { width: colW[1], ellipsis: true });
    doc.fillColor('#475569').text(item.packSize, colX[2], y + 3, { width: colW[2], ellipsis: true });
    doc.text(mrpText, colX[3], y + 3, { width: colW[3], align: 'right' });
    doc.fillColor('#007D69').text(sellingText, colX[4], y + 3, {
      width: colW[4],
      align: 'right',
    });
    doc.text(saveText, colX[5], y + 3, { width: colW[5], align: 'right' });
    doc
      .fillColor(
        item.stockStatus === 'out_of_stock'
          ? '#B33D3D'
          : item.stockStatus === 'low_stock'
            ? '#A05A00'
            : '#08765A'
      )
      .text(availText, colX[6], y + 3, { width: colW[6], align: 'right' });

    doc.moveTo(36, y + 18).lineTo(559, y + 18).lineWidth(0.5).strokeColor('#E2EAE6').stroke();
    y += 20;
  });

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc
      .fontSize(8)
      .fillColor('#64748B')
      .text(`Page ${i + 1} of ${range.count}`, 36, 798, { align: 'right', width: 523 });
  }
  doc.end();
});

publicRouter.get('/medicines/:id', async (req, res) => {
  const settings = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();
  const isAdminPreview = settings && !settings.isPublished ? await hasValidAdminSession(req) : false;
  if (!settings || (!settings.isPublished && !isAdminPreview)) {
    return sendError(res, 404, 'NOT_PUBLISHED', 'Store directory is not published');
  }

  const item = await getPublicMedicineById(
    settings.activeInventoryVersion,
    req.params.id,
    settings.lowStockThreshold ?? 5
  );
  if (!item) {
    return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');
  }

  return sendSuccess(res, {
    item,
    review: computeReviewStatus(
      settings.lastReviewedAt,
      settings.reviewIntervalDays,
      settings.reviewReminderDays,
      settings.lastInventoryUpdatedAt
    ),
    store: {
      storeName: settings.storeName,
      phone: settings.phone,
    },
  });
});

publicRouter.get('/uploads/:filename', async (req, res) => {
  const safePath = resolveSafeUploadPath('public', req.params.filename);
  if (!safePath) {
    return sendError(res, 400, 'INVALID_FILENAME', 'Invalid file name');
  }
  try {
    await fs.access(safePath);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(safePath);
  } catch {
    return sendError(res, 404, 'FILE_NOT_FOUND', 'File not found');
  }
});
