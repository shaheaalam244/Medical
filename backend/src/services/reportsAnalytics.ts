import ExcelJS from 'exceljs';
import { Product } from '../models/Product.js';
import { Batch } from '../models/Batch.js';
import { StockMovement } from '../models/StockMovement.js';
import { PriceChange } from '../models/PriceChange.js';
import { InventoryReview } from '../models/InventoryReview.js';
import { Licence } from '../models/Licence.js';
import { Pharmacist } from '../models/Pharmacist.js';
import { ensureStoreSettings } from './store.js';
import { formatInrFromPaise } from '../utils/currency.js';
import { formatIstDateOnly, formatIstDateTime } from '../utils/date.js';
import { escapeCsvCell } from '../utils/security.js';
import { queryExpiryAlerts } from './expiryAlerts.js';

export async function getReportsAnalytics(opts: {
  from?: string;
  to?: string;
  granularity?: 'daily' | 'weekly' | 'monthly';
  canViewFinancials: boolean;
}) {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const now = new Date();
  const soon30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const fromDate = opts.from
    ? new Date(opts.from)
    : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const toDate = opts.to ? new Date(opts.to) : now;
  if (!Number.isNaN(toDate.getTime())) {
    toDate.setUTCHours(23, 59, 59, 999);
  }

  const [products, batches, movements, priceChangesCount, reviewsCount] = await Promise.all([
    Product.find({ inventoryVersion: ver, status: 'active' })
      .select('purchasePricePaise lowStockThreshold')
      .lean(),
    Batch.find({ inventoryVersion: ver, status: 'active' })
      .select('productId quantity expiryDate')
      .lean(),
    StockMovement.find({
      createdAt: { $gte: fromDate, $lte: toDate },
    })
      .select('delta referenceType createdAt')
      .sort({ createdAt: 1 })
      .lean(),
    PriceChange.countDocuments({ createdAt: { $gte: fromDate, $lte: toDate } }),
    InventoryReview.countDocuments({ status: { $ne: 'draft' } }),
  ]);

  const batchByProd = new Map<string, typeof batches>();
  let expiringSoonCount = 0;
  let expiredBatchesCount = 0;
  for (const b of batches) {
    const k = b.productId.toString();
    const arr = batchByProd.get(k) || [];
    arr.push(b);
    batchByProd.set(k, arr);

    if (b.quantity > 0) {
      if (b.expiryDate <= now) expiredBatchesCount++;
      else if (b.expiryDate <= soon30) expiringSoonCount++;
    }
  }

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let stockValuePaise = 0;

  for (const p of products) {
    const pBatches = batchByProd.get(p._id.toString()) || [];
    let qty = 0;
    for (const b of pBatches) {
      if (b.expiryDate > now) qty += b.quantity;
    }
    stockValuePaise += qty * (p.purchasePricePaise || 0);
    const thresh = typeof p.lowStockThreshold === 'number' ? p.lowStockThreshold : globalThreshold;
    if (qty <= 0) outOfStockCount++;
    else if (qty <= thresh) lowStockCount++;
    else inStockCount++;
  }

  // Group movements for BarChart (received, reduced, adjustments)
  const gran = opts.granularity || 'daily';
  const bucketMap = new Map<
    string,
    { label: string; received: number; reduced: number; adjustments: number }
  >();

  for (const m of movements) {
    const d = new Date(m.createdAt);
    let key = '';
    if (gran === 'monthly') {
      key = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        month: 'short',
        year: '2-digit',
      }).format(d);
    } else if (gran === 'weekly') {
      const wk = new Date(d);
      wk.setUTCDate(wk.getUTCDate() - wk.getUTCDay());
      key = formatIstDateOnly(wk);
    } else {
      key = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
      }).format(d);
    }

    const bucket = bucketMap.get(key) || { label: key, received: 0, reduced: 0, adjustments: 0 };
    if (m.referenceType === 'batch_create' || m.referenceType === 'import') {
      bucket.received += 1;
    } else if (m.delta < 0) {
      bucket.reduced += 1;
    } else {
      bucket.adjustments += 1;
    }
    bucketMap.set(key, bucket);
  }

  return {
    summary: {
      totalMedicines: products.length,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      expiringSoonCount,
      expiredBatchesCount,
      canViewFinancials: opts.canViewFinancials,
      ...(opts.canViewFinancials ? { stockValuePaise } : {}),
    },
    movementsChart: Array.from(bucketMap.values()),
    reportCounts: {
      inventory: products.length,
      price_list: products.length,
      low_stock: lowStockCount,
      expiry: expiringSoonCount + expiredBatchesCount,
      stock_movement: movements.length,
      price_history: priceChangesCount,
      weekly_review: reviewsCount,
    },
  };
}

export async function buildStructuredReport(opts: {
  type: string;
  from?: string;
  to?: string;
  expiryPeriod?: string;
  q?: string;
  canViewFinancials: boolean;
}): Promise<{
  title: string;
  dateRangeLabel: string;
  columns: string[];
  rows: (string | number)[][];
}> {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const now = new Date();
  const fromDate = opts.from ? new Date(opts.from) : null;
  const toDate = opts.to ? new Date(opts.to) : null;
  if (toDate && !Number.isNaN(toDate.getTime())) toDate.setUTCHours(23, 59, 59, 999);

  const dateRangeLabel =
    opts.from && opts.to
      ? `${opts.from} to ${opts.to}`
      : opts.from
        ? `From ${opts.from}`
        : 'Current / All';
  const qLower = (opts.q || '').trim().toLowerCase();

  if (opts.type === 'expiry') {
    const exp = await queryExpiryAlerts({
      period: opts.expiryPeriod || '30',
      q: opts.q,
      page: 1,
      limit: 100,
      canViewFinancials: opts.canViewFinancials,
    });
    const columns = ['Medicine', 'Batch No', 'Qty', 'Expiry Date', 'Days Remaining', 'Status'];
    if (opts.canViewFinancials) columns.push('Stock Value');
    const rows = exp.items.map((i) => {
      const r: (string | number)[] = [
        `${i.medicineName} ${i.strength}`.trim(),
        i.batchNo,
        `${i.quantity} ${i.unit}`,
        formatIstDateOnly(i.expiryDate),
        i.daysRemaining <= 0 ? `Expired (${Math.abs(i.daysRemaining)}d)` : `${i.daysRemaining}d left`,
        i.status,
      ];
      if (opts.canViewFinancials) r.push(formatInrFromPaise(i.stockValuePaise || 0));
      return r;
    });
    return { title: 'Expiry Report', dateRangeLabel: `Window: ${opts.expiryPeriod || '30'} days`, columns, rows };
  }

  if (opts.type === 'stock_movement') {
    const match: Record<string, unknown> = {};
    if (fromDate || toDate) {
      const range: Record<string, Date> = {};
      if (fromDate) range.$gte = fromDate;
      if (toDate) range.$lte = toDate;
      match.createdAt = range;
    }
    const moves = await StockMovement.find(match).sort({ createdAt: -1 }).limit(300).lean();
    const filtered = qLower
      ? moves.filter(
          (m) =>
            m.sku.toLowerCase().includes(qLower) ||
            m.batchNo.toLowerCase().includes(qLower) ||
            m.reason.toLowerCase().includes(qLower)
        )
      : moves;
    return {
      title: 'Stock Movement Report',
      dateRangeLabel,
      columns: ['Date', 'SKU', 'Batch', 'Prev Qty', 'Change', 'New Qty', 'Reason', 'Staff'],
      rows: filtered.map((m) => [
        formatIstDateTime(m.createdAt),
        m.sku,
        m.batchNo,
        m.previousQuantity,
        m.delta >= 0 ? `+${m.delta}` : m.delta,
        m.newQuantity,
        m.reason,
        m.performedBy,
      ]),
    };
  }

  if (opts.type === 'price_history') {
    const match: Record<string, unknown> = {};
    if (fromDate || toDate) {
      const range: Record<string, Date> = {};
      if (fromDate) range.$gte = fromDate;
      if (toDate) range.$lte = toDate;
      match.createdAt = range;
    }
    const pcs = await PriceChange.find(match).sort({ createdAt: -1 }).limit(300).lean();
    const filtered = qLower
      ? pcs.filter(
          (p) =>
            p.medicineName.toLowerCase().includes(qLower) || p.sku.toLowerCase().includes(qLower)
        )
      : pcs;
    return {
      title: 'Price History Report',
      dateRangeLabel,
      columns: ['Date', 'Medicine', 'Prev MRP', 'New MRP', 'Prev Selling', 'New Selling', 'Updated By'],
      rows: filtered.map((p) => [
        formatIstDateTime(p.createdAt),
        p.medicineName,
        formatInrFromPaise(p.oldMrpPaise),
        formatInrFromPaise(p.newMrpPaise),
        formatInrFromPaise(p.oldSellingPricePaise),
        formatInrFromPaise(p.newSellingPricePaise),
        p.changedBy,
      ]),
    };
  }

  if (opts.type === 'weekly_review') {
    const reviews = await InventoryReview.find({ status: { $ne: 'draft' } })
      .sort({ reviewedAt: -1 })
      .limit(100)
      .lean();
    return {
      title: 'Weekly Review History',
      dateRangeLabel,
      columns: ['Review Date', 'Reviewed By', 'Total', 'In Stock', 'Low Stock', 'Out of Stock', 'Notes'],
      rows: reviews.map((r) => [
        formatIstDateTime(r.reviewedAt),
        r.reviewedBy,
        r.totalProducts,
        r.inStockCount,
        r.lowStockCount || 0,
        r.zeroStockCount,
        r.notes || '—',
      ]),
    };
  }

  if (opts.type === 'store_summary') {
    const [licences, pharmacists] = await Promise.all([
      Licence.find({ status: 'active' }).lean(),
      Pharmacist.find({ appointmentStatus: 'active' }).lean(),
    ]);
    const rows: (string | number)[][] = [
      ['Pharmacy Name', settings.storeName || '—', settings.phone || '—'],
      ['Licence Holder', settings.licenceHolderName || '—', settings.licensedAddress || '—'],
      ...licences.map((l) => ['Drug Licence', `${l.licenceType} (${l.licenceNumber})`, l.issuedTo]),
      ...pharmacists.map((p) => ['Pharmacist', p.name, `${p.qualification} · ${p.registrationNumber}`]),
    ];
    return {
      title: 'Store & Licence Summary',
      dateRangeLabel: 'Current Active Records',
      columns: ['Item', 'Details', 'Reference'],
      rows,
    };
  }

  // Inventory / Price List / Low Stock
  const products = await Product.find({ inventoryVersion: ver, status: 'active' })
    .sort({ medicineName: 1 })
    .lean();
  const batches = await Batch.find({
    inventoryVersion: ver,
    status: 'active',
    expiryDate: { $gt: now },
  }).lean();
  const qtyMap = new Map<string, number>();
  for (const b of batches) {
    const k = b.productId.toString();
    qtyMap.set(k, (qtyMap.get(k) || 0) + b.quantity);
  }

  let list = products.map((p) => {
    const qty = qtyMap.get(p._id.toString()) || 0;
    const thresh = typeof p.lowStockThreshold === 'number' ? p.lowStockThreshold : globalThreshold;
    const status = qty <= 0 ? 'Out of stock' : qty <= thresh ? 'Low stock' : 'In stock';
    return { p, qty, thresh, status };
  });

  if (opts.type === 'low_stock') {
    list = list.filter((x) => x.status === 'Low stock');
  }
  if (qLower) {
    list = list.filter(
      (x) =>
        x.p.medicineName.toLowerCase().includes(qLower) ||
        x.p.sku.toLowerCase().includes(qLower) ||
        x.p.salt.toLowerCase().includes(qLower)
    );
  }

  if (opts.type === 'price_list') {
    return {
      title: 'Medicine Price List',
      dateRangeLabel: 'Current Stock & Prices',
      columns: ['Medicine', 'Pack Size', 'MRP', 'Selling Price', 'Savings', 'Availability'],
      rows: list.map((x) => [
        x.p.medicineName,
        x.p.packSize,
        formatInrFromPaise(x.p.mrpPaise),
        formatInrFromPaise(x.p.sellingPricePaise),
        formatInrFromPaise(Math.max(0, x.p.mrpPaise - x.p.sellingPricePaise)),
        x.status,
      ]),
    };
  }

  if (opts.type === 'low_stock') {
    return {
      title: 'Low Stock Report',
      dateRangeLabel: 'Current Stock',
      columns: ['Medicine', 'SKU', 'Current Qty', 'Min Stock', 'Shortage', 'Last Updated'],
      rows: list.map((x) => [
        x.p.medicineName,
        x.p.sku,
        `${x.qty} ${x.p.unit}`,
        x.thresh,
        Math.max(1, x.thresh - x.qty + 1),
        formatIstDateOnly(x.p.updatedAt),
      ]),
    };
  }

  return {
    title: 'Inventory Report',
    dateRangeLabel: 'Current Stock',
    columns: ['Medicine', 'SKU', 'Category', 'Manufacturer', 'Pack Size', 'Qty', 'MRP', 'Selling', 'Status'],
    rows: list.map((x) => [
      x.p.medicineName,
      x.p.sku,
      x.p.categorySlug || '—',
      x.p.manufacturer,
      x.p.packSize,
      `${x.qty} ${x.p.unit}`,
      formatInrFromPaise(x.p.mrpPaise),
      formatInrFromPaise(x.p.sellingPricePaise),
      x.status,
    ]),
  };
}

export async function generateStructuredExcelBuffer(
  storeName: string,
  title: string,
  dateRangeLabel: string,
  columns: string[],
  rows: (string | number)[][]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 30) || 'Report', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  ws.addRow([`${storeName} — ${title}`]);
  ws.addRow([`Generated: ${formatIstDateTime(new Date())} | Range: ${dateRangeLabel}`]);
  const hRow = ws.addRow(columns);
  hRow.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF007D69' } };
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  });
  for (const r of rows) {
    ws.addRow(
      r.map((cell) => {
        if (typeof cell === 'string' && /^[=+\-@]/.test(cell)) return `'${cell}`;
        return cell;
      })
    );
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export function generateStructuredCsvBuffer(
  columns: string[],
  rows: (string | number)[][]
): Buffer {
  const lines = [columns.join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  return Buffer.from(lines.join('\n'), 'utf8');
}
