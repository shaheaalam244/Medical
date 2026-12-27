import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { AuthenticatedRequest, requireAdminAuth } from '../../middleware/auth.js';
import { Product } from '../../models/Product.js';
import { Batch } from '../../models/Batch.js';
import { StockMovement } from '../../models/StockMovement.js';
import { PriceChange } from '../../models/PriceChange.js';
import { InventoryReview } from '../../models/InventoryReview.js';
import { SupplierReturn } from '../../models/SupplierReturn.js';
import { ensureStoreSettings, touchInventoryTimestamp } from '../../services/store.js';
import { generateExpiryReport, queryExpiryAlerts } from '../../services/expiryAlerts.js';
import {
  computeChangesSinceLastReview,
  generateWeeklyReviewExcelBuffer,
  generateWeeklyReviewPdfBuffer,
  getLiveInventorySnapshot,
} from '../../services/weeklyReview.js';
import { recordAuditEvent } from '../../services/audit.js';
import { resolvePublicImageUrl, savePublicImage } from '../../services/uploads.js';
import { computeReviewStatus } from '../../utils/date.js';
import { escapeRegex } from '../../utils/security.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';
import { zCleanString } from '../../utils/normalize.js';
import { formatPriceIssuesSummary, validateMedicinePricing } from '../../utils/pricingValidation.js';

export const adminInventoryRouter = Router();
adminInventoryRouter.use(requireAdminAuth);

const uploadProductImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const ProductSchema = z.object({
  sku: zCleanString({ min: 1, max: 64, message: 'SKU is required' }),
  medicineName: zCleanString({ min: 1, max: 160, message: 'Medicine name is required' }),
  genericName: zCleanString({ max: 160 }).default(''),
  salt: zCleanString({ min: 1, max: 240, message: 'Salt/composition is required' }),
  strength: zCleanString({ max: 80 }).default(''),
  form: zCleanString({ max: 60 }).default('Tablet'),
  manufacturer: zCleanString({ min: 1, max: 160, message: 'Manufacturer is required' }),
  packSize: zCleanString({ min: 1, max: 60, message: 'Pack size is required' }),
  unit: zCleanString({ min: 1, max: 40, message: 'Unit is required' }),
  categorySlug: zCleanString({ max: 80 }).default(''),
  imageUrl: z.string().trim().max(500).default(''),
  isFeatured: z.boolean().default(false),
  homepageOrder: z.coerce.number().int().min(0).max(9999).default(999),
  prescriptionRequired: z.boolean().default(false),
  mrpPaise: z.coerce.number().int().min(0),
  sellingPricePaise: z.coerce.number().int().min(0),
  purchasePricePaise: z.coerce.number().int().min(0).default(0),
  status: z.enum(['active', 'archived']).optional(),
  isPublished: z.boolean().optional(),
  version: z.coerce.number().int().optional(),
  priceChangeReason: z.string().trim().max(160).optional(),
});

const BatchSchema = z.object({
  batchNo: zCleanString({ min: 1, max: 64, message: 'Batch number is required' }),
  mfgDate: z.string().optional().nullable(),
  expiryDate: z.string().min(1, 'Expiry date is required'),
  quantity: z.coerce.number().int().min(0),
  mrpPaise: z.coerce.number().int().min(0).optional(),
  sellingPricePaise: z.coerce.number().int().min(0).optional(),
  purchasePricePaise: z.coerce.number().int().min(0).optional(),
  status: z.enum(['active', 'recalled', 'quarantined', 'archived']).default('active'),
});

const AdjustStockSchema = z.object({
  delta: z.coerce.number().int(),
  reason: zCleanString({ min: 2, max: 200, message: 'Adjustment reason is required' }),
  version: z.coerce.number().int().optional(),
});

async function migrateArchivedProductsToRecycleBin(inventoryVersion: number) {
  const legacyArchived = await Product.find({
    inventoryVersion,
    status: 'archived',
    isDeleted: { $ne: true },
  })
    .select('_id updatedAt createdAt updatedBy createdBy')
    .lean();

  if (legacyArchived.length === 0) return;

  await Product.bulkWrite(
    legacyArchived.map((p) => ({
      updateOne: {
        filter: { _id: p._id, isDeleted: { $ne: true } },
        update: {
          $set: {
            isDeleted: true,
            deletedAt: p.updatedAt || p.createdAt || new Date(),
            deletedBy: p.updatedBy || p.createdBy || 'system',
          },
        },
      },
    }))
  );
}

adminInventoryRouter.get('/medicines', async (req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  await migrateArchivedProductsToRecycleBin(ver);

  const globalThreshold = settings.lowStockThreshold ?? 5;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));

  const match: Record<string, unknown> =
    filter === 'archived'
      ? { inventoryVersion: ver, isDeleted: true }
      : { inventoryVersion: ver, status: 'active', isDeleted: { $ne: true } };
  if (category) {
    match.categorySlug = category;
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    match.$or = [
      { medicineName: regex },
      { genericName: regex },
      { salt: regex },
      { manufacturer: regex },
      { sku: regex },
      { strength: regex },
    ];
  }

  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const pipeline: mongoose.PipelineStage[] = [
    { $match: match },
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
          {
            $project: {
              _id: 1,
              batchNo: 1,
              mfgDate: 1,
              expiryDate: 1,
              quantity: 1,
              status: 1,
              version: 1,
              updatedBy: 1,
              updatedAt: 1,
            },
          },
        ],
        as: 'rawBatches',
      },
    },
    {
      $addFields: {
        availableQuantity: {
          $sum: {
            $map: {
              input: {
                $filter: {
                  input: '$rawBatches',
                  as: 'b',
                  cond: {
                    $and: [
                      { $eq: ['$$b.status', 'active'] },
                      { $gt: ['$$b.expiryDate', now] },
                    ],
                  },
                },
              },
              as: 'sb',
              in: '$$sb.quantity',
            },
          },
        },
        hasExpiring: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: '$rawBatches',
                  as: 'b',
                  cond: {
                    $and: [
                      { $eq: ['$$b.status', 'active'] },
                      { $gt: ['$$b.quantity', 0] },
                      { $gt: ['$$b.expiryDate', now] },
                      { $lte: ['$$b.expiryDate', soon] },
                    ],
                  },
                },
              },
            },
            0,
          ],
        },
        hasExpired: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: '$rawBatches',
                  as: 'b',
                  cond: {
                    $and: [
                      { $eq: ['$$b.status', 'active'] },
                      { $gt: ['$$b.quantity', 0] },
                      { $lte: ['$$b.expiryDate', now] },
                    ],
                  },
                },
              },
            },
            0,
          ],
        },
        effectiveThreshold: { $ifNull: ['$lowStockThreshold', globalThreshold] },
      },
    },
  ];

  if (filter === 'in_stock') {
    pipeline.push({ $match: { availableQuantity: { $gt: 0 } } });
  } else if (filter === 'zero_stock' || filter === 'out_of_stock') {
    pipeline.push({ $match: { availableQuantity: { $lte: 0 } } });
  } else if (filter === 'low_stock') {
    pipeline.push({
      $match: {
        $expr: {
          $and: [
            { $gt: ['$availableQuantity', 0] },
            { $lte: ['$availableQuantity', '$effectiveThreshold'] },
          ],
        },
      },
    });
  } else if (filter === 'expiring') {
    pipeline.push({ $match: { hasExpiring: true } });
  } else if (filter === 'expired') {
    pipeline.push({ $match: { hasExpired: true } });
  }

  pipeline.push(
    { $sort: { medicineName: 1, _id: 1 } },
    {
      $facet: {
        metadata: [{ $count: 'total' }],
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      },
    }
  );

  const [agg] = await Product.aggregate(pipeline);
  const total = agg?.metadata?.[0]?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rawItems = agg?.items || [];

  const paged = rawItems.map((p: Record<string, unknown>) => {
    const rawBatches = (p.rawBatches as Array<Record<string, unknown>>) || [];
    return {
      id: String(p._id),
      sku: p.sku,
      medicineName: p.medicineName,
      genericName: (p.genericName as string) || '',
      salt: p.salt,
      strength: p.strength,
      form: p.form,
      manufacturer: p.manufacturer,
      packSize: p.packSize,
      unit: p.unit,
      categorySlug: (p.categorySlug as string) || '',
      imageUrl: (p.imageUrl as string) || '',
      isFeatured: Boolean(p.isFeatured),
      homepageOrder: (p.homepageOrder as number) ?? 999,
      prescriptionRequired: Boolean(p.prescriptionRequired),
      lowStockThreshold: (p.effectiveThreshold as number) ?? globalThreshold,
      mrpPaise: p.mrpPaise,
      sellingPricePaise: p.sellingPricePaise,
      purchasePricePaise: p.purchasePricePaise,
      status: p.status,
      version: p.version,
      availableQuantity: p.availableQuantity,
      hasExpiring: p.hasExpiring,
      hasExpired: p.hasExpired,
      updatedBy: p.updatedBy,
      updatedAt: p.updatedAt,
      batches: rawBatches.map((b) => ({
        id: String(b._id),
        batchNo: b.batchNo,
        mfgDate: b.mfgDate,
        expiryDate: b.expiryDate,
        quantity: b.quantity,
        status: b.status,
        version: b.version,
        isExpired: new Date(b.expiryDate as Date) <= now,
        updatedBy: b.updatedBy,
        updatedAt: b.updatedAt,
      })),
    };
  });

  const recycleBinCount = await Product.countDocuments({
    inventoryVersion: ver,
    isDeleted: true,
  });

  return sendSuccess(res, { items: paged, recycleBinCount }, 200, { page, limit, total, totalPages });
});

adminInventoryRouter.get('/stock', async (req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));
  const now = new Date();

  const productMatch: Record<string, unknown> = {
    inventoryVersion: ver,
    status: 'active',
    isDeleted: { $ne: true },
  };
  const pipeline: mongoose.PipelineStage[] = [
    { $match: productMatch },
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
        as: 'batches',
      },
    },
  ];

  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    pipeline.push({
      $match: {
        $or: [
          { medicineName: regex },
          { sku: regex },
          { salt: regex },
          { 'batches.batchNo': regex },
        ],
      },
    });
  }

  pipeline.push(
    {
      $addFields: {
        availableQuantity: {
          $sum: {
            $map: {
              input: {
                $filter: {
                  input: '$batches',
                  as: 'b',
                  cond: {
                    $and: [
                      { $eq: ['$$b.status', 'active'] },
                      { $gt: ['$$b.expiryDate', now] },
                    ],
                  },
                },
              },
              as: 'sb',
              in: '$$sb.quantity',
            },
          },
        },
        effectiveThreshold: { $ifNull: ['$lowStockThreshold', globalThreshold] },
      },
    },
    {
      $addFields: {
        stockStatus: {
          $cond: [
            { $lte: ['$availableQuantity', 0] },
            'out_of_stock',
            {
              $cond: [
                { $lte: ['$availableQuantity', '$effectiveThreshold'] },
                'low_stock',
                'in_stock',
              ],
            },
          ],
        },
      },
    }
  );

  if (filter === 'in_stock' || filter === 'low_stock' || filter === 'out_of_stock') {
    pipeline.push({ $match: { stockStatus: filter } });
  }

  pipeline.push(
    { $sort: { availableQuantity: 1, medicineName: 1 } },
    {
      $facet: {
        metadata: [{ $count: 'total' }],
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      },
    }
  );

  const [agg] = await Product.aggregate(pipeline);
  const total = agg?.metadata?.[0]?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rawItems = agg?.items || [];

  const items = rawItems.map((p: Record<string, unknown>) => {
    const batches = (p.batches as Array<Record<string, unknown>>) || [];
    const activeNonExpired = batches.filter(
      (b) => b.status === 'active' && new Date(b.expiryDate as Date) > now
    );
    const primaryBatch = activeNonExpired[0] || null;
    return {
      id: String(p._id),
      sku: p.sku,
      medicineName: p.medicineName,
      strength: (p.strength as string) || '',
      packSize: p.packSize,
      unit: p.unit,
      mrpPaise: Number(p.mrpPaise || 0),
      sellingPricePaise: Number(p.sellingPricePaise || 0),
      availableQuantity: p.availableQuantity,
      lowStockThreshold: p.effectiveThreshold,
      stockStatus: p.stockStatus,
      nearestExpiry: primaryBatch ? primaryBatch.expiryDate : null,
      primaryBatchNo: primaryBatch ? primaryBatch.batchNo : null,
      primaryBatchId: primaryBatch ? String(primaryBatch._id) : null,
      batches: batches.map((b) => ({
        id: String(b._id),
        batchNo: b.batchNo,
        mfgDate: b.mfgDate,
        expiryDate: b.expiryDate,
        quantity: b.quantity,
        mrpPaise: typeof b.mrpPaise === 'number' ? b.mrpPaise : Number(p.mrpPaise || 0),
        sellingPricePaise:
          typeof b.sellingPricePaise === 'number'
            ? b.sellingPricePaise
            : Number(p.sellingPricePaise || 0),
        status: b.status,
        version: b.version,
        isExpired: new Date(b.expiryDate as Date) <= now,
      })),
    };
  });

  return sendSuccess(res, { items }, 200, { page, limit, total, totalPages });
});

adminInventoryRouter.get('/expiry-alerts', async (req: AuthenticatedRequest, res) => {
  const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';
  const result = await queryExpiryAlerts({
    period: typeof req.query.period === 'string' ? req.query.period : '30',
    startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
    endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    supplier: typeof req.query.supplier === 'string' ? req.query.supplier : undefined,
    batchStatus: typeof req.query.batchStatus === 'string' ? req.query.batchStatus : 'active',
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    page: Number.parseInt(String(req.query.page || '1'), 10) || 1,
    limit: Number.parseInt(String(req.query.limit || '20'), 10) || 20,
    canViewFinancials,
  });

  return sendSuccess(
    res,
    {
      items: result.items,
      nearestUpcoming: result.nearestUpcoming,
      suppliers: result.suppliers,
      lastCheckedAt: result.lastCheckedAt,
      summary: result.summary,
    },
    200,
    result.meta
  );
});

adminInventoryRouter.get('/expiry-alerts/report', async (req: AuthenticatedRequest, res) => {
  const formatRaw = typeof req.query.format === 'string' ? req.query.format : 'pdf';
  const format: 'pdf' | 'excel' | 'csv' =
    formatRaw === 'excel' || formatRaw === 'csv' ? formatRaw : 'pdf';
  const reportType = typeof req.query.reportType === 'string' ? req.query.reportType : 'upcoming';
  const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';

  const { buffer, contentType, filename } = await generateExpiryReport({
    format,
    reportType,
    startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
    endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
    canViewFinancials,
  });

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
});

adminInventoryRouter.get('/expiry-alerts/settings', async (_req, res) => {
  const settings = await ensureStoreSettings();
  return sendSuccess(res, {
    settings: settings.expiryAlertSettings || {
      enabled: true,
      intervals: [90, 60, 30, 15, 7, 1, 0],
      dashboardAlerts: true,
      emailAlerts: false,
      recipients: '',
      defaultFilter: '30',
      dailySummary: true,
    },
  });
});

adminInventoryRouter.put('/expiry-alerts/settings', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    enabled: z.boolean().default(true),
    intervals: z.array(z.coerce.number().int().min(0).max(365)).default([90, 60, 30, 15, 7, 1, 0]),
    dashboardAlerts: z.boolean().default(true),
    emailAlerts: z.boolean().default(false),
    recipients: z.string().trim().max(500).default(''),
    defaultFilter: z.string().trim().max(30).default('30'),
    dailySummary: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid expiry alert settings');
  }
  const settings = await ensureStoreSettings();
  settings.expiryAlertSettings = parsed.data;
  settings.updatedBy = req.auth!.username;
  await settings.save();

  await recordAuditEvent({
    action: 'expiry_alerts.settings_updated',
    entityType: 'StoreSettings',
    entityId: settings._id.toString(),
    summary: 'Updated expiry alert preferences',
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { settings: settings.expiryAlertSettings });
});

adminInventoryRouter.get('/expiry-alerts/supplier-returns', async (req, res) => {
  const settings = await ensureStoreSettings();
  const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : '';
  const match: Record<string, unknown> = { inventoryVersion: settings.activeInventoryVersion };
  if (batchId && mongoose.Types.ObjectId.isValid(batchId)) {
    match.batchId = new mongoose.Types.ObjectId(batchId);
  }
  const items = await SupplierReturn.find(match).sort({ createdAt: -1 }).limit(100).lean();
  return sendSuccess(res, {
    items: items.map((r) => ({
      id: r._id.toString(),
      productId: r.productId.toString(),
      batchId: r.batchId.toString(),
      sku: r.sku,
      medicineName: r.medicineName,
      batchNo: r.batchNo,
      supplierName: r.supplierName,
      returnQuantity: r.returnQuantity,
      returnDate: r.returnDate,
      returnReason: r.returnReason,
      expectedCreditPaise: r.expectedCreditPaise,
      actualCreditPaise: r.actualCreditPaise,
      referenceNumber: r.referenceNumber,
      notes: r.notes,
      status: r.status,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
    })),
  });
});

adminInventoryRouter.post('/expiry-alerts/supplier-returns', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    batchId: z.string().min(1),
    supplierName: z.string().trim().min(1, 'Supplier name is required').max(120),
    returnQuantity: z.coerce.number().int().min(1),
    returnDate: z.string().optional(),
    returnReason: z.string().trim().min(2, 'Return reason is required').max(200),
    expectedCreditPaise: z.coerce.number().int().min(0).default(0),
    actualCreditPaise: z.coerce.number().int().min(0).default(0),
    referenceNumber: z.string().trim().max(80).default(''),
    notes: z.string().trim().max(300).default(''),
    status: z
      .enum(['return_pending', 'returned', 'credit_pending', 'credit_received', 'return_rejected'])
      .default('return_pending'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid supplier return details');
  }
  const d = parsed.data;
  const batch = await Batch.findById(d.batchId);
  if (!batch) return sendError(res, 404, 'NOT_FOUND', 'Batch not found');
  if (d.returnQuantity > batch.quantity) {
    return sendError(
      res,
      400,
      'EXCEEDS_AVAILABLE',
      `Cannot return more than available quantity (${batch.quantity})`
    );
  }

  const product = await Product.findById(batch.productId).lean();
  if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');

  const prevQty = batch.quantity;
  const newQty = prevQty - d.returnQuantity;
  batch.quantity = newQty;
  batch.supplierName = batch.supplierName || d.supplierName;
  batch.version += 1;
  batch.updatedBy = req.auth!.username;
  await batch.save();

  await StockMovement.create({
    productId: batch.productId,
    batchId: batch._id,
    sku: batch.sku,
    batchNo: batch.batchNo,
    delta: -d.returnQuantity,
    previousQuantity: prevQty,
    newQuantity: newQty,
    reason: `Supplier return (${d.supplierName}): ${d.returnReason}`,
    referenceType: 'supplier_return',
    performedBy: req.auth!.username,
  });

  const ret = await SupplierReturn.create({
    productId: batch.productId,
    batchId: batch._id,
    sku: batch.sku,
    medicineName: product.medicineName,
    batchNo: batch.batchNo,
    supplierName: d.supplierName,
    returnQuantity: d.returnQuantity,
    returnDate: d.returnDate ? new Date(d.returnDate) : new Date(),
    returnReason: d.returnReason,
    expectedCreditPaise: d.expectedCreditPaise,
    actualCreditPaise: d.actualCreditPaise,
    referenceNumber: d.referenceNumber,
    notes: d.notes,
    status: d.status,
    inventoryVersion: batch.inventoryVersion,
    createdBy: req.auth!.username,
    updatedBy: req.auth!.username,
  });

  await touchInventoryTimestamp(req.auth!.username);
  await recordAuditEvent({
    action: 'expiry_alerts.supplier_return_created',
    entityType: 'SupplierReturn',
    entityId: ret._id.toString(),
    summary: `Recorded supplier return of ${d.returnQuantity} from ${product.medicineName} (${batch.batchNo})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: ret._id.toString(), newBatchQuantity: newQty }, 201);
});

adminInventoryRouter.patch('/expiry-alerts/supplier-returns/:id', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['return_pending', 'returned', 'credit_pending', 'credit_received', 'return_rejected']),
    actualCreditPaise: z.coerce.number().int().min(0).optional(),
    notes: z.string().trim().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid return update');

  const ret = await SupplierReturn.findById(req.params.id);
  if (!ret) return sendError(res, 404, 'NOT_FOUND', 'Supplier return not found');

  ret.status = parsed.data.status;
  if (typeof parsed.data.actualCreditPaise === 'number') {
    ret.actualCreditPaise = parsed.data.actualCreditPaise;
  }
  if (typeof parsed.data.notes === 'string') {
    ret.notes = parsed.data.notes;
  }
  ret.updatedBy = req.auth!.username;
  await ret.save();

  return sendSuccess(res, { id: ret._id.toString(), status: ret.status });
});

adminInventoryRouter.get('/expiry-alerts/batch/:batchId', async (req: AuthenticatedRequest, res) => {
  const batchId = String(req.params.batchId);
  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    return sendError(res, 400, 'INVALID_ID', 'Invalid batch ID');
  }
  const batch = await Batch.findById(batchId).lean();
  if (!batch) return sendError(res, 404, 'NOT_FOUND', 'Batch not found');

  const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';
  const [product, movements, returns] = await Promise.all([
    Product.findById(batch.productId).lean(),
    StockMovement.find({ batchId: batch._id }).sort({ createdAt: -1 }).limit(30).lean(),
    SupplierReturn.find({ batchId: batch._id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');

  return sendSuccess(res, {
    batch: {
      id: batch._id.toString(),
      productId: product._id.toString(),
      medicineName: product.medicineName,
      salt: product.salt,
      strength: product.strength,
      manufacturer: product.manufacturer,
      imageUrl: product.imageUrl || '',
      packSize: product.packSize,
      unit: product.unit,
      sku: batch.sku,
      batchNo: batch.batchNo,
      supplierName: batch.supplierName || '',
      mfgDate: batch.mfgDate,
      expiryDate: batch.expiryDate,
      quantity: batch.quantity,
      status: batch.status,
      version: batch.version,
      sellingPricePaise: product.sellingPricePaise,
      mrpPaise: product.mrpPaise,
      ...(canViewFinancials
        ? {
            purchasePricePaise: product.purchasePricePaise,
            stockValuePaise: batch.quantity * (product.purchasePricePaise || 0),
          }
        : {}),
    },
    movements: movements.map((m) => ({
      id: m._id.toString(),
      delta: m.delta,
      previousQuantity: m.previousQuantity,
      newQuantity: m.newQuantity,
      reason: m.reason,
      referenceType: m.referenceType,
      performedBy: m.performedBy,
      createdAt: m.createdAt,
    })),
    returns: returns.map((r) => ({
      id: r._id.toString(),
      supplierName: r.supplierName,
      returnQuantity: r.returnQuantity,
      returnDate: r.returnDate,
      returnReason: r.returnReason,
      expectedCreditPaise: r.expectedCreditPaise,
      actualCreditPaise: r.actualCreditPaise,
      status: r.status,
    })),
  });
});

adminInventoryRouter.patch('/expiry-alerts/batch/:batchId', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    batchNo: z.string().trim().min(1).max(64).optional(),
    supplierName: z.string().trim().max(120).optional(),
    expiryDate: z.string().optional(),
    mfgDate: z.string().nullable().optional(),
    quantity: z.coerce.number().int().min(0).optional(),
    status: z.enum(['active', 'recalled', 'quarantined', 'disposed', 'archived']).optional(),
    reason: z.string().trim().max(200).optional(),
    version: z.coerce.number().int().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid batch update');

  const batch = await Batch.findById(req.params.batchId);
  if (!batch) return sendError(res, 404, 'NOT_FOUND', 'Batch not found');
  if (typeof parsed.data.version === 'number' && parsed.data.version !== batch.version) {
    return sendError(res, 409, 'CONFLICT', 'Batch was modified concurrently. Refresh and retry.');
  }

  const prevQty = batch.quantity;
  if (parsed.data.batchNo) batch.batchNo = parsed.data.batchNo.toUpperCase();
  if (typeof parsed.data.supplierName === 'string') batch.supplierName = parsed.data.supplierName;
  if (parsed.data.expiryDate) batch.expiryDate = new Date(parsed.data.expiryDate);
  if (parsed.data.mfgDate !== undefined) {
    batch.mfgDate = parsed.data.mfgDate ? new Date(parsed.data.mfgDate) : null;
  }
  if (parsed.data.status) batch.status = parsed.data.status;
  if (typeof parsed.data.quantity === 'number' && parsed.data.quantity !== prevQty) {
    batch.quantity = parsed.data.quantity;
    await StockMovement.create({
      productId: batch.productId,
      batchId: batch._id,
      sku: batch.sku,
      batchNo: batch.batchNo,
      delta: parsed.data.quantity - prevQty,
      previousQuantity: prevQty,
      newQuantity: parsed.data.quantity,
      reason: parsed.data.reason || 'Batch details correction',
      referenceType: 'manual_adjustment',
      performedBy: req.auth!.username,
    });
  }
  batch.version += 1;
  batch.updatedBy = req.auth!.username;
  await batch.save();
  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [batch.productId],
    inventoryVersion: batch.inventoryVersion,
  });

  return sendSuccess(res, { id: batch._id.toString(), version: batch.version, status: batch.status });
});

adminInventoryRouter.post('/expiry-alerts/batch/:batchId/dispose', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    reason: z.string().trim().min(2, 'Disposal reason is required').max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Disposal reason is required');

  const batch = await Batch.findById(req.params.batchId);
  if (!batch) return sendError(res, 404, 'NOT_FOUND', 'Batch not found');

  const prevQty = batch.quantity;
  batch.status = 'disposed';
  batch.quantity = 0;
  batch.version += 1;
  batch.updatedBy = req.auth!.username;
  await batch.save();

  await StockMovement.create({
    productId: batch.productId,
    batchId: batch._id,
    sku: batch.sku,
    batchNo: batch.batchNo,
    delta: -prevQty,
    previousQuantity: prevQty,
    newQuantity: 0,
    reason: `Disposed: ${parsed.data.reason}`,
    referenceType: 'disposal',
    performedBy: req.auth!.username,
  });

  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [batch.productId],
    inventoryVersion: batch.inventoryVersion,
  });
  await recordAuditEvent({
    action: 'expiry_alerts.batch_disposed',
    entityType: 'Batch',
    entityId: batch._id.toString(),
    summary: `Disposed batch ${batch.batchNo} (${prevQty} units): ${parsed.data.reason}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: batch._id.toString(), status: 'disposed' });
});

adminInventoryRouter.get('/medicines/suggestions', async (req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  if (!q || q.length < 2) {
    return sendSuccess(res, { items: [] });
  }
  const regex = new RegExp(escapeRegex(q), 'i');
  const matches = await Product.find({
    inventoryVersion: ver,
    isDeleted: { $ne: true },
    $or: [{ medicineName: regex }, { sku: regex }, { barcode: regex }, { salt: regex }],
  })
    .select('medicineName genericName salt strength form categorySlug manufacturer packSize unit sku barcode mrpPaise sellingPricePaise')
    .limit(8)
    .lean();

  return sendSuccess(res, {
    items: matches.map((m) => ({
      id: m._id.toString(),
      medicineName: m.medicineName,
      genericName: m.genericName || '',
      salt: m.salt,
      strength: m.strength || '',
      form: m.form,
      categorySlug: m.categorySlug || '',
      manufacturer: m.manufacturer,
      packSize: m.packSize,
      unit: m.unit,
      sku: m.sku,
      barcode: m.barcode || '',
    })),
  });
});

adminInventoryRouter.get('/medicines/recycle-bin', async (req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  await migrateArchivedProductsToRecycleBin(ver);

  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));

  const match: Record<string, unknown> = {
    inventoryVersion: ver,
    isDeleted: true,
  };
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    match.$or = [{ medicineName: regex }, { sku: regex }, { salt: regex }];
  }

  const total = await Product.countDocuments(match);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const docs = await Product.find(match)
    .sort({ deletedAt: -1, updatedAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();

  const ids = docs.map((d) => d._id);
  const now = new Date();
  const [batches, movementIds, priceChangeIds] = await Promise.all([
    Batch.find({ productId: { $in: ids }, inventoryVersion: ver }).lean(),
    StockMovement.distinct('productId', { productId: { $in: ids } }),
    PriceChange.distinct('productId', { productId: { $in: ids } }),
  ]);

  const protectedSet = new Set<string>([
    ...movementIds.map(String),
    ...priceChangeIds.map(String),
  ]);
  const batchByProd = new Map<string, { avail: number; count: number }>();
  for (const b of batches) {
    const key = String(b.productId);
    protectedSet.add(key);
    const prev = batchByProd.get(key) || { avail: 0, count: 0 };
    prev.count += 1;
    if (b.status === 'active' && new Date(b.expiryDate) > now) {
      prev.avail += b.quantity;
    }
    batchByProd.set(key, prev);
  }

  const items = docs.map((p) => {
    const idStr = p._id.toString();
    const bInfo = batchByProd.get(idStr) || { avail: 0, count: 0 };
    return {
      id: idStr,
      sku: p.sku,
      medicineName: p.medicineName,
      salt: p.salt,
      packSize: p.packSize,
      imageUrl: p.imageUrl || '',
      mrpPaise: p.mrpPaise,
      sellingPricePaise: p.sellingPricePaise,
      deletedAt: p.deletedAt || p.updatedAt,
      deletedBy: p.deletedBy || p.updatedBy || 'admin',
      availableQuantity: bInfo.avail,
      isProtected: protectedSet.has(idStr),
    };
  });

  return sendSuccess(res, { items }, 200, { page, limit, total, totalPages });
});

async function restoreSingleProduct(
  productId: string,
  actorUsername: string,
  actorId: string | undefined,
  requestId: string
): Promise<{ ok: true; availableQuantity: number; sku: string } | { ok: false; status: number; code: string; message: string }> {
  const product = await Product.findById(productId);
  if (!product || !product.isDeleted) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Deleted medicine not found in Recycle Bin' };
  }

  const duplicate = await Product.findOne({
    _id: { $ne: product._id },
    inventoryVersion: product.inventoryVersion,
    status: 'active',
    isDeleted: { $ne: true },
    sku: product.sku,
  }).lean();

  if (duplicate) {
    return {
      ok: false,
      status: 409,
      code: 'DUPLICATE_SKU',
      message: `Cannot restore "${product.medicineName}": SKU "${product.sku}" is already used by an active medicine.`,
    };
  }

  const now = new Date();
  product.isDeleted = false;
  product.status = 'active';
  product.restoredAt = now;
  product.restoredBy = actorUsername;
  product.restoredById =
    actorId && mongoose.Types.ObjectId.isValid(actorId)
      ? new mongoose.Types.ObjectId(actorId)
      : null;
  product.updatedBy = actorUsername;
  product.version += 1;
  await product.save();

  const batches = await Batch.find({
    productId: product._id,
    inventoryVersion: product.inventoryVersion,
    status: 'active',
    expiryDate: { $gt: now },
  }).lean();
  const availableQuantity = batches.reduce((acc, b) => acc + (b.quantity || 0), 0);

  await recordAuditEvent({
    action: 'medicine.restored',
    entityType: 'Product',
    entityId: product._id.toString(),
    summary: `Restored medicine ${product.medicineName} (${product.sku}) from Recycle Bin`,
    actor: actorUsername,
    requestId,
  });

  return { ok: true, availableQuantity, sku: product.sku };
}

adminInventoryRouter.post('/medicines/recycle-bin/bulk-restore', async (req: AuthenticatedRequest, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string') : [];
  if (ids.length === 0) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Select at least one medicine to restore');
  }

  const restoredIds: string[] = [];
  const skipped: { id: string; reason: string }[] = [];
  const reqId = getRequestId(req);

  for (const id of ids) {
    const result = await restoreSingleProduct(id, req.auth!.username, req.auth!.adminId, reqId);
    if (result.ok) {
      restoredIds.push(id);
    } else {
      skipped.push({ id, reason: result.message });
    }
  }

  if (restoredIds.length > 0) {
    await touchInventoryTimestamp(req.auth!.username, { reconcileAll: true });
  }

  return sendSuccess(res, {
    restoredIds,
    restoredCount: restoredIds.length,
    skipped,
  });
});

adminInventoryRouter.post('/medicines/:id/recycle', async (req: AuthenticatedRequest, res) => {
  const product = await Product.findById(req.params.id);
  if (!product || product.isDeleted) {
    return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');
  }

  product.isDeleted = true;
  product.status = 'archived';
  product.deletedAt = new Date();
  product.deletedBy = req.auth!.username;
  product.deletedById =
    req.auth!.adminId && mongoose.Types.ObjectId.isValid(req.auth!.adminId)
      ? new mongoose.Types.ObjectId(req.auth!.adminId)
      : null;
  product.updatedBy = req.auth!.username;
  product.version += 1;
  await product.save();
  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [product._id],
    inventoryVersion: product.inventoryVersion,
  });

  await recordAuditEvent({
    action: 'medicine.moved_to_recycle_bin',
    entityType: 'Product',
    entityId: product._id.toString(),
    summary: `Moved medicine ${product.medicineName} (${product.sku}) to Recycle Bin`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: product._id.toString(), isDeleted: true });
});

adminInventoryRouter.post('/medicines/:id/restore', async (req: AuthenticatedRequest, res) => {
  const result = await restoreSingleProduct(
    String(req.params.id),
    req.auth!.username,
    req.auth!.adminId,
    getRequestId(req)
  );
  if (!result.ok) {
    return sendError(res, result.status, result.code, result.message);
  }
  await touchInventoryTimestamp(req.auth!.username, { reconcileAll: true });
  return sendSuccess(res, {
    id: req.params.id,
    isDeleted: false,
    availableQuantity: result.availableQuantity,
  });
});

adminInventoryRouter.delete('/medicines/:id/permanent', async (req: AuthenticatedRequest, res) => {
  if (req.auth!.role !== 'owner') {
    return sendError(
      res,
      403,
      'FORBIDDEN',
      'Only authorized store owners can permanently delete medicine records'
    );
  }
  if (req.body?.confirm !== true && req.query.confirm !== '1') {
    return sendError(res, 400, 'CONFIRMATION_REQUIRED', 'Explicit confirmation is required');
  }

  const product = await Product.findById(req.params.id);
  if (!product || !product.isDeleted) {
    return sendError(res, 404, 'NOT_FOUND', 'Deleted medicine not found in Recycle Bin');
  }

  const [batchCount, movementCount, priceChangeCount] = await Promise.all([
    Batch.countDocuments({ productId: product._id }),
    StockMovement.countDocuments({ productId: product._id }),
    PriceChange.countDocuments({ productId: product._id }),
  ]);

  if (batchCount > 0 || movementCount > 0 || priceChangeCount > 0) {
    return sendError(
      res,
      409,
      'PROTECTED_HISTORY',
      'This medicine is linked to retained stock batches, movements, or price history and cannot be permanently deleted.'
    );
  }

  const medName = product.medicineName;
  const medSku = product.sku;
  await Product.deleteOne({ _id: product._id });

  await recordAuditEvent({
    action: 'medicine.permanently_deleted',
    entityType: 'Product',
    entityId: String(req.params.id),
    summary: `Permanently deleted medicine ${medName} (${medSku}) from Recycle Bin`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: req.params.id, permanentlyDeleted: true });
});

adminInventoryRouter.get('/medicines/:id', async (req, res) => {
  const product = await Product.findById(req.params.id).lean();
  if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');
  const batches = await Batch.find({
    productId: product._id,
    inventoryVersion: product.inventoryVersion,
  })
    .sort({ expiryDate: 1 })
    .lean();
  const now = new Date();
  return sendSuccess(res, {
    item: {
      id: product._id.toString(),
      sku: product.sku,
      medicineName: product.medicineName,
      genericName: product.genericName || '',
      salt: product.salt,
      strength: product.strength,
      form: product.form,
      manufacturer: product.manufacturer,
      packSize: product.packSize,
      unit: product.unit,
      categorySlug: product.categorySlug || '',
      imageUrl: product.imageUrl || '',
      isFeatured: Boolean(product.isFeatured),
      homepageOrder: product.homepageOrder ?? 999,
      prescriptionRequired: Boolean(product.prescriptionRequired),
      mrpPaise: product.mrpPaise,
      sellingPricePaise: product.sellingPricePaise,
      purchasePricePaise: product.purchasePricePaise,
      status: product.status,
      version: product.version,
      updatedBy: product.updatedBy,
      updatedAt: product.updatedAt,
      batches: batches.map((b) => ({
        id: b._id.toString(),
        batchNo: b.batchNo,
        mfgDate: b.mfgDate,
        expiryDate: b.expiryDate,
        quantity: b.quantity,
        status: b.status,
        version: b.version,
        isExpired: b.expiryDate <= now,
        updatedBy: b.updatedBy,
        updatedAt: b.updatedAt,
      })),
    },
  });
});

adminInventoryRouter.post('/medicines', async (req: AuthenticatedRequest, res) => {
  const parsed = ProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid medicine details');
  }
  const d = parsed.data;
  if (d.sellingPricePaise > d.mrpPaise) {
    return sendError(res, 400, 'PRICE_EXCEEDS_MRP', 'Selling price cannot exceed MRP', {
      sellingPricePaise: 'Selling price cannot exceed MRP',
    });
  }

  const settings = await ensureStoreSettings();
  const normalizedSku = d.sku.toUpperCase();
  const existing = await Product.findOne({
    inventoryVersion: settings.activeInventoryVersion,
    sku: normalizedSku,
  });
  if (existing) {
    return sendError(res, 409, 'DUPLICATE_SKU', `SKU ${normalizedSku} already exists`, {
      sku: 'SKU already exists',
    });
  }

  const product = await Product.create({
    sku: normalizedSku,
    medicineName: d.medicineName,
    genericName: d.genericName,
    salt: d.salt,
    strength: d.strength,
    form: d.form,
    manufacturer: d.manufacturer,
    packSize: d.packSize,
    unit: d.unit,
    categorySlug: d.categorySlug.toLowerCase(),
    imageUrl: d.imageUrl,
    isFeatured: d.isFeatured,
    homepageOrder: d.homepageOrder,
    prescriptionRequired: d.prescriptionRequired,
    mrpPaise: d.mrpPaise,
    sellingPricePaise: d.sellingPricePaise,
    purchasePricePaise: d.purchasePricePaise,
    status: 'active',
    isPublished: d.isPublished ?? true,
    inventoryVersion: settings.activeInventoryVersion,
    createdBy: req.auth!.username,
    updatedBy: req.auth!.username,
  });

  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [product._id],
    inventoryVersion: product.inventoryVersion,
  });

  await recordAuditEvent({
    action: 'medicine.created',
    entityType: 'Product',
    entityId: product._id.toString(),
    summary: `Added medicine ${product.medicineName} (${product.sku})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: product._id.toString() }, 201);
});

adminInventoryRouter.put('/medicines/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = ProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid medicine details');
  }
  const d = parsed.data;
  if (d.sellingPricePaise > d.mrpPaise) {
    return sendError(res, 400, 'PRICE_EXCEEDS_MRP', 'Selling price cannot exceed MRP');
  }

  const product = await Product.findById(req.params.id);
  if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');

  if (typeof d.version === 'number' && d.version !== product.version) {
    return sendError(
      res,
      409,
      'CONFLICT',
      'This medicine was modified by another request. Reload and try again.'
    );
  }

  const priceChanged =
    product.mrpPaise !== d.mrpPaise ||
    product.sellingPricePaise !== d.sellingPricePaise ||
    product.purchasePricePaise !== d.purchasePricePaise;

  if (priceChanged) {
    await PriceChange.create({
      productId: product._id,
      sku: product.sku,
      medicineName: d.medicineName,
      oldMrpPaise: product.mrpPaise,
      newMrpPaise: d.mrpPaise,
      oldSellingPricePaise: product.sellingPricePaise,
      newSellingPricePaise: d.sellingPricePaise,
      oldPurchasePricePaise: product.purchasePricePaise,
      newPurchasePricePaise: d.purchasePricePaise,
      reason: d.priceChangeReason || 'Manual price update',
      changedBy: req.auth!.username,
    });
  }

  product.medicineName = d.medicineName;
  product.genericName = d.genericName;
  product.salt = d.salt;
  product.strength = d.strength;
  product.form = d.form;
  product.manufacturer = d.manufacturer;
  product.packSize = d.packSize;
  product.unit = d.unit;
  product.categorySlug = d.categorySlug.toLowerCase();
  product.imageUrl = d.imageUrl;
  product.isFeatured = d.isFeatured;
  product.homepageOrder = d.homepageOrder;
  product.prescriptionRequired = d.prescriptionRequired;
  product.mrpPaise = d.mrpPaise;
  product.sellingPricePaise = d.sellingPricePaise;
  product.purchasePricePaise = d.purchasePricePaise;
  if (d.status) product.status = d.status;
  product.version += 1;
  product.updatedBy = req.auth!.username;
  await product.save();
  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [product._id],
    inventoryVersion: product.inventoryVersion,
  });

  await recordAuditEvent({
    action: 'medicine.updated',
    entityType: 'Product',
    entityId: product._id.toString(),
    summary: `Updated medicine ${product.medicineName} (${product.sku})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: product._id.toString(), version: product.version });
});

adminInventoryRouter.post(
  '/medicines/:id/image',
  uploadProductImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Product image file is required');
    }
    const product = await Product.findById(req.params.id);
    if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');
    try {
      const saved = await savePublicImage(req.file.buffer, 'product');
      product.imageUrl = resolvePublicImageUrl(saved);
      product.updatedBy = req.auth!.username;
      await product.save();
      return sendSuccess(res, { imageUrl: product.imageUrl });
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

adminInventoryRouter.delete('/medicines/:id/image', async (req: AuthenticatedRequest, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');
  product.imageUrl = '';
  product.updatedBy = req.auth!.username;
  await product.save();
  await recordAuditEvent({
    action: 'product.image_removed',
    entityType: 'Product',
    entityId: product._id.toString(),
    summary: `Removed product image for ${product.medicineName}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });
  return sendSuccess(res, { imageUrl: '' });
});

adminInventoryRouter.post('/medicines/:id/batches', async (req: AuthenticatedRequest, res) => {
  const parsed = BatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid batch details');
  }
  const d = parsed.data;
  const expiryDate = new Date(d.expiryDate);
  const mfgDate = d.mfgDate ? new Date(d.mfgDate) : null;
  if (Number.isNaN(expiryDate.getTime())) {
    return sendError(res, 400, 'INVALID_DATE', 'Invalid expiry date');
  }
  if (mfgDate && !Number.isNaN(mfgDate.getTime()) && expiryDate <= mfgDate) {
    return sendError(res, 400, 'INVALID_DATE_ORDER', 'Expiry date must be after manufacturing date');
  }

  const product = await Product.findById(req.params.id);
  if (!product) return sendError(res, 404, 'NOT_FOUND', 'Medicine not found');

  const nextMrp = typeof d.mrpPaise === 'number' ? d.mrpPaise : product.mrpPaise;
  const nextSelling =
    typeof d.sellingPricePaise === 'number' ? d.sellingPricePaise : product.sellingPricePaise;
  if (nextSelling > nextMrp) {
    return sendError(res, 400, 'PRICE_EXCEEDS_MRP', 'Selling price cannot exceed MRP');
  }

  const batchNo = d.batchNo.toUpperCase();
  const duplicate = await Batch.findOne({
    inventoryVersion: product.inventoryVersion,
    sku: product.sku,
    batchNo,
  });
  if (duplicate) {
    return sendError(res, 409, 'DUPLICATE_BATCH', `Batch ${batchNo} already exists for ${product.sku}`);
  }

  const batch = await Batch.create({
    productId: product._id,
    sku: product.sku,
    batchNo,
    mfgDate,
    expiryDate,
    quantity: d.quantity,
    mrpPaise: typeof d.mrpPaise === 'number' ? d.mrpPaise : null,
    sellingPricePaise: typeof d.sellingPricePaise === 'number' ? d.sellingPricePaise : null,
    purchasePricePaise: typeof d.purchasePricePaise === 'number' ? d.purchasePricePaise : null,
    status: d.status,
    inventoryVersion: product.inventoryVersion,
    createdBy: req.auth!.username,
    updatedBy: req.auth!.username,
  });

  if (
    (typeof d.mrpPaise === 'number' || typeof d.sellingPricePaise === 'number') &&
    (nextMrp !== product.mrpPaise || nextSelling !== product.sellingPricePaise)
  ) {
    await PriceChange.create({
      productId: product._id,
      sku: product.sku,
      medicineName: product.medicineName,
      oldMrpPaise: product.mrpPaise,
      newMrpPaise: nextMrp,
      oldSellingPricePaise: product.sellingPricePaise,
      newSellingPricePaise: nextSelling,
      oldPurchasePricePaise: product.purchasePricePaise,
      newPurchasePricePaise:
        typeof d.purchasePricePaise === 'number' ? d.purchasePricePaise : product.purchasePricePaise,
      reason: `New batch ${batchNo}`,
      changedBy: req.auth!.username,
    });
    product.mrpPaise = nextMrp;
    product.sellingPricePaise = nextSelling;
    if (typeof d.purchasePricePaise === 'number') {
      product.purchasePricePaise = d.purchasePricePaise;
    }
    product.version += 1;
    product.updatedBy = req.auth!.username;
    await product.save();
  }

  await StockMovement.create({
    productId: product._id,
    batchId: batch._id,
    sku: product.sku,
    batchNo: batch.batchNo,
    delta: d.quantity,
    previousQuantity: 0,
    newQuantity: d.quantity,
    reason: 'Initial batch entry',
    referenceType: 'batch_create',
    performedBy: req.auth!.username,
  });

  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [product._id],
    inventoryVersion: product.inventoryVersion,
  });

  await recordAuditEvent({
    action: 'batch.created',
    entityType: 'Batch',
    entityId: batch._id.toString(),
    summary: `Added batch ${batch.batchNo} (qty ${batch.quantity}) for ${product.sku}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: batch._id.toString() }, 201);
});

adminInventoryRouter.put('/batches/:batchId', async (req: AuthenticatedRequest, res) => {
  const statusSchema = z.object({
    status: z.enum(['active', 'recalled', 'quarantined', 'archived']),
    reason: z.string().trim().max(200).optional(),
  });
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid batch status');
  }

  const batch = await Batch.findById(req.params.batchId);
  if (!batch) return sendError(res, 404, 'NOT_FOUND', 'Batch not found');

  batch.status = parsed.data.status;
  batch.version += 1;
  batch.updatedBy = req.auth!.username;
  await batch.save();
  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [batch.productId],
    inventoryVersion: batch.inventoryVersion,
  });

  await recordAuditEvent({
    action: 'batch.status_updated',
    entityType: 'Batch',
    entityId: batch._id.toString(),
    summary: `Batch ${batch.batchNo} (${batch.sku}) marked ${batch.status}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: batch._id.toString(), status: batch.status });
});

adminInventoryRouter.post('/batches/:batchId/adjust', async (req: AuthenticatedRequest, res) => {
  const parsed = AdjustStockSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Delta and reason are required');
  }

  const batch = await Batch.findById(req.params.batchId);
  if (!batch) return sendError(res, 404, 'NOT_FOUND', 'Batch not found');

  if (typeof parsed.data.version === 'number' && parsed.data.version !== batch.version) {
    return sendError(res, 409, 'CONFLICT', 'Batch was modified concurrently. Reload and retry.');
  }

  const newQty = batch.quantity + parsed.data.delta;
  if (newQty < 0) {
    return sendError(res, 400, 'NEGATIVE_STOCK', 'Stock quantity cannot become negative');
  }

  const prevQty = batch.quantity;
  batch.quantity = newQty;
  batch.version += 1;
  batch.updatedBy = req.auth!.username;
  await batch.save();
  await touchInventoryTimestamp(req.auth!.username, {
    productIds: [batch.productId],
    inventoryVersion: batch.inventoryVersion,
  });

  await StockMovement.create({
    productId: batch.productId,
    batchId: batch._id,
    sku: batch.sku,
    batchNo: batch.batchNo,
    delta: parsed.data.delta,
    previousQuantity: prevQty,
    newQuantity: newQty,
    reason: parsed.data.reason,
    referenceType: 'manual_adjustment',
    performedBy: req.auth!.username,
  });

  await recordAuditEvent({
    action: 'batch.stock_adjusted',
    entityType: 'Batch',
    entityId: batch._id.toString(),
    summary: `Adjusted ${batch.sku} batch ${batch.batchNo}: ${prevQty} -> ${newQty} (${parsed.data.reason})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
    before: { quantity: prevQty },
    after: { quantity: newQty, reason: parsed.data.reason },
  });

  return sendSuccess(res, { id: batch._id.toString(), quantity: newQty, version: batch.version });
});

adminInventoryRouter.get('/medicines/:id/history', async (req, res) => {
  const [movements, priceChanges] = await Promise.all([
    StockMovement.find({ productId: req.params.id }).sort({ createdAt: -1 }).limit(50).lean(),
    PriceChange.find({ productId: req.params.id }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);

  return sendSuccess(res, {
    movements: movements.map((m) => ({
      id: m._id.toString(),
      batchNo: m.batchNo,
      delta: m.delta,
      previousQuantity: m.previousQuantity,
      newQuantity: m.newQuantity,
      reason: m.reason,
      referenceType: m.referenceType,
      performedBy: m.performedBy,
      createdAt: m.createdAt,
    })),
    priceChanges: priceChanges.map((p) => ({
      id: p._id.toString(),
      oldMrpPaise: p.oldMrpPaise,
      newMrpPaise: p.newMrpPaise,
      oldSellingPricePaise: p.oldSellingPricePaise,
      newSellingPricePaise: p.newSellingPricePaise,
      oldPurchasePricePaise: p.oldPurchasePricePaise,
      newPurchasePricePaise: p.newPurchasePricePaise,
      reason: p.reason,
      changedBy: p.changedBy,
      createdAt: p.createdAt,
    })),
  });
});

adminInventoryRouter.get('/reviews/editable-stock', async (req, res) => {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
  const stockFilter = typeof req.query.stockFilter === 'string' ? req.query.stockFilter : 'all';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));
  const now = new Date();

  const match: Record<string, unknown> = {
    inventoryVersion: ver,
    status: 'active',
    isDeleted: { $ne: true },
    isPublished: { $ne: false },
  };
  if (category) match.categorySlug = category;
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    match.$or = [
      { medicineName: regex },
      { salt: regex },
      { sku: regex },
      { genericName: regex },
    ];
  }

  const pipeline: mongoose.PipelineStage[] = [
    { $match: match },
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
                  { $eq: ['$status', 'active'] },
                  { $gt: ['$expiryDate', now] },
                ],
              },
            },
          },
          { $sort: { expiryDate: 1 } },
          {
            $project: {
              _id: 1,
              batchNo: 1,
              expiryDate: 1,
              quantity: 1,
              status: 1,
              version: 1,
            },
          },
        ],
        as: 'saleableBatches',
      },
    },
    {
      $addFields: {
        availableQuantity: { $sum: '$saleableBatches.quantity' },
        effectiveThreshold: { $ifNull: ['$lowStockThreshold', globalThreshold] },
      },
    },
    {
      $addFields: {
        stockStatus: {
          $cond: [
            { $lte: ['$availableQuantity', 0] },
            'out_of_stock',
            {
              $cond: [
                { $lte: ['$availableQuantity', '$effectiveThreshold'] },
                'low_stock',
                'in_stock',
              ],
            },
          ],
        },
        hasPriceIssue: {
          $or: [
            { $lt: ['$mrpPaise', 0] },
            { $lt: ['$sellingPricePaise', 0] },
            { $gt: ['$sellingPricePaise', '$mrpPaise'] },
            {
              $and: [
                { $gt: ['$availableQuantity', 0] },
                {
                  $or: [
                    { $lte: ['$mrpPaise', 0] },
                    { $lte: ['$sellingPricePaise', 0] },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  ];

  if (stockFilter === 'in_stock' || stockFilter === 'low_stock' || stockFilter === 'out_of_stock') {
    pipeline.push({ $match: { stockStatus: stockFilter } });
  } else if (stockFilter === 'issues') {
    pipeline.push({ $match: { hasPriceIssue: true } });
  }

  pipeline.push(
    { $sort: { medicineName: 1, _id: 1 } },
    {
      $facet: {
        metadata: [{ $count: 'total' }],
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      },
    }
  );

  const [agg, totalActive, draftDocs, liveSnap] = await Promise.all([
    Product.aggregate(pipeline),
    Product.countDocuments({
      inventoryVersion: ver,
      status: 'active',
      isDeleted: { $ne: true },
      isPublished: { $ne: false },
    }),
    Product.find({
      inventoryVersion: ver,
      status: 'active',
      isDeleted: { $ne: true },
      isPublished: false,
    })
      .select('sku medicineName salt packSize unit mrpPaise sellingPricePaise')
      .sort({ medicineName: 1 })
      .lean(),
    getLiveInventorySnapshot(),
  ]);

  const total = agg?.[0]?.metadata?.[0]?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rawItems = agg?.[0]?.items || [];

  const priceIssuesCount = liveSnap.attentionItems.filter(
    (a) => a.type === 'invalid_price' || a.type === 'missing_price'
  ).length;

  const items = rawItems.map((p: Record<string, unknown>) => {
    const batches = (p.saleableBatches as Array<Record<string, unknown>>) || [];
    const availQty = Number(p.availableQuantity || 0);
    const mrp = Number(p.mrpPaise || 0);
    const selling = Number(p.sellingPricePaise || 0);
    const pricingCheck = validateMedicinePricing({
      isPublished: true,
      mrpPaise: mrp,
      sellingPricePaise: selling,
      availableQuantity: availQty,
    });
    return {
      productId: String(p._id),
      sku: p.sku,
      medicineName: p.medicineName,
      salt: p.salt,
      packSize: p.packSize,
      unit: p.unit,
      categorySlug: (p.categorySlug as string) || '',
      mrpPaise: mrp,
      sellingPricePaise: selling,
      lowStockThreshold: p.effectiveThreshold,
      availableQuantity: availQty,
      stockStatus: p.stockStatus,
      version: p.version,
      pricingIssue: pricingCheck.isValid
        ? null
        : {
            issueType: pricingCheck.issueType,
            reason: pricingCheck.reason,
            invalidMrp: pricingCheck.invalidMrp,
            invalidSellingPrice: pricingCheck.invalidSellingPrice,
          },
      batches: batches.map((b) => ({
        id: String(b._id),
        batchNo: b.batchNo,
        expiryDate: b.expiryDate,
        quantity: b.quantity,
        status: b.status,
        version: b.version,
      })),
    };
  });

  const draftItems = draftDocs.map((d) => ({
    productId: d._id.toString(),
    sku: d.sku,
    medicineName: d.medicineName,
    salt: d.salt,
    packSize: d.packSize,
    unit: d.unit,
    mrpPaise: d.mrpPaise,
    sellingPricePaise: d.sellingPricePaise,
  }));

  const status = computeReviewStatus(
    settings.lastReviewedAt,
    settings.reviewIntervalDays,
    settings.reviewReminderDays,
    settings.lastInventoryUpdatedAt
  );

  return sendSuccess(
    res,
    {
      items,
      totalActiveMedicines: totalActive,
      priceIssuesCount,
      draftCount: draftItems.length,
      draftItems,
      status: {
        ...status,
        reviewedBy: settings.lastReviewedBy || null,
      },
    },
    200,
    { page, limit, total, totalPages }
  );
});

adminInventoryRouter.post('/reviews/bulk-update', async (req: AuthenticatedRequest, res) => {
  const BulkSchema = z.object({
    updates: z
      .array(
        z.object({
          productId: z.string().min(1),
          productVersion: z.coerce.number().int(),
          newMrpPaise: z.coerce.number().int().min(0).optional(),
          newSellingPricePaise: z.coerce.number().int().min(0).optional(),
          newTotalQuantity: z.coerce.number().int().min(0).optional(),
          batchUpdates: z
            .array(
              z.object({
                batchId: z.string().min(1),
                batchVersion: z.coerce.number().int(),
                newQuantity: z.coerce.number().int().min(0),
              })
            )
            .optional(),
        })
      )
      .min(1, 'At least one change is required')
      .max(500),
  });

  const parsed = BulkSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid bulk update payload');
  }

  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const now = new Date();
  const username = req.auth!.username;

  let updatedProducts = 0;
  let updatedBatches = 0;

  for (const upd of parsed.data.updates) {
    const product = await Product.findOne({ _id: upd.productId, inventoryVersion: ver });
    if (!product) {
      return sendError(res, 404, 'NOT_FOUND', `Medicine ${upd.productId} not found`);
    }
    if (product.version !== upd.productVersion) {
      return sendError(
        res,
        409,
        'CONFLICT',
        `${product.medicineName} was updated by another user. Refresh and try again.`
      );
    }

    const nextMrp = typeof upd.newMrpPaise === 'number' ? upd.newMrpPaise : product.mrpPaise;
    const nextSelling =
      typeof upd.newSellingPricePaise === 'number'
        ? upd.newSellingPricePaise
        : product.sellingPricePaise;

    if (nextMrp !== product.mrpPaise || nextSelling !== product.sellingPricePaise) {
      if (nextSelling > nextMrp) {
        return sendError(
          res,
          400,
          'PRICE_EXCEEDS_MRP',
          `${product.medicineName}: Selling price cannot exceed MRP`
        );
      }
      await PriceChange.create({
        productId: product._id,
        sku: product.sku,
        medicineName: product.medicineName,
        oldMrpPaise: product.mrpPaise,
        newMrpPaise: nextMrp,
        oldSellingPricePaise: product.sellingPricePaise,
        newSellingPricePaise: nextSelling,
        oldPurchasePricePaise: product.purchasePricePaise,
        newPurchasePricePaise: product.purchasePricePaise,
        reason: 'Weekly stock update',
        changedBy: username,
      });
      product.mrpPaise = nextMrp;
      product.sellingPricePaise = nextSelling;
      product.version += 1;
      product.updatedBy = username;
      await product.save();
      updatedProducts++;
    }

    if (upd.batchUpdates && upd.batchUpdates.length > 0) {
      for (const bu of upd.batchUpdates) {
        const batch = await Batch.findOne({ _id: bu.batchId, productId: product._id, inventoryVersion: ver });
        if (!batch) {
          return sendError(res, 404, 'NOT_FOUND', `Batch not found for ${product.medicineName}`);
        }
        if (batch.version !== bu.batchVersion) {
          return sendError(
            res,
            409,
            'CONFLICT',
            `${product.medicineName} (batch ${batch.batchNo}) was modified concurrently. Refresh and retry.`
          );
        }
        if (batch.quantity !== bu.newQuantity) {
          const prevQty = batch.quantity;
          batch.quantity = bu.newQuantity;
          batch.version += 1;
          batch.updatedBy = username;
          await batch.save();
          await StockMovement.create({
            productId: product._id,
            batchId: batch._id,
            sku: product.sku,
            batchNo: batch.batchNo,
            delta: bu.newQuantity - prevQty,
            previousQuantity: prevQty,
            newQuantity: bu.newQuantity,
            reason: 'Weekly stock update',
            referenceType: 'manual_adjustment',
            performedBy: username,
          });
          updatedBatches++;
        }
      }
    } else if (typeof upd.newTotalQuantity === 'number') {
      const saleableBatches = await Batch.find({
        productId: product._id,
        inventoryVersion: ver,
        status: 'active',
        expiryDate: { $gt: now },
      }).sort({ expiryDate: 1 });

      const currentTotal = saleableBatches.reduce((sum, b) => sum + b.quantity, 0);
      if (currentTotal !== upd.newTotalQuantity) {
        if (saleableBatches.length === 0) {
          const defaultExp = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
          const newBatch = await Batch.create({
            productId: product._id,
            sku: product.sku,
            batchNo: `WS-${now.toISOString().slice(0, 10).replace(/-/g, '')}`,
            expiryDate: defaultExp,
            quantity: upd.newTotalQuantity,
            status: 'active',
            inventoryVersion: ver,
            createdBy: username,
            updatedBy: username,
          });
          await StockMovement.create({
            productId: product._id,
            batchId: newBatch._id,
            sku: product.sku,
            batchNo: newBatch.batchNo,
            delta: upd.newTotalQuantity,
            previousQuantity: 0,
            newQuantity: upd.newTotalQuantity,
            reason: 'Weekly stock update',
            referenceType: 'batch_create',
            performedBy: username,
          });
          updatedBatches++;
        } else {
          // Adjust primary batch by the difference, clamping to >= 0 and cascading if reducing across batches
          let diff = upd.newTotalQuantity - currentTotal;
          for (const b of saleableBatches) {
            if (diff === 0) break;
            const prevQty = b.quantity;
            let nextQty = prevQty;
            if (diff > 0) {
              nextQty = prevQty + diff;
              diff = 0;
            } else {
              const reduceBy = Math.min(prevQty, Math.abs(diff));
              nextQty = prevQty - reduceBy;
              diff += reduceBy;
            }
            if (nextQty !== prevQty) {
              b.quantity = nextQty;
              b.version += 1;
              b.updatedBy = username;
              await b.save();
              await StockMovement.create({
                productId: product._id,
                batchId: b._id,
                sku: product.sku,
                batchNo: b.batchNo,
                delta: nextQty - prevQty,
                previousQuantity: prevQty,
                newQuantity: nextQty,
                reason: 'Weekly stock update',
                referenceType: 'manual_adjustment',
                performedBy: username,
              });
              updatedBatches++;
            }
          }
        }
      }
    }
  }

  await touchInventoryTimestamp(username, { reconcileAll: true });

  await recordAuditEvent({
    action: 'inventory.bulk_updated',
    entityType: 'Product',
    entityId: 'weekly_stock_update',
    summary: `Bulk stock update saved (${parsed.data.updates.length} medicines reviewed, ${updatedBatches} batch updates, ${updatedProducts} price updates)`,
    actor: username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    updatedMedicines: parsed.data.updates.length,
    updatedBatches,
    updatedProducts,
  });
});

adminInventoryRouter.get('/reviews/overview', async (_req, res) => {
  const settings = await ensureStoreSettings();
  const [live, draftDoc, confirmedDocs] = await Promise.all([
    getLiveInventorySnapshot(),
    InventoryReview.findOne({ status: 'draft' }).sort({ updatedAt: -1 }).lean(),
    InventoryReview.find({ status: { $ne: 'draft' } })
      .sort({ reviewedAt: -1 })
      .limit(30)
      .lean(),
  ]);

  const changes = await computeChangesSinceLastReview(live.items, live.ver);
  const status = computeReviewStatus(
    settings.lastReviewedAt,
    settings.reviewIntervalDays,
    settings.reviewReminderDays,
    settings.lastInventoryUpdatedAt
  );

  return sendSuccess(res, {
    status: {
      ...status,
      reviewedBy: settings.lastReviewedBy || null,
    },
    summary: live.summary,
    attentionItems: live.attentionItems,
    hasCriticalErrors: live.hasCriticalErrors,
    changes,
    draft: draftDoc
      ? {
          id: draftDoc._id.toString(),
          notes: draftDoc.notes || '',
          checklist: draftDoc.checklist || {
            physicalStock: false,
            pricesReviewed: false,
            expiredChecked: false,
          },
          items: draftDoc.items || [],
          updatedAt: draftDoc.updatedAt,
        }
      : {
          id: null,
          notes: '',
          checklist: {
            physicalStock: false,
            pricesReviewed: false,
            expiredChecked: false,
          },
          items: [],
          updatedAt: null,
        },
    history: confirmedDocs.map((r) => ({
      id: r._id.toString(),
      reviewedAt: r.reviewedAt,
      reviewedBy: r.reviewedBy,
      notes: r.notes,
      totalProducts: r.totalProducts,
      inStockCount: r.inStockCount,
      lowStockCount: r.lowStockCount || 0,
      zeroStockCount: r.zeroStockCount,
      expiredBatchesCount: r.expiredBatchesCount,
      changesCount: r.changesCount || 0,
      snapshotVersion: r.snapshotVersion,
      hasSnapshotItems: Array.isArray(r.items) && r.items.length > 0,
    })),
  });
});

adminInventoryRouter.get('/reviews/verify-list', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const stockFilter = typeof req.query.stockFilter === 'string' ? req.query.stockFilter : 'all';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '15'), 10) || 15));

  const [live, draftDoc] = await Promise.all([
    getLiveInventorySnapshot(),
    InventoryReview.findOne({ status: 'draft' }).sort({ updatedAt: -1 }).lean(),
  ]);

  const draftMap = new Map<
    string,
    { verified?: boolean; actualQuantity?: number | null; discrepancyReason?: string }
  >();
  if (draftDoc?.items) {
    for (const di of draftDoc.items) {
      draftMap.set(di.productId, di);
    }
  }

  let filtered = live.items;
  if (q) {
    filtered = filtered.filter(
      (i) =>
        i.medicineName.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        (i.primaryBatchNo || '').toLowerCase().includes(q)
    );
  }
  if (stockFilter === 'in_stock' || stockFilter === 'low_stock' || stockFilter === 'out_of_stock') {
    filtered = filtered.filter((i) => i.stockStatus === stockFilter);
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const paged = filtered.slice((page - 1) * limit, page * limit).map((i) => {
    const d = draftMap.get(i.productId);
    return {
      ...i,
      verified: Boolean(d?.verified),
      actualQuantity: typeof d?.actualQuantity === 'number' ? d.actualQuantity : null,
      discrepancyReason: d?.discrepancyReason || '',
    };
  });

  return sendSuccess(res, { items: paged }, 200, { page, limit, total, totalPages });
});

adminInventoryRouter.put('/reviews/draft', async (req: AuthenticatedRequest, res) => {
  const DraftSchema = z.object({
    notes: z.string().trim().max(500).default(''),
    checklist: z
      .object({
        physicalStock: z.boolean().default(false),
        pricesReviewed: z.boolean().default(false),
        expiredChecked: z.boolean().default(false),
      })
      .default({ physicalStock: false, pricesReviewed: false, expiredChecked: false }),
    items: z
      .array(
        z.object({
          productId: z.string(),
          sku: z.string(),
          medicineName: z.string(),
          packSize: z.string().default(''),
          unit: z.string().default(''),
          availableQuantity: z.number().default(0),
          sellingPricePaise: z.number().default(0),
          mrpPaise: z.number().default(0),
          stockStatus: z.enum(['in_stock', 'low_stock', 'out_of_stock']).default('in_stock'),
          verified: z.boolean().default(false),
          actualQuantity: z.number().nullable().optional(),
          discrepancyReason: z.string().default(''),
        })
      )
      .default([]),
  });

  const parsed = DraftSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid draft review payload');
  }

  const settings = await ensureStoreSettings();
  let draft = await InventoryReview.findOne({ status: 'draft' });
  if (!draft) {
    draft = new InventoryReview({
      status: 'draft',
      reviewedBy: req.auth!.username,
      snapshotVersion: settings.activeInventoryVersion,
    });
  }
  draft.notes = parsed.data.notes;
  draft.checklist = parsed.data.checklist;
  draft.items = parsed.data.items;
  draft.reviewedBy = req.auth!.username;
  draft.reviewedAt = new Date();
  await draft.save();

  return sendSuccess(res, { id: draft._id.toString(), updatedAt: draft.updatedAt });
});

adminInventoryRouter.get('/reviews/:id/pdf', async (req, res) => {
  const buf = await generateWeeklyReviewPdfBuffer(req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="weekly-stock-review-${req.params.id}.pdf"`
  );
  res.send(buf);
});

adminInventoryRouter.get('/reviews/:id/excel', async (req, res) => {
  const buf = await generateWeeklyReviewExcelBuffer(req.params.id);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="weekly-stock-review-${req.params.id}.xlsx"`
  );
  res.send(buf);
});

adminInventoryRouter.get('/reviews/:id', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return sendError(res, 400, 'INVALID_ID', 'Invalid review ID');
  }
  const doc = await InventoryReview.findById(req.params.id).lean();
  if (!doc) return sendError(res, 404, 'NOT_FOUND', 'Review record not found');
  return sendSuccess(res, {
    item: {
      id: doc._id.toString(),
      status: doc.status,
      reviewedAt: doc.reviewedAt,
      reviewedBy: doc.reviewedBy,
      notes: doc.notes,
      totalProducts: doc.totalProducts,
      inStockCount: doc.inStockCount,
      lowStockCount: doc.lowStockCount || 0,
      zeroStockCount: doc.zeroStockCount,
      expiredBatchesCount: doc.expiredBatchesCount,
      changesCount: doc.changesCount || 0,
      snapshotVersion: doc.snapshotVersion,
      nextReviewDueAt: doc.nextReviewDueAt,
      checklist: doc.checklist,
      items: doc.items || [],
    },
  });
});

adminInventoryRouter.get('/reviews', async (_req, res) => {
  const settings = await ensureStoreSettings();
  const reviews = await InventoryReview.find({ status: { $ne: 'draft' } })
    .sort({ reviewedAt: -1 })
    .limit(30)
    .lean();
  const status = computeReviewStatus(
    settings.lastReviewedAt,
    settings.reviewIntervalDays,
    settings.reviewReminderDays,
    settings.lastInventoryUpdatedAt
  );

  return sendSuccess(res, {
    status,
    history: reviews.map((r) => ({
      id: r._id.toString(),
      reviewedAt: r.reviewedAt,
      reviewedBy: r.reviewedBy,
      notes: r.notes,
      totalProducts: r.totalProducts,
      inStockCount: r.inStockCount,
      lowStockCount: r.lowStockCount || 0,
      zeroStockCount: r.zeroStockCount,
      expiredBatchesCount: r.expiredBatchesCount,
      changesCount: r.changesCount || 0,
      snapshotVersion: r.snapshotVersion,
    })),
  });
});

adminInventoryRouter.post('/reviews', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    notes: z.string().trim().max(500).default(''),
    checklist: z
      .object({
        physicalStock: z.boolean().default(true),
        pricesReviewed: z.boolean().default(true),
        expiredChecked: z.boolean().default(true),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid review notes');
  }

  const settings = await ensureStoreSettings();
  const now = new Date();

  // Duplicate confirmation guard (within 5 seconds by same user)
  const veryRecent = await InventoryReview.findOne({
    status: 'confirmed',
    reviewedBy: req.auth!.username,
    reviewedAt: { $gte: new Date(now.getTime() - 5000) },
  }).lean();
  if (veryRecent) {
    return sendError(
      res,
      409,
      'DUPLICATE_CONFIRMATION',
      'Weekly review was just confirmed. Refreshing status.'
    );
  }

  const live = await getLiveInventorySnapshot();
  if (live.hasCriticalErrors) {
    const priceIssues = live.attentionItems.filter(
      (a) => a.type === 'invalid_price' || a.type === 'missing_price'
    );
    const issueProductIds = Array.from(
      new Set(priceIssues.map((a) => a.productId).filter((id): id is string => Boolean(id)))
    );
    const count = issueProductIds.length || priceIssues.length;
    return sendError(
      res,
      400,
      'CRITICAL_ERRORS',
      count > 0
        ? formatPriceIssuesSummary(count)
        : 'Resolve critical stock or pricing errors before confirming weekly review.',
      {
        issuesCount: String(count),
        issueProductIds: issueProductIds.join(','),
      }
    );
  }

  const changes = await computeChangesSinceLastReview(live.items, live.ver);
  const nextDue = new Date(
    now.getTime() + (settings.reviewIntervalDays || 7) * 24 * 60 * 60 * 1000
  );

  const review = await InventoryReview.create({
    status: 'confirmed',
    reviewedAt: now,
    reviewedBy: req.auth!.username,
    notes: parsed.data.notes,
    totalProducts: live.summary.totalMedicines,
    inStockCount: live.summary.inStockCount,
    lowStockCount: live.summary.lowStockCount,
    zeroStockCount: live.summary.outOfStockCount,
    expiredBatchesCount: live.summary.expiredBatchesCount,
    changesCount: changes.rows.length,
    snapshotVersion: live.ver,
    nextReviewDueAt: nextDue,
    checklist: parsed.data.checklist || {
      physicalStock: true,
      pricesReviewed: true,
      expiredChecked: true,
    },
    items: live.items.map((i) => ({
      productId: i.productId,
      sku: i.sku,
      medicineName: i.medicineName,
      packSize: i.packSize,
      unit: i.unit,
      availableQuantity: i.availableQuantity,
      sellingPricePaise: i.sellingPricePaise,
      mrpPaise: i.mrpPaise,
      stockStatus: i.stockStatus,
    })),
  });

  // Clear draft review after successful confirmation
  await InventoryReview.deleteMany({ status: 'draft' });

  settings.lastReviewedAt = now;
  settings.lastReviewedBy = req.auth!.username;
  await settings.save();

  await recordAuditEvent({
    action: 'inventory.reviewed',
    entityType: 'InventoryReview',
    entityId: review._id.toString(),
    summary: `Confirmed weekly stock review (${live.summary.totalMedicines} medicines, ${live.summary.inStockCount} in stock)`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(
    res,
    {
      id: review._id.toString(),
      reviewedAt: review.reviewedAt,
      nextReviewDueAt: nextDue,
      status: computeReviewStatus(
        settings.lastReviewedAt,
        settings.reviewIntervalDays,
        settings.reviewReminderDays,
        settings.lastInventoryUpdatedAt
      ),
    },
    201
  );
});
