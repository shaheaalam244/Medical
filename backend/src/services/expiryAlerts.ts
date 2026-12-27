import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { Batch } from '../models/Batch.js';
import { Product } from '../models/Product.js';
import { SupplierReturn } from '../models/SupplierReturn.js';
import { StockMovement } from '../models/StockMovement.js';
import { ensureStoreSettings } from './store.js';
import { escapeCsvCell, escapeRegex } from '../utils/security.js';
import { formatInrFromPaise } from '../utils/currency.js';
import { formatIstDateOnly, formatIstDateTime } from '../utils/date.js';

export interface ExpiryAlertQueryParams {
  period?: string;
  startDate?: string;
  endDate?: string;
  category?: string;
  supplier?: string;
  batchStatus?: string;
  q?: string;
  page?: number;
  limit?: number;
  canViewFinancials: boolean;
}

export async function queryExpiryAlerts(params: ExpiryAlertQueryParams) {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  const d7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const d15 = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
  const d30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const d60 = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  const d90 = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const period = params.period || '30';
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const batchStatus = params.batchStatus || 'active';

  // Summary counts & valuation (active batches with quantity > 0)
  const [summaryAgg, suppliersList] = await Promise.all([
    Batch.aggregate([
      {
        $match: {
          inventoryVersion: ver,
          status: 'active',
          quantity: { $gt: 0 },
        },
      },
      {
        $lookup: {
          from: Product.collection.name,
          localField: 'productId',
          foreignField: '_id',
          as: 'product',
        },
      },
      { $unwind: '$product' },
      { $match: { 'product.status': 'active' } },
      {
        $project: {
          quantity: 1,
          expiryDate: 1,
          purchasePricePaise: '$product.purchasePricePaise',
        },
      },
      {
        $group: {
          _id: null,
          expiredCount: {
            $sum: { $cond: [{ $lte: ['$expiryDate', now] }, 1, 0] },
          },
          within7Count: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$expiryDate', now] }, { $lte: ['$expiryDate', d7] }] },
                1,
                0,
              ],
            },
          },
          within30Count: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$expiryDate', now] }, { $lte: ['$expiryDate', d30] }] },
                1,
                0,
              ],
            },
          },
          within90Count: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$expiryDate', now] }, { $lte: ['$expiryDate', d90] }] },
                1,
                0,
              ],
            },
          },
          stockAtRiskPaise: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$expiryDate', now] }, { $lte: ['$expiryDate', d90] }] },
                { $multiply: ['$quantity', { $ifNull: ['$purchasePricePaise', 0] }] },
                0,
              ],
            },
          },
          expiredStockValuePaise: {
            $sum: {
              $cond: [
                { $lte: ['$expiryDate', now] },
                { $multiply: ['$quantity', { $ifNull: ['$purchasePricePaise', 0] }] },
                0,
              ],
            },
          },
          missingPurchaseCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $lte: ['$expiryDate', d90] },
                    { $lte: [{ $ifNull: ['$purchasePricePaise', 0] }, 0] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Batch.distinct('supplierName', {
      inventoryVersion: ver,
      supplierName: { $nin: ['', null] },
    }),
  ]);

  const sumRow = summaryAgg[0] || {
    expiredCount: 0,
    within7Count: 0,
    within30Count: 0,
    within90Count: 0,
    stockAtRiskPaise: 0,
    expiredStockValuePaise: 0,
    missingPurchaseCount: 0,
  };

  // Build filtered query
  const match: Record<string, unknown> = {
    inventoryVersion: ver,
    quantity: { $gt: 0 },
  };
  if (batchStatus !== 'all') {
    match.status = batchStatus;
  }

  if (period === 'expired') {
    match.expiryDate = { $lte: now };
  } else if (period === '7') {
    match.expiryDate = { $gt: now, $lte: d7 };
  } else if (period === '15') {
    match.expiryDate = { $gt: now, $lte: d15 };
  } else if (period === '30') {
    match.expiryDate = { $gt: now, $lte: d30 };
  } else if (period === '60') {
    match.expiryDate = { $gt: now, $lte: d60 };
  } else if (period === '90') {
    match.expiryDate = { $gt: now, $lte: d90 };
  } else if (period === 'upcoming') {
    match.expiryDate = { $gt: now };
  } else if (period === 'custom') {
    const range: Record<string, Date> = {};
    if (params.startDate) {
      const sd = new Date(params.startDate);
      if (!Number.isNaN(sd.getTime())) range.$gte = sd;
    }
    if (params.endDate) {
      const ed = new Date(params.endDate);
      if (!Number.isNaN(ed.getTime())) {
        ed.setUTCHours(23, 59, 59, 999);
        range.$lte = ed;
      }
    }
    if (Object.keys(range).length > 0) match.expiryDate = range;
  }
  // 'all' = no expiryDate filter

  if (params.supplier?.trim()) {
    match.supplierName = params.supplier.trim();
  }

  const pipeline: mongoose.PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: Product.collection.name,
        localField: 'productId',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: '$product' },
    { $match: { 'product.status': 'active' } },
  ];

  if (params.category?.trim()) {
    pipeline.push({
      $match: { 'product.categorySlug': params.category.trim().toLowerCase() },
    });
  }

  if (params.q?.trim()) {
    const rx = new RegExp(escapeRegex(params.q.trim().slice(0, 120)), 'i');
    pipeline.push({
      $match: {
        $or: [
          { batchNo: rx },
          { sku: rx },
          { supplierName: rx },
          { 'product.medicineName': rx },
          { 'product.salt': rx },
        ],
      },
    });
  }

  pipeline.push(
    { $sort: { expiryDate: 1, _id: 1 } },
    {
      $facet: {
        metadata: [{ $count: 'total' }],
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      },
    }
  );

  const [agg] = await Batch.aggregate(pipeline);
  const total = agg?.metadata?.[0]?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rawItems = (agg?.items || []) as Record<string, unknown>[];

  const mapBatchRow = (b: Record<string, unknown>): {
    id: string;
    productId: string;
    medicineName: string;
    strength: string;
    salt: string;
    manufacturer: string;
    imageUrl: string;
    sku: string;
    packSize: string;
    unit: string;
    categorySlug: string;
    supplierName: string;
    batchNo: string;
    mfgDate: Date | string | null;
    expiryDate: Date | string;
    quantity: number;
    status: string;
    version: number;
    daysRemaining: number;
    isExpired: boolean;
    sellingPricePaise: number;
    purchasePricePaise?: number;
    stockValuePaise?: number;
  } => {
    const prod = b.product as Record<string, unknown>;
    const expDate = new Date(b.expiryDate as Date);
    const expDayStart = new Date(expDate);
    expDayStart.setUTCHours(0, 0, 0, 0);
    const daysRemaining = Math.ceil(
      (expDayStart.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000)
    );
    const purchasePricePaise = Number(prod.purchasePricePaise || 0);
    const qty = Number(b.quantity || 0);

    return {
      id: String(b._id),
      productId: String(b.productId),
      medicineName: String(prod.medicineName || ''),
      strength: String(prod.strength || ''),
      salt: String(prod.salt || ''),
      manufacturer: String(prod.manufacturer || ''),
      imageUrl: String(prod.imageUrl || ''),
      sku: String(b.sku || ''),
      packSize: String(prod.packSize || ''),
      unit: String(prod.unit || ''),
      categorySlug: String(prod.categorySlug || ''),
      supplierName: String(b.supplierName || ''),
      batchNo: String(b.batchNo || ''),
      mfgDate: (b.mfgDate as Date | string | null) || null,
      expiryDate: expDate,
      quantity: qty,
      status: String(b.status || 'active'),
      version: Number(b.version || 1),
      daysRemaining,
      isExpired: expDate <= now,
      sellingPricePaise: Number(prod.sellingPricePaise || 0),
      ...(params.canViewFinancials
        ? {
            purchasePricePaise,
            stockValuePaise: qty * purchasePricePaise,
          }
        : {}),
    };
  };

  const items = rawItems.map(mapBatchRow);

  // If empty and no search query, fetch nearest 5 upcoming expiries outside selected window
  let nearestUpcoming: ReturnType<typeof mapBatchRow>[] = [];
  if (items.length === 0 && !params.q?.trim()) {
    const nearestAgg = await Batch.aggregate([
      {
        $match: {
          inventoryVersion: ver,
          status: 'active',
          quantity: { $gt: 0 },
          expiryDate: { $gt: now },
        },
      },
      {
        $lookup: {
          from: Product.collection.name,
          localField: 'productId',
          foreignField: '_id',
          as: 'product',
        },
      },
      { $unwind: '$product' },
      { $match: { 'product.status': 'active' } },
      { $sort: { expiryDate: 1 } },
      { $limit: 5 },
    ]);
    nearestUpcoming = nearestAgg.map(mapBatchRow);
  }

  return {
    items,
    nearestUpcoming,
    suppliers: (suppliersList as string[]).sort(),
    lastCheckedAt: now.toISOString(),
    summary: {
      expiredCount: sumRow.expiredCount,
      within7Count: sumRow.within7Count,
      within30Count: sumRow.within30Count,
      within90Count: sumRow.within90Count,
      valuationIncomplete: sumRow.missingPurchaseCount > 0,
      canViewFinancials: params.canViewFinancials,
      ...(params.canViewFinancials
        ? {
            stockAtRiskPaise: sumRow.stockAtRiskPaise,
            expiredStockValuePaise: sumRow.expiredStockValuePaise,
          }
        : {}),
    },
    meta: { page, limit, total, totalPages },
  };
}

export async function generateExpiryReport(opts: {
  format: 'pdf' | 'excel' | 'csv';
  reportType: string;
  startDate?: string;
  endDate?: string;
  canViewFinancials: boolean;
}): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const storeName = settings.storeName || 'Medical Store';
  const generatedAt = formatIstDateTime(new Date());

  if (opts.reportType === 'returns') {
    const returns = await SupplierReturn.find({ inventoryVersion: ver })
      .sort({ returnDate: -1 })
      .limit(500)
      .lean();
    if (opts.format === 'csv') {
      const header = ['Medicine', 'SKU', 'Batch', 'Supplier', 'Qty', 'Date', 'Status', 'Reason'];
      const lines = [
        header.join(','),
        ...returns.map((r) =>
          [
            r.medicineName,
            r.sku,
            r.batchNo,
            r.supplierName,
            r.returnQuantity,
            formatIstDateOnly(r.returnDate),
            r.status,
            r.returnReason,
          ]
            .map(escapeCsvCell)
            .join(',')
        ),
      ];
      return {
        buffer: Buffer.from(lines.join('\n'), 'utf8'),
        contentType: 'text/csv; charset=utf-8',
        filename: 'supplier-returns-report.csv',
      };
    }
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Supplier Returns');
    ws.addRow([`${storeName} — Supplier Return History (${generatedAt})`]);
    ws.addRow(['Medicine', 'SKU', 'Batch', 'Supplier', 'Qty', 'Return Date', 'Status', 'Reason']);
    for (const r of returns) {
      ws.addRow([
        r.medicineName,
        r.sku,
        r.batchNo,
        r.supplierName,
        r.returnQuantity,
        formatIstDateOnly(r.returnDate),
        r.status,
        r.returnReason,
      ]);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer: buf,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'supplier-returns-report.xlsx',
    };
  }

  if (opts.reportType === 'disposals') {
    const disposals = await StockMovement.find({ referenceType: 'disposal' })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Disposal History');
    ws.addRow([`${storeName} — Disposal History (${generatedAt})`]);
    ws.addRow(['SKU', 'Batch', 'Delta', 'Reason', 'Performed By', 'Date']);
    for (const d of disposals) {
      ws.addRow([
        d.sku,
        d.batchNo,
        d.delta,
        d.reason,
        d.performedBy,
        formatIstDateTime(d.createdAt),
      ]);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer: buf,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'disposal-history-report.xlsx',
    };
  }

  const periodMap: Record<string, string> = {
    expired: 'expired',
    upcoming: '90',
    supplier: '90',
    at_risk: '90',
    custom: 'custom',
  };
  const result = await queryExpiryAlerts({
    period: periodMap[opts.reportType] || '90',
    startDate: opts.startDate,
    endDate: opts.endDate,
    page: 1,
    limit: 100,
    canViewFinancials: opts.canViewFinancials,
  });

  if (opts.format === 'csv') {
    const header = [
      'Medicine',
      'Strength',
      'SKU',
      'Batch',
      'Supplier',
      'Qty',
      'Unit',
      'Expiry Date',
      'Days Remaining',
      'Status',
    ];
    if (opts.canViewFinancials) header.push('Stock Value (INR)');
    const lines = [
      header.join(','),
      ...result.items.map((i) => {
        const row: (string | number)[] = [
          i.medicineName,
          i.strength,
          i.sku,
          i.batchNo,
          i.supplierName || '—',
          i.quantity,
          i.unit,
          formatIstDateOnly(i.expiryDate),
          i.daysRemaining,
          i.status,
        ];
        if (opts.canViewFinancials) {
          row.push(((i.stockValuePaise || 0) / 100).toFixed(2));
        }
        return row.map(escapeCsvCell).join(',');
      }),
    ];
    return {
      buffer: Buffer.from(lines.join('\n'), 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      filename: `expiry-report-${opts.reportType}.csv`,
    };
  }

  if (opts.format === 'excel') {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Expiry Report');
    ws.addRow([`${storeName} — Expiry Report (${opts.reportType.toUpperCase()})`]);
    ws.addRow([`Generated: ${generatedAt}`]);
    const header = [
      'Medicine',
      'Strength',
      'SKU',
      'Batch No',
      'Supplier',
      'Qty',
      'Unit',
      'Expiry Date',
      'Days Remaining',
      'Status',
    ];
    if (opts.canViewFinancials) header.push('Stock Value (INR)');
    ws.addRow(header);
    for (const i of result.items) {
      const row: (string | number)[] = [
        i.medicineName,
        i.strength,
        i.sku,
        i.batchNo,
        i.supplierName || '—',
        i.quantity,
        i.unit,
        formatIstDateOnly(i.expiryDate),
        i.daysRemaining,
        i.status,
      ];
      if (opts.canViewFinancials) {
        row.push(((i.stockValuePaise || 0) / 100).toFixed(2));
      }
      ws.addRow(row);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer: buf,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `expiry-report-${opts.reportType}.xlsx`,
    };
  }

  // PDF format
  const buf = await new Promise<Buffer>((resolve) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    doc.fontSize(16).fillColor('#103E34').text(storeName);
    doc.fontSize(12).fillColor('#007D69').text(`Expiry Alerts Report — ${opts.reportType.toUpperCase()}`);
    doc.fontSize(9).fillColor('#536563').text(`Generated: ${generatedAt}`);
    if (opts.canViewFinancials) {
      doc.text(
        `Upcoming 90d Stock at Risk: ${formatInrFromPaise(result.summary.stockAtRiskPaise || 0)} | Expired Stock Value: ${formatInrFromPaise(result.summary.expiredStockValuePaise || 0)}`
      );
    }
    doc.moveDown(0.7);

    for (const i of result.items) {
      const valText = opts.canViewFinancials
        ? ` | Value: ${formatInrFromPaise(i.stockValuePaise || 0)}`
        : '';
      doc
        .fontSize(8.5)
        .fillColor('#172B29')
        .text(
          `${i.medicineName} ${i.strength} (${i.batchNo}) — Qty: ${i.quantity} ${i.unit} | Exp: ${formatIstDateOnly(i.expiryDate)} (${i.daysRemaining <= 0 ? 'Expired' : `${i.daysRemaining}d left`})${valText}`
        );
    }
    doc.end();
  });

  return {
    buffer: buf,
    contentType: 'application/pdf',
    filename: `expiry-report-${opts.reportType}.pdf`,
  };
}
