import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { Product } from '../models/Product.js';
import { Batch } from '../models/Batch.js';
import { Licence } from '../models/Licence.js';
import { InventoryReview, IReviewSnapshotItem } from '../models/InventoryReview.js';
import { ensureStoreSettings } from './store.js';
import { computeReviewStatus, formatIstDateTime, formatIstDateOnly } from '../utils/date.js';
import { formatInrFromPaise } from '../utils/currency.js';
import { validateMedicinePricing } from '../utils/pricingValidation.js';

export interface LiveMedicineSnapshot extends IReviewSnapshotItem {
  lowStockThreshold: number;
  primaryBatchNo: string | null;
  primaryBatchId: string | null;
  batchCount: number;
  hasExpired: boolean;
  hasExpiring: boolean;
  updatedAt: Date;
}

export interface ReviewChangeRow {
  productId: string;
  sku: string;
  medicineName: string;
  packSize: string;
  previousStock: number | null;
  currentStock: number;
  stockDiff: number | null;
  previousPricePaise: number | null;
  currentPricePaise: number;
  priceDiffPaise: number | null;
  changeType: 'stock_changed' | 'price_changed' | 'new_medicine' | 'out_of_stock' | 'archived' | 'expired';
  statusLabel: string;
}

export interface AttentionItem {
  id: string;
  type:
    | 'expired_batch'
    | 'expiring_soon'
    | 'invalid_price'
    | 'missing_price'
    | 'missing_batch'
    | 'discrepancy';
  severity: 'critical' | 'warning';
  title: string;
  subtitle: string;
  href: string;
  actionLabel: string;
  productId?: string;
}

export async function getLiveInventorySnapshot(): Promise<{
  ver: number;
  globalThreshold: number;
  items: LiveMedicineSnapshot[];
  summary: {
    totalMedicines: number;
    inStockCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringBatchesCount: number;
    expiredBatchesCount: number;
  };
  attentionItems: AttentionItem[];
  hasCriticalErrors: boolean;
}> {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [products, batches, expiringBatchesCount, expiredBatchesCount, attentionBatches] =
    await Promise.all([
      Product.find({
        inventoryVersion: ver,
        status: 'active',
        isDeleted: { $ne: true },
        isPublished: { $ne: false },
      })
        .select(
          'sku medicineName packSize unit mrpPaise sellingPricePaise lowStockThreshold updatedAt'
        )
        .sort({ medicineName: 1 })
        .lean(),
      Batch.find({ inventoryVersion: ver })
        .select('productId batchNo expiryDate quantity status')
        .sort({ expiryDate: 1 })
        .lean(),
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
        .select('productId batchNo expiryDate quantity')
        .sort({ expiryDate: 1 })
        .limit(15)
        .lean(),
    ]);

  const batchByProduct = new Map<string, typeof batches>();
  for (const b of batches) {
    const k = b.productId.toString();
    const arr = batchByProduct.get(k) || [];
    arr.push(b);
    batchByProduct.set(k, arr);
  }

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let hasCriticalErrors = false;
  const attentionItems: AttentionItem[] = [];
  const productNameMap = new Map<string, string>();

  const items: LiveMedicineSnapshot[] = products.map((p) => {
    const pid = p._id.toString();
    productNameMap.set(pid, p.medicineName);
    const pBatches = batchByProduct.get(pid) || [];
    const thresh =
      typeof p.lowStockThreshold === 'number' ? p.lowStockThreshold : globalThreshold;

    let availableQuantity = 0;
    let hasExpired = false;
    let hasExpiring = false;
    let primaryBatchNo: string | null = null;
    let primaryBatchId: string | null = null;

    for (const b of pBatches) {
      if (b.status === 'active' && b.expiryDate > now) {
        availableQuantity += b.quantity;
        if (!primaryBatchNo) {
          primaryBatchNo = b.batchNo;
          primaryBatchId = b._id.toString();
        }
        if (b.quantity > 0 && b.expiryDate <= soon) {
          hasExpiring = true;
        }
      } else if (b.status === 'active' && b.quantity > 0 && b.expiryDate <= now) {
        hasExpired = true;
      }
    }

    const stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock' =
      availableQuantity <= 0
        ? 'out_of_stock'
        : availableQuantity <= thresh
          ? 'low_stock'
          : 'in_stock';

    if (stockStatus === 'in_stock') inStockCount++;
    else if (stockStatus === 'low_stock') lowStockCount++;
    else outOfStockCount++;

    const pricingCheck = validateMedicinePricing({
      isPublished: true,
      mrpPaise: p.mrpPaise,
      sellingPricePaise: p.sellingPricePaise,
      availableQuantity,
    });
    if (!pricingCheck.isValid) {
      hasCriticalErrors = true;
      attentionItems.push({
        id: `${pricingCheck.issueType === 'exceeds_mrp' ? 'invalid-price' : 'missing-price'}-${pid}`,
        type: pricingCheck.issueType === 'exceeds_mrp' ? 'invalid_price' : 'missing_price',
        severity: 'critical',
        title: `${p.medicineName}: ${pricingCheck.reason}`,
        subtitle:
          pricingCheck.issueType === 'exceeds_mrp'
            ? `Selling ${formatInrFromPaise(p.sellingPricePaise)} > MRP ${formatInrFromPaise(p.mrpPaise)}`
            : `SKU ${p.sku} — ${pricingCheck.reason}`,
        href: `/admin/weekly-review?filter=issues`,
        actionLabel: 'Fix Now',
        productId: pid,
      });
    }

    if (pBatches.length === 0 && attentionItems.length < 25) {
      attentionItems.push({
        id: `missing-batch-${pid}`,
        type: 'missing_batch',
        severity: 'warning',
        title: `${p.medicineName}: No batch recorded`,
        subtitle: `SKU ${p.sku} has no batch information`,
        href: `/admin/stock?q=${encodeURIComponent(p.sku)}`,
        actionLabel: 'Review',
        productId: pid,
      });
    }

    return {
      productId: pid,
      sku: p.sku,
      medicineName: p.medicineName,
      packSize: p.packSize,
      unit: p.unit,
      availableQuantity,
      sellingPricePaise: p.sellingPricePaise,
      mrpPaise: p.mrpPaise,
      stockStatus,
      lowStockThreshold: thresh,
      primaryBatchNo,
      primaryBatchId,
      batchCount: pBatches.length,
      hasExpired,
      hasExpiring,
      updatedAt: p.updatedAt,
    };
  });

  for (const b of attentionBatches) {
    const pid = b.productId.toString();
    const medName = productNameMap.get(pid) || 'Medicine';
    const expired = b.expiryDate <= now;
    attentionItems.push({
      id: `batch-${b._id.toString()}`,
      type: expired ? 'expired_batch' : 'expiring_soon',
      severity: expired ? 'critical' : 'warning',
      title: `${medName} — Batch ${b.batchNo}`,
      subtitle: expired
        ? `Expired on ${formatIstDateOnly(b.expiryDate)} (${b.quantity} units)`
        : `Expires ${formatIstDateOnly(b.expiryDate)} (${b.quantity} units)`,
      href: `/admin/expiry-alerts?period=${expired ? 'expired' : '30'}`,
      actionLabel: 'View Batch',
      productId: pid,
    });
  }

  return {
    ver,
    globalThreshold,
    items,
    summary: {
      totalMedicines: inStockCount + lowStockCount + outOfStockCount,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      expiringBatchesCount,
      expiredBatchesCount,
    },
    attentionItems: attentionItems.slice(0, 30),
    hasCriticalErrors,
  };
}

export async function computeChangesSinceLastReview(
  liveItems: LiveMedicineSnapshot[],
  ver: number
): Promise<{
  hasBaseline: boolean;
  lastReviewDate: Date | null;
  summary: {
    newMedicines: number;
    stockChanges: number;
    priceChanges: number;
    newlyOutOfStock: number;
    expiredBatches: number;
    archivedMedicines: number;
  };
  rows: ReviewChangeRow[];
}> {
  const lastConfirmed = await InventoryReview.findOne({
    status: 'confirmed',
    'items.0': { $exists: true },
  })
    .sort({ reviewedAt: -1 })
    .lean();

  if (!lastConfirmed || !lastConfirmed.items || lastConfirmed.items.length === 0) {
    return {
      hasBaseline: false,
      lastReviewDate: null,
      summary: {
        newMedicines: 0,
        stockChanges: 0,
        priceChanges: 0,
        newlyOutOfStock: 0,
        expiredBatches: liveItems.filter((i) => i.hasExpired).length,
        archivedMedicines: 0,
      },
      rows: [],
    };
  }

  const prevMap = new Map<string, IReviewSnapshotItem>();
  for (const item of lastConfirmed.items) {
    prevMap.set(item.productId, item);
  }
  const liveMap = new Map<string, LiveMedicineSnapshot>();
  for (const item of liveItems) {
    liveMap.set(item.productId, item);
  }

  const rows: ReviewChangeRow[] = [];
  let newMedicines = 0;
  let stockChanges = 0;
  let priceChanges = 0;
  let newlyOutOfStock = 0;
  let archivedMedicines = 0;
  const expiredBatches = liveItems.filter((i) => i.hasExpired).length;

  for (const cur of liveItems) {
    const prev = prevMap.get(cur.productId);
    if (!prev) {
      newMedicines++;
      rows.push({
        productId: cur.productId,
        sku: cur.sku,
        medicineName: cur.medicineName,
        packSize: cur.packSize,
        previousStock: null,
        currentStock: cur.availableQuantity,
        stockDiff: null,
        previousPricePaise: null,
        currentPricePaise: cur.sellingPricePaise,
        priceDiffPaise: null,
        changeType: 'new_medicine',
        statusLabel: 'New Medicine',
      });
      continue;
    }

    const stockDiff = cur.availableQuantity - prev.availableQuantity;
    const priceDiff = cur.sellingPricePaise - prev.sellingPricePaise;
    const becameOutOfStock = prev.availableQuantity > 0 && cur.availableQuantity <= 0;

    if (stockDiff !== 0 || priceDiff !== 0 || becameOutOfStock || cur.hasExpired) {
      if (stockDiff !== 0) stockChanges++;
      if (priceDiff !== 0) priceChanges++;
      if (becameOutOfStock) newlyOutOfStock++;

      const changeType: ReviewChangeRow['changeType'] = becameOutOfStock
        ? 'out_of_stock'
        : priceDiff !== 0
          ? 'price_changed'
          : stockDiff !== 0
            ? 'stock_changed'
            : 'expired';

      rows.push({
        productId: cur.productId,
        sku: cur.sku,
        medicineName: cur.medicineName,
        packSize: cur.packSize,
        previousStock: prev.availableQuantity,
        currentStock: cur.availableQuantity,
        stockDiff,
        previousPricePaise: prev.sellingPricePaise,
        currentPricePaise: cur.sellingPricePaise,
        priceDiffPaise: priceDiff,
        changeType,
        statusLabel: becameOutOfStock
          ? 'Out of Stock'
          : priceDiff !== 0 && stockDiff !== 0
            ? 'Stock & Price'
            : priceDiff !== 0
              ? 'Price Changed'
              : stockDiff !== 0
                ? 'Stock Changed'
                : 'Expired Batch',
      });
    }
  }

  // Check archived/removed medicines since last review
  const missingIds = lastConfirmed.items
    .filter((p) => !liveMap.has(p.productId))
    .map((p) => p.productId);

  if (missingIds.length > 0) {
    const validIds = missingIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const archivedDocs = await Product.find({
      _id: { $in: validIds },
      inventoryVersion: ver,
      status: 'archived',
    })
      .select('medicineName')
      .lean();
    const archivedSet = new Set(archivedDocs.map((d) => d._id.toString()));

    for (const prev of lastConfirmed.items) {
      if (!liveMap.has(prev.productId) && archivedSet.has(prev.productId)) {
        archivedMedicines++;
        rows.push({
          productId: prev.productId,
          sku: prev.sku,
          medicineName: prev.medicineName,
          packSize: prev.packSize,
          previousStock: prev.availableQuantity,
          currentStock: 0,
          stockDiff: -prev.availableQuantity,
          previousPricePaise: prev.sellingPricePaise,
          currentPricePaise: prev.sellingPricePaise,
          priceDiffPaise: 0,
          changeType: 'archived',
          statusLabel: 'Archived',
        });
      }
    }
  }

  return {
    hasBaseline: true,
    lastReviewDate: lastConfirmed.reviewedAt,
    summary: {
      newMedicines,
      stockChanges,
      priceChanges,
      newlyOutOfStock,
      expiredBatches,
      archivedMedicines,
    },
    rows,
  };
}

export async function generateWeeklyReviewPdfBuffer(reviewId?: string): Promise<Buffer> {
  const settings = await ensureStoreSettings();
  const licences = await Licence.find({ status: 'active' }).lean();

  let titleDate = formatIstDateTime(new Date());
  let reviewedBy = settings.lastReviewedBy || 'Store Admin';
  let notes = '';
  let nextDueStr = '';
  let summary = {
    totalMedicines: 0,
    inStockCount: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    expiredBatchesCount: 0,
  };
  let items: IReviewSnapshotItem[] = [];

  if (reviewId && reviewId !== 'current' && mongoose.Types.ObjectId.isValid(reviewId)) {
    const doc = await InventoryReview.findById(reviewId).lean();
    if (doc) {
      titleDate = formatIstDateTime(doc.reviewedAt);
      reviewedBy = doc.reviewedBy;
      notes = doc.notes || '';
      nextDueStr = doc.nextReviewDueAt ? formatIstDateOnly(doc.nextReviewDueAt) : '';
      summary = {
        totalMedicines: doc.totalProducts,
        inStockCount: doc.inStockCount,
        lowStockCount: doc.lowStockCount || 0,
        outOfStockCount: doc.zeroStockCount,
        expiredBatchesCount: doc.expiredBatchesCount,
      };
      items = doc.items || [];
    }
  }

  if (items.length === 0) {
    const live = await getLiveInventorySnapshot();
    summary = live.summary;
    items = live.items;
    const status = computeReviewStatus(
      settings.lastReviewedAt,
      settings.reviewIntervalDays,
      settings.reviewReminderDays,
      settings.lastInventoryUpdatedAt
    );
    nextDueStr = status.dueDateIst || '7 days after confirmation';
  }

  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    doc.fontSize(17).fillColor('#103E34').text(settings.storeName || 'Medical Store');
    doc
      .fontSize(9)
      .fillColor('#526A63')
      .text(settings.licensedAddress || '')
      .text(
        `Licences: ${licences.map((l) => `${l.licenceType} (${l.licenceNumber})`).join(' | ') || 'N/A'}`
      );
    doc.moveDown(0.5);
    doc.fontSize(13).fillColor('#007D69').text('Weekly Stock Review Report (Internal)');
    doc
      .fontSize(9)
      .fillColor('#172B29')
      .text(`Review Date: ${titleDate}   |   Reviewed By: ${reviewedBy}`)
      .text(`Next Review Due: ${nextDueStr || 'N/A'}`);
    doc.moveDown(0.5);

    doc
      .fontSize(10)
      .fillColor('#103E34')
      .text(
        `Summary — Total: ${summary.totalMedicines}  |  In Stock: ${summary.inStockCount}  |  Low Stock: ${summary.lowStockCount}  |  Out of Stock: ${summary.outOfStockCount}  |  Expired Batches: ${summary.expiredBatchesCount}`
      );
    if (notes) {
      doc.moveDown(0.3).fontSize(9).fillColor('#536563').text(`Notes: ${notes}`);
    }
    doc.moveDown(0.6);

    doc.fontSize(9).fillColor('#172B29').text('Medicine Inventory Snapshot:', { underline: true });
    doc.moveDown(0.3);

    for (const item of items.slice(0, 250)) {
      doc
        .fontSize(8.5)
        .fillColor('#172B29')
        .text(
          `${item.medicineName} (${item.sku}) — ${item.packSize} | Qty: ${item.availableQuantity} ${item.unit} | Price: ${formatInrFromPaise(item.sellingPricePaise)} / MRP: ${formatInrFromPaise(item.mrpPaise)} | ${item.stockStatus.replace('_', ' ')}`
        );
    }

    doc.end();
  });
}

export async function generateWeeklyReviewExcelBuffer(reviewId?: string): Promise<Buffer> {
  const settings = await ensureStoreSettings();
  let titleDate = formatIstDateTime(new Date());
  let reviewedBy = settings.lastReviewedBy || 'Store Admin';
  let notes = '';
  let summary = {
    totalMedicines: 0,
    inStockCount: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    expiredBatchesCount: 0,
  };
  let items: IReviewSnapshotItem[] = [];

  if (reviewId && reviewId !== 'current' && mongoose.Types.ObjectId.isValid(reviewId)) {
    const doc = await InventoryReview.findById(reviewId).lean();
    if (doc) {
      titleDate = formatIstDateTime(doc.reviewedAt);
      reviewedBy = doc.reviewedBy;
      notes = doc.notes || '';
      summary = {
        totalMedicines: doc.totalProducts,
        inStockCount: doc.inStockCount,
        lowStockCount: doc.lowStockCount || 0,
        outOfStockCount: doc.zeroStockCount,
        expiredBatchesCount: doc.expiredBatchesCount,
      };
      items = doc.items || [];
    }
  }

  if (items.length === 0) {
    const live = await getLiveInventorySnapshot();
    summary = live.summary;
    items = live.items;
  }

  const wb = new ExcelJS.Workbook();
  const sumSheet = wb.addWorksheet('Review Summary');
  sumSheet.addRow(['Pharmacy Name', settings.storeName || 'Medical Store']);
  sumSheet.addRow(['Review Date (IST)', titleDate]);
  sumSheet.addRow(['Reviewed By', reviewedBy]);
  sumSheet.addRow(['Total Medicines', summary.totalMedicines]);
  sumSheet.addRow(['In Stock', summary.inStockCount]);
  sumSheet.addRow(['Low Stock', summary.lowStockCount]);
  sumSheet.addRow(['Out of Stock', summary.outOfStockCount]);
  sumSheet.addRow(['Expired Batches', summary.expiredBatchesCount]);
  sumSheet.addRow(['Notes', notes]);

  const invSheet = wb.addWorksheet('Medicine Snapshot');
  invSheet.addRow([
    'SKU',
    'Medicine Name',
    'Pack Size',
    'Unit',
    'Available Quantity',
    'Selling Price (INR)',
    'MRP (INR)',
    'Stock Status',
  ]);
  for (const item of items) {
    invSheet.addRow([
      item.sku,
      item.medicineName,
      item.packSize,
      item.unit,
      item.availableQuantity,
      (item.sellingPricePaise / 100).toFixed(2),
      (item.mrpPaise / 100).toFixed(2),
      item.stockStatus,
    ]);
  }

  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}
