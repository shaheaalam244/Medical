import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { AuthenticatedRequest, requireAdminAuth } from '../../middleware/auth.js';
import { Batch } from '../../models/Batch.js';
import { Licence } from '../../models/Licence.js';
import { Pharmacist } from '../../models/Pharmacist.js';
import { InventoryReview } from '../../models/InventoryReview.js';
import { PriceChange } from '../../models/PriceChange.js';
import { ReportHistory } from '../../models/ReportHistory.js';
import { ensureStoreSettings } from '../../services/store.js';
import {
  generateQrPosterPdf,
  generateQrPosterPng,
  generateStandaloneQrPng,
  PosterLang,
  PosterSize,
} from '../../services/qrPoster.js';
import { resolvePublicImageUrl } from '../../services/uploads.js';
import { recordAuditEvent } from '../../services/audit.js';
import {
  buildStructuredReport,
  generateStructuredCsvBuffer,
  generateStructuredExcelBuffer,
  getReportsAnalytics,
} from '../../services/reportsAnalytics.js';
import { queryPublicMedicines } from '../../services/inventory.js';
import { formatInrFromPaise } from '../../utils/currency.js';
import { formatDateOnly, formatIstDateTime } from '../../utils/date.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';

export const adminReportsRouter = Router();
adminReportsRouter.use(requireAdminAuth);

const reportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    sendError(res, 429, 'RATE_LIMITED', 'Too many report requests. Please try again shortly.');
  },
});

function getFontPaths() {
  const base = path.resolve(process.cwd(), 'assets/fonts');
  const latin = path.join(base, 'NotoSans-Regular.ttf');
  const devanagari = path.join(base, 'NotoSansDevanagari-Regular.ttf');
  return {
    latin: fs.existsSync(latin) ? latin : null,
    devanagari: fs.existsSync(devanagari) ? devanagari : null,
  };
}

function createPdfDoc(title: string, landscape = false) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: landscape ? 'landscape' : 'portrait',
    margin: 36,
    bufferPages: true,
    info: { Title: title },
  });

  const fonts = getFontPaths();
  if (fonts.latin) {
    doc.registerFont('Latin', fonts.latin);
    doc.font('Latin');
  }
  if (fonts.devanagari) {
    doc.registerFont('Hindi', fonts.devanagari);
  }
  return { doc, fonts };
}

function addPageNumbers(doc: PDFKit.PDFDocument) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.fontSize(8).fillColor('#555555');
    doc.text(
      `Page ${i + 1} of ${range.count}`,
      doc.page.margins.left,
      doc.page.height - doc.page.margins.bottom + 8,
      {
        align: 'right',
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
      }
    );
  }
}

function drawTable(
  doc: PDFKit.PDFDocument,
  headers: { label: string; width: number; align?: 'left' | 'right' }[],
  rows: string[][],
  fonts: { latin: string | null; devanagari: string | null }
) {
  const startX = doc.page.margins.left;
  const pageBottom = doc.page.height - doc.page.margins.bottom - 20;

  const drawHeaderRow = () => {
    const y = doc.y;
    let x = startX;
    const totalW = headers.reduce((acc, h) => acc + h.width, 0);
    doc.save();
    doc.rect(startX, y, totalW, 20).fill('#0f4c4c');
    doc.fillColor('#ffffff').fontSize(8);
    if (fonts.latin) doc.font('Latin');
    for (const h of headers) {
      doc.text(h.label, x + 4, y + 6, { width: h.width - 8, align: h.align || 'left' });
      x += h.width;
    }
    doc.restore();
    doc.y = y + 22;
  };

  drawHeaderRow();

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    doc.fontSize(8);
    if (fonts.latin) doc.font('Latin');

    let maxH = 16;
    headers.forEach((h, i) => {
      const cellH = doc.heightOfString(row[i] || '', { width: h.width - 8 }) + 6;
      if (cellH > maxH) maxH = cellH;
    });

    if (doc.y + maxH > pageBottom) {
      doc.addPage();
      drawHeaderRow();
    }

    const rowY = doc.y;
    const totalW = headers.reduce((acc, h) => acc + h.width, 0);
    if (rIdx % 2 === 1) {
      doc.save();
      doc.rect(startX, rowY, totalW, maxH).fill('#f4f7f6');
      doc.restore();
    }

    let x = startX;
    doc.fillColor('#111827');
    headers.forEach((h, i) => {
      doc.text(row[i] || '', x + 4, rowY + 3, {
        width: h.width - 8,
        align: h.align || 'left',
      });
      x += h.width;
    });

    doc.y = rowY + maxH;
  }
}

function getValidatedQrUrl(): { url: string; isLocalOrTest: boolean } {
  const base = env.PUBLIC_SITE_URL;
  const parsed = new URL(base);
  const host = parsed.hostname.toLowerCase();
  const isLocalOrTest =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    host.endsWith('.test') ||
    host.endsWith('.example');
  return { url: `${base}/#stock`, isLocalOrTest };
}

adminReportsRouter.get('/qr', reportLimiter, async (req, res) => {
  const format = typeof req.query.format === 'string' ? req.query.format : 'meta';
  const size: PosterSize = req.query.size === 'a5' ? 'a5' : 'a4';
  const lang: PosterLang =
    req.query.lang === 'en' || req.query.lang === 'hi' ? req.query.lang : 'bilingual';
  const { url, isLocalOrTest } = getValidatedQrUrl();

  if (env.NODE_ENV === 'production' && isLocalOrTest) {
    return sendError(
      res,
      400,
      'INVALID_PRODUCTION_QR_URL',
      'Cannot generate production QR code pointing to localhost or a test URL. Set PUBLIC_SITE_URL to the store domain.'
    );
  }

  const settings = await ensureStoreSettings();
  const storeTitle = settings.storeName || 'Medical Store';

  if (format === 'meta') {
    return sendSuccess(res, {
      url,
      storeName: storeTitle,
      storeNameHi: settings.storeNameHi || '',
      logoUrl: settings.logoFilename ? resolvePublicImageUrl(settings.logoFilename) : '',
      address: settings.licensedAddress || '',
      addressHi: settings.licensedAddressHi || '',
      phone: settings.phone || '',
      whatsappNumber: settings.whatsappNumber || '',
      openingHours: settings.openingHours || '',
      openingHoursHi: settings.openingHoursHi || '',
      websiteDisplay: url.replace(/^https?:\/\//i, '').replace(/\/#stock$/, ''),
      isLocalOrTest,
      domainChangeNotice:
        'This QR code points permanently to your online medicine catalogue. Inventory and price updates sync automatically without reprinting.',
    });
  }

  if (format === 'svg') {
    const svg = await QRCode.toString(url, {
      type: 'svg',
      width: 600,
      margin: 4,
      errorCorrectionLevel: 'H',
    });
    res.setHeader('Content-Type', 'image/svg+xml');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', 'attachment; filename="store-qr-only.svg"');
    }
    return res.status(200).send(svg);
  }

  if (format === 'qr_only' || format === 'qr') {
    const qrBuf = await generateStandaloneQrPng(url);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', 'attachment; filename="store-qr-only-2000px.png"');
    return res.status(200).send(qrBuf);
  }

  if (format === 'png') {
    const posterPng = await generateQrPosterPng({ url, settings, size, lang });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="store-qr-poster-${size}.png"`);
    return res.status(200).send(posterPng);
  }

  // Branded A4/A5 Counter Poster PDF
  const pdfBuf = await generateQrPosterPdf({ url, settings, size, lang });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="store-qr-poster-${size}.pdf"`);
  return res.status(200).send(pdfBuf);
});

adminReportsRouter.get('/reports/pdf', reportLimiter, async (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type : 'stock_list';
  if (type === 'counter_poster') {
    res.redirect(307, '/api/v1/admin/qr?format=pdf');
    return;
  }

  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const storeTitle = settings.storeName || 'Medical Store';
  const isLandscape = type === 'stock_list' || type === 'price_changes';
  const { doc, fonts } = createPdfDoc(`${storeTitle} - ${type}`, isLandscape);

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  doc.on('end', () => {
    const pdfBuf = Buffer.concat(chunks);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${type}.pdf"`);
    res.status(200).send(pdfBuf);
  });

  doc.fontSize(15).fillColor('#0f4c4c').text(storeTitle);
  if (settings.storeNameHi && fonts.devanagari) {
    doc.font('Hindi').fontSize(11).fillColor('#374151').text(settings.storeNameHi);
  }
  if (fonts.latin) doc.font('Latin');
  doc.fontSize(9).fillColor('#4b5563').text(
    `Generated: ${formatIstDateTime(new Date())}  |  Last Reviewed: ${formatIstDateTime(settings.lastReviewedAt)}`
  );
  doc.moveDown(0.6);

  if (type === 'stock_list') {
    doc.fontSize(12).fillColor('#111827').text('Full Medicine Stock & Retail Price List');
    doc.moveDown(0.4);
    const { items } = await queryPublicMedicines({ inventoryVersion: ver, unpaginated: true });
    drawTable(
      doc,
      [
        { label: 'Medicine', width: 140 },
        { label: 'Salt', width: 140 },
        { label: 'Strength', width: 65 },
        { label: 'Manufacturer', width: 110 },
        { label: 'Pack', width: 65 },
        { label: 'Qty', width: 45, align: 'right' },
        { label: 'Status', width: 65 },
        { label: 'MRP', width: 65, align: 'right' },
        { label: 'Price', width: 65, align: 'right' },
      ],
      items.map((i) => [
        i.medicineName,
        i.salt,
        i.strength || '-',
        i.manufacturer,
        `${i.packSize} (${i.unit})`,
        String(i.availableQuantity),
        i.stockStatus === 'in_stock' ? 'In Stock' : 'Out of Stock',
        formatInrFromPaise(i.mrpPaise),
        formatInrFromPaise(i.sellingPricePaise),
      ]),
      fonts
    );
  } else if (type === 'expired_batches') {
    doc.fontSize(12).fillColor('#111827').text('Expired Batches Report');
    doc.moveDown(0.4);
    const now = new Date();
    const expired = await Batch.find({
      inventoryVersion: ver,
      expiryDate: { $lte: now },
    })
      .sort({ expiryDate: 1 })
      .lean();
    drawTable(
      doc,
      [
        { label: 'SKU', width: 110 },
        { label: 'Batch No', width: 100 },
        { label: 'Expiry Date', width: 95 },
        { label: 'Quantity', width: 70, align: 'right' },
        { label: 'Status', width: 90 },
      ],
      expired.map((b) => [
        b.sku,
        b.batchNo,
        formatDateOnly(b.expiryDate),
        String(b.quantity),
        b.status,
      ]),
      fonts
    );
  } else if (type === 'review_history') {
    doc.fontSize(12).fillColor('#111827').text('Weekly Inventory Review History');
    doc.moveDown(0.4);
    const reviews = await InventoryReview.find().sort({ reviewedAt: -1 }).limit(50).lean();
    drawTable(
      doc,
      [
        { label: 'Reviewed At (IST)', width: 140 },
        { label: 'Reviewed By', width: 90 },
        { label: 'Total', width: 55, align: 'right' },
        { label: 'In Stock', width: 60, align: 'right' },
        { label: 'Zero', width: 50, align: 'right' },
        { label: 'Notes', width: 125 },
      ],
      reviews.map((r) => [
        formatIstDateTime(r.reviewedAt),
        r.reviewedBy,
        String(r.totalProducts),
        String(r.inStockCount),
        String(r.zeroStockCount),
        r.notes || '-',
      ]),
      fonts
    );
  } else if (type === 'price_changes') {
    doc.fontSize(12).fillColor('#111827').text('Price Change Audit Report');
    doc.moveDown(0.4);
    const changes = await PriceChange.find().sort({ createdAt: -1 }).limit(100).lean();
    drawTable(
      doc,
      [
        { label: 'Date (IST)', width: 130 },
        { label: 'SKU', width: 95 },
        { label: 'Medicine', width: 135 },
        { label: 'Old MRP', width: 70, align: 'right' },
        { label: 'New MRP', width: 70, align: 'right' },
        { label: 'Old Price', width: 70, align: 'right' },
        { label: 'New Price', width: 70, align: 'right' },
        { label: 'By', width: 80 },
      ],
      changes.map((c) => [
        formatIstDateTime(c.createdAt),
        c.sku,
        c.medicineName,
        formatInrFromPaise(c.oldMrpPaise),
        formatInrFromPaise(c.newMrpPaise),
        formatInrFromPaise(c.oldSellingPricePaise),
        formatInrFromPaise(c.newSellingPricePaise),
        c.changedBy,
      ]),
      fonts
    );
  } else {
    // inspection_summary
    doc.fontSize(12).fillColor('#111827').text('Store Disclosure & Inspection Support Summary');
    doc.moveDown(0.5);
    doc.fontSize(10).text(`Store Name: ${settings.storeName}`);
    doc.text(`Licence Holder: ${settings.licenceHolderName}`);
    doc.text(`Licensed Address: ${settings.licensedAddress}`);
    doc.text(`Phone: ${settings.phone}${settings.email ? ` | Email: ${settings.email}` : ''}`);
    doc.text(`Opening Hours: ${settings.openingHours}`);
    doc.moveDown(0.6);

    const [licences, pharmacists] = await Promise.all([
      Licence.find({ status: 'active' }).lean(),
      Pharmacist.find({ appointmentStatus: 'active' }).lean(),
    ]);

    doc.fontSize(11).text('Active Drug Licences');
    doc.moveDown(0.3);
    drawTable(
      doc,
      [
        { label: 'Type', width: 110 },
        { label: 'Licence Number', width: 140 },
        { label: 'Issued To', width: 130 },
        { label: 'Valid Until', width: 100 },
      ],
      licences.map((l) => [
        l.licenceType,
        l.licenceNumber,
        l.issuedTo,
        l.validUntil ? formatDateOnly(l.validUntil) : 'N/A',
      ]),
      fonts
    );

    doc.moveDown(0.8);
    doc.fontSize(11).text('Appointed Registered Pharmacists');
    doc.moveDown(0.3);
    drawTable(
      doc,
      [
        { label: 'Name', width: 150 },
        { label: 'Registration No', width: 150 },
        { label: 'Qualification', width: 110 },
        { label: 'Status', width: 80 },
      ],
      pharmacists.map((p) => [
        p.name,
        p.registrationNumber,
        p.qualification,
        p.appointmentStatus,
      ]),
      fonts
    );
  }

  addPageNumbers(doc);
  doc.end();
  return;
});

adminReportsRouter.get('/reports/analytics', async (req: AuthenticatedRequest, res) => {
  const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';
  const granularityRaw = typeof req.query.granularity === 'string' ? req.query.granularity : 'daily';
  const granularity: 'daily' | 'weekly' | 'monthly' =
    granularityRaw === 'weekly' || granularityRaw === 'monthly' ? granularityRaw : 'daily';

  const [analytics, recent] = await Promise.all([
    getReportsAnalytics({
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      granularity,
      canViewFinancials,
    }),
    ReportHistory.find().sort({ createdAt: -1 }).limit(req.query.allHistory === '1' ? 50 : 5).lean(),
  ]);

  return sendSuccess(res, {
    ...analytics,
    recentReports: recent.map((r) => ({
      id: r._id.toString(),
      reportType: r.reportType,
      reportName: r.reportName,
      format: r.format,
      dateRangeLabel: r.dateRangeLabel,
      fromDate: r.fromDate,
      toDate: r.toDate,
      recordCount: r.recordCount,
      status: r.status,
      generatedBy: r.generatedBy,
      createdAt: r.createdAt,
    })),
  });
});

adminReportsRouter.get('/reports/preview', async (req: AuthenticatedRequest, res) => {
  const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';
  const type = typeof req.query.type === 'string' ? req.query.type : 'inventory';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));

  const structured = await buildStructuredReport({
    type,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
    expiryPeriod: typeof req.query.expiryPeriod === 'string' ? req.query.expiryPeriod : undefined,
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    canViewFinancials,
  });

  const total = structured.rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pagedRows = structured.rows.slice((page - 1) * limit, page * limit);

  return sendSuccess(
    res,
    {
      title: structured.title,
      dateRangeLabel: structured.dateRangeLabel,
      columns: structured.columns,
      rows: pagedRows,
      totalRecords: total,
    },
    200,
    { page, limit, total, totalPages }
  );
});

adminReportsRouter.get(
  '/reports/download',
  reportLimiter,
  async (req: AuthenticatedRequest, res) => {
    const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';
    const type = typeof req.query.type === 'string' ? req.query.type : 'inventory';
    const formatRaw = typeof req.query.format === 'string' ? req.query.format : 'pdf';
    const format: 'pdf' | 'xlsx' | 'csv' =
      formatRaw === 'xlsx' || formatRaw === 'csv' ? formatRaw : 'pdf';

    const settings = await ensureStoreSettings();
    const storeName = settings.storeName || 'Medical Store';
    const structured = await buildStructuredReport({
      type,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      expiryPeriod: typeof req.query.expiryPeriod === 'string' ? req.query.expiryPeriod : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      canViewFinancials,
    });

    await ReportHistory.create({
      reportType: type,
      reportName: structured.title,
      format,
      dateRangeLabel: structured.dateRangeLabel,
      fromDate: typeof req.query.from === 'string' ? req.query.from : '',
      toDate: typeof req.query.to === 'string' ? req.query.to : '',
      recordCount: structured.rows.length,
      generatedBy: req.auth!.username,
    });

    await recordAuditEvent({
      action: 'reports.downloaded',
      entityType: 'ReportHistory',
      entityId: type,
      summary: `Generated ${structured.title} (${format.toUpperCase()}, ${structured.rows.length} records)`,
      actor: req.auth!.username,
      requestId: getRequestId(req),
    });

    if (format === 'xlsx') {
      const buf = await generateStructuredExcelBuffer(
        storeName,
        structured.title,
        structured.dateRangeLabel,
        structured.columns,
        structured.rows
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${type}-report.xlsx"`);
      return res.send(buf);
    }

    if (format === 'csv') {
      const buf = generateStructuredCsvBuffer(structured.columns, structured.rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${type}-report.csv"`);
      return res.send(buf);
    }

    // PDF
    const landscape = structured.columns.length > 6;
    const { doc, fonts } = createPdfDoc(structured.title, landscape);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${type}-report.pdf"`);
    doc.pipe(res);

    if (fonts.latin) doc.font('Latin');
    doc.fontSize(15).fillColor('#103B35').text(storeName);
    doc.fontSize(8.5).fillColor('#536563').text(`${settings.licensedAddress || ''} ${settings.phone ? `· ${settings.phone}` : ''}`);
    doc.moveDown(0.4);
    doc.fontSize(12).fillColor('#007D69').text(structured.title);
    doc.fontSize(8.5).fillColor('#536563').text(`Date Range: ${structured.dateRangeLabel} | Generated: ${formatIstDateTime(new Date())} | Prepared by: ${req.auth!.username}`);
    doc.moveDown(0.5);

    const usableW = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const colW = Math.floor(usableW / Math.max(1, structured.columns.length));
    const headers = structured.columns.map((c) => ({ label: c, width: colW }));
    drawTable(
      doc,
      headers,
      structured.rows.map((r) => r.map((cell) => String(cell ?? ''))),
      fonts
    );

    addPageNumbers(doc);
    doc.end();
    return;
  }
);
