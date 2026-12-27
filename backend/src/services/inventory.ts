import mongoose from 'mongoose';
import { Product, buildProductSearchText } from '../models/Product.js';
import { Batch } from '../models/Batch.js';
import { escapeRegex } from '../utils/security.js';

type QueryPublicMedicinesResult = {
  items: PublicMedicineItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets: {
    forms: string[];
    manufacturers: string[];
  };
};

const FACET_TTL_MS = 60_000;
const QUERY_CACHE_TTL_MS = 15_000;
const MAX_QUERY_CACHE = 100;

const facetCache = new Map<number, { expiresAt: number; forms: string[]; manufacturers: string[] }>();
const publicQueryCache = new Map<string, { expiresAt: number; value: QueryPublicMedicinesResult }>();

export function invalidatePublicQueryCache(inventoryVersion?: number): void {
  if (typeof inventoryVersion === 'number') {
    facetCache.delete(inventoryVersion);
    const prefix = `${inventoryVersion}|`;
    for (const k of publicQueryCache.keys()) {
      if (k.startsWith(prefix)) publicQueryCache.delete(k);
    }
  } else {
    facetCache.clear();
    publicQueryCache.clear();
  }
}

async function getCachedFacets(inventoryVersion: number): Promise<{ forms: string[]; manufacturers: string[] }> {
  const now = Date.now();
  const cached = facetCache.get(inventoryVersion);
  if (cached && cached.expiresAt > now) {
    return { forms: cached.forms, manufacturers: cached.manufacturers };
  }
  const baseFilter = {
    inventoryVersion,
    status: 'active' as const,
    isDeleted: { $ne: true },
    isPublished: { $ne: false },
  };
  const [distinctForms, distinctMfg] = await Promise.all([
    Product.distinct('form', baseFilter),
    Product.distinct('manufacturer', baseFilter),
  ]);
  const forms = (distinctForms as string[]).filter(Boolean).sort();
  const manufacturers = (distinctMfg as string[]).filter(Boolean).sort();
  facetCache.set(inventoryVersion, { expiresAt: now + FACET_TTL_MS, forms, manufacturers });
  return { forms, manufacturers };
}

export async function syncProductStockSummaries(
  productIds: mongoose.Types.ObjectId[],
  inventoryVersion: number,
  lowStockThreshold = 5
): Promise<void> {
  if (productIds.length === 0) return;
  const now = new Date();
  const uniqueIds = Array.from(new Map(productIds.map((id) => [id.toString(), id])).values());

  const [products, batchAgg] = await Promise.all([
    Product.find({ _id: { $in: uniqueIds }, inventoryVersion })
      .select(
        '_id lowStockThreshold medicineName genericName brandName hindiAliases salt manufacturer strength sku searchText'
      )
      .lean(),
    Batch.aggregate<{ _id: mongoose.Types.ObjectId; totalQty: number; minExpiry: Date | null }>([
      {
        $match: {
          productId: { $in: uniqueIds },
          inventoryVersion,
          status: 'active',
          expiryDate: { $gt: now },
          quantity: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: '$productId',
          totalQty: { $sum: '$quantity' },
          minExpiry: { $min: '$expiryDate' },
        },
      },
    ]),
  ]);

  const batchMap = new Map(batchAgg.map((b) => [b._id.toString(), b]));
  const ops = products.map((p) => {
    const info = batchMap.get(p._id.toString());
    const qty = info?.totalQty ?? 0;
    const threshold = p.lowStockThreshold ?? lowStockThreshold;
    const stockPriority = qty <= 0 ? 2 : qty <= threshold ? 1 : 0;
    return {
      updateOne: {
        filter: { _id: p._id },
        update: {
          $set: {
            cachedAvailableQty: qty,
            stockPriority,
            nextBatchExpiry: info?.minExpiry ?? null,
            stockSyncedAt: now,
            searchText: buildProductSearchText(p),
          },
        },
      },
    };
  });

  if (ops.length > 0) {
    await Product.bulkWrite(ops, { ordered: false });
  }
  invalidatePublicQueryCache(inventoryVersion);
}

async function reconcileStockSummariesIfNeeded(
  inventoryVersion: number,
  lowStockThreshold: number
): Promise<void> {
  const now = new Date();
  const [hasUnsynced, expiredProducts] = await Promise.all([
    Product.exists({
      inventoryVersion,
      status: 'active',
      isDeleted: { $ne: true },
      stockSyncedAt: null,
    }),
    Product.find({
      inventoryVersion,
      status: 'active',
      isDeleted: { $ne: true },
      nextBatchExpiry: { $lte: now },
    })
      .select('_id')
      .limit(500)
      .lean(),
  ]);

  if (hasUnsynced) {
    const allActive = await Product.find({
      inventoryVersion,
      status: 'active',
      isDeleted: { $ne: true },
    })
      .select('_id')
      .lean();
    await syncProductStockSummaries(
      allActive.map((p) => p._id),
      inventoryVersion,
      lowStockThreshold
    );
    return;
  }

  if (expiredProducts.length > 0) {
    await syncProductStockSummaries(
      expiredProducts.map((p) => p._id),
      inventoryVersion,
      lowStockThreshold
    );
  }
}

export interface PublicMedicineItem {
  id: string;
  sku: string;
  medicineName: string;
  genericName: string;
  brandName: string;
  hindiAliases: string;
  salt: string;
  strength: string;
  form: string;
  manufacturer: string;
  packSize: string;
  unit: string;
  categorySlug: string;
  imageUrl: string;
  isFeatured: boolean;
  homepageOrder: number;
  prescriptionRequired: boolean;
  availableQuantity: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  mrpPaise: number;
  sellingPricePaise: number;
}

export async function queryPublicMedicines(params: {
  inventoryVersion: number;
  lowStockThreshold?: number;
  cacheEpoch?: number;
  q?: string;
  stock?: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
  category?: string;
  form?: string;
  manufacturer?: string;
  sort?: 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc' | 'featured' | 'available_first' | 'recently_updated';
  ids?: string[];
  page?: number;
  limit?: number;
  unpaginated?: boolean;
}) {
  const {
    inventoryVersion,
    lowStockThreshold = 5,
    cacheEpoch = 0,
    q = '',
    stock = 'all',
    category = '',
    form = '',
    manufacturer = '',
    sort = 'name_asc',
    ids,
    page = 1,
    limit = 20,
    unpaginated = false,
  } = params;
  const now = new Date();

  const matchStage: Record<string, unknown> = {
    inventoryVersion,
    status: 'active',
    isDeleted: { $ne: true },
    isPublished: { $ne: false },
    mrpPaise: { $gt: 0 },
    sellingPricePaise: { $gt: 0 },
  };

  if (ids && ids.length > 0) {
    const validObjIds = ids
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    matchStage._id = { $in: validObjIds };
  }
  if (category.trim()) {
    const normCat = category.trim().toLowerCase();
    if (normCat === '__uncategorized__') {
      matchStage.$and = [{ $or: [{ categorySlug: '' }, { categorySlug: { $exists: false } }] }];
    } else {
      matchStage.categorySlug = normCat;
    }
  }
  if (form.trim()) {
    matchStage.form = new RegExp(`^${escapeRegex(form.trim())}$`, 'i');
  }
  if (manufacturer.trim()) {
    matchStage.manufacturer = new RegExp(`^${escapeRegex(manufacturer.trim())}$`, 'i');
  }

  const trimmed = q.trim().replace(/\s+/g, ' ');
  if (trimmed) {
    const regex = new RegExp(escapeRegex(trimmed), 'i');
    matchStage.$or = [
      { medicineName: regex },
      { genericName: regex },
      { brandName: regex },
      { hindiAliases: regex },
      { salt: regex },
      { manufacturer: regex },
      { strength: regex },
      { sku: regex },
    ];
  }

  const sortStage: Record<string, 1 | -1> =
    sort === 'available_first'
      ? { stockPriority: 1, isFeatured: -1, homepageOrder: 1, medicineName: 1 }
      : sort === 'recently_updated'
        ? { updatedAt: -1, medicineName: 1 }
        : sort === 'featured'
          ? { isFeatured: -1, homepageOrder: 1, medicineName: 1 }
          : sort === 'name_desc'
            ? { medicineName: -1, strength: 1 }
            : sort === 'price_asc'
              ? { sellingPricePaise: 1, medicineName: 1 }
              : sort === 'price_desc'
                ? { sellingPricePaise: -1, medicineName: 1 }
                : { medicineName: 1, strength: 1, packSize: 1 };

  type FacetStage = mongoose.PipelineStage.Facet['$facet'][string][number];
  const batchLookupStages: FacetStage[] = [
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
                  { $eq: ['$inventoryVersion', inventoryVersion] },
                  { $eq: ['$status', 'active'] },
                  { $gt: ['$expiryDate', now] },
                ],
              },
            },
          },
          { $group: { _id: null, totalQty: { $sum: '$quantity' } } },
        ],
        as: 'stockInfo',
      },
    },
    {
      $addFields: {
        availableQuantity: {
          $ifNull: [{ $arrayElemAt: ['$stockInfo.totalQty', 0] }, 0],
        },
        effectiveThreshold: {
          $ifNull: ['$lowStockThreshold', lowStockThreshold],
        },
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
        stockPriority: {
          $cond: [
            { $lte: ['$availableQuantity', 0] },
            2,
            {
              $cond: [
                { $lte: ['$availableQuantity', '$effectiveThreshold'] },
                1,
                0,
              ],
            },
          ],
        },
      },
    },
  ];

  const projectStage: FacetStage = {
    $project: {
      _id: 0,
      id: { $toString: '$_id' },
      sku: 1,
      medicineName: 1,
      genericName: { $ifNull: ['$genericName', ''] },
      brandName: { $ifNull: ['$brandName', ''] },
      hindiAliases: { $ifNull: ['$hindiAliases', ''] },
      salt: 1,
      strength: 1,
      form: 1,
      manufacturer: 1,
      packSize: 1,
      unit: 1,
      categorySlug: { $ifNull: ['$categorySlug', ''] },
      imageUrl: { $ifNull: ['$imageUrl', ''] },
      isFeatured: { $ifNull: ['$isFeatured', false] },
      homepageOrder: { $ifNull: ['$homepageOrder', 999] },
      prescriptionRequired: { $ifNull: ['$prescriptionRequired', false] },
      availableQuantity: 1,
      stockStatus: 1,
      mrpPaise: 1,
      sellingPricePaise: 1,
    },
  };

  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const safePage = Math.max(page, 1);
  const skip = (safePage - 1) * safeLimit;

  await reconcileStockSummariesIfNeeded(inventoryVersion, lowStockThreshold);

  const cacheKey =
    !unpaginated && (!ids || ids.length === 0)
      ? `${inventoryVersion}|${cacheEpoch}|${lowStockThreshold}|${trimmed.toLowerCase()}|${stock}|${category.trim().toLowerCase()}|${form.trim().toLowerCase()}|${manufacturer.trim().toLowerCase()}|${sort}|${safePage}|${safeLimit}`
      : '';
  if (cacheKey) {
    const hit = publicQueryCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value;
    }
  }

  if (trimmed) {
    delete matchStage.$or;
    matchStage.searchText = new RegExp(escapeRegex(trimmed.toLowerCase()));
  }

  // Fast path: when filtering does not depend on batch quantity, $sort -> $skip -> $limit BEFORE $lookup
  // Note: available_first uses indexed precomputed stockPriority (kept fresh by reconcileStockSummariesIfNeeded)
  if (!unpaginated && stock === 'all') {
    const [facetResult, facets] = await Promise.all([
      Product.aggregate<{ total: Array<{ count: number }>; items: PublicMedicineItem[] }>([
        { $match: matchStage },
        {
          $facet: {
            total: [{ $count: 'count' }],
            items: [
              { $sort: sortStage },
              { $skip: skip },
              { $limit: safeLimit },
              ...batchLookupStages,
              projectStage,
            ],
          },
        },
      ]),
      getCachedFacets(inventoryVersion),
    ]);

    const total = facetResult[0]?.total[0]?.count ?? 0;
    const items = facetResult[0]?.items ?? [];
    const result: QueryPublicMedicinesResult = {
      items,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      facets,
    };

    if (cacheKey) {
      if (publicQueryCache.size >= MAX_QUERY_CACHE) {
        const oldest = publicQueryCache.keys().next().value;
        if (oldest) publicQueryCache.delete(oldest);
      }
      publicQueryCache.set(cacheKey, { expiresAt: Date.now() + QUERY_CACHE_TTL_MS, value: result });
    }
    return result;
  }

  const pipeline: mongoose.PipelineStage[] = [{ $match: matchStage }, ...batchLookupStages];

  if (stock === 'in_stock') {
    pipeline.push({ $match: { stockStatus: 'in_stock' } });
  } else if (stock === 'low_stock') {
    pipeline.push({ $match: { stockStatus: 'low_stock' } });
  } else if (stock === 'out_of_stock') {
    pipeline.push({ $match: { stockStatus: 'out_of_stock' } });
  }

  pipeline.push({ $sort: sortStage });

  if (unpaginated) {
    pipeline.push(projectStage);
    const items = (await Product.aggregate(pipeline)) as PublicMedicineItem[];
    return {
      items,
      total: items.length,
      page: 1,
      limit: items.length || 1,
      totalPages: 1,
      facets: { forms: [] as string[], manufacturers: [] as string[] },
    };
  }

  pipeline.push({
    $facet: {
      metadata: [{ $count: 'total' }],
      items: [{ $skip: skip }, { $limit: safeLimit }, projectStage],
    },
  });

  const [facetRows, distinctForms, distinctMfg] = await Promise.all([
    Product.aggregate(pipeline),
    Product.distinct('form', {
      inventoryVersion,
      status: 'active',
      isDeleted: { $ne: true },
      isPublished: { $ne: false },
    }),
    Product.distinct('manufacturer', {
      inventoryVersion,
      status: 'active',
      isDeleted: { $ne: true },
      isPublished: { $ne: false },
    }),
  ]);

  const result = facetRows[0];
  const total: number = result?.metadata?.[0]?.total || 0;
  const items: PublicMedicineItem[] = result?.items || [];

  return {
    items,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    facets: {
      forms: (distinctForms as string[]).filter(Boolean).sort(),
      manufacturers: (distinctMfg as string[]).filter(Boolean).sort(),
    },
  };
}

export async function getPublicMedicineById(
  inventoryVersion: number,
  id: string,
  lowStockThreshold = 5
): Promise<PublicMedicineItem | null> {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const prod = await Product.findOne({
    _id: new mongoose.Types.ObjectId(id),
    inventoryVersion,
    status: 'active',
    isDeleted: { $ne: true },
    isPublished: { $ne: false },
    mrpPaise: { $gt: 0 },
    sellingPricePaise: { $gt: 0 },
  }).lean();
  if (!prod) return null;

  const now = new Date();
  const batches = await Batch.find({
    productId: prod._id,
    inventoryVersion,
    status: 'active',
    expiryDate: { $gt: now },
  })
    .select('quantity')
    .lean();

  const availableQuantity = batches.reduce((acc, b) => acc + b.quantity, 0);
  const threshold = prod.lowStockThreshold ?? lowStockThreshold;
  const stockStatus =
    availableQuantity <= 0
      ? 'out_of_stock'
      : availableQuantity <= threshold
        ? 'low_stock'
        : 'in_stock';

  return {
    id: prod._id.toString(),
    sku: prod.sku,
    medicineName: prod.medicineName,
    genericName: prod.genericName || '',
    brandName: prod.brandName || '',
    hindiAliases: prod.hindiAliases || '',
    salt: prod.salt,
    strength: prod.strength,
    form: prod.form,
    manufacturer: prod.manufacturer,
    packSize: prod.packSize,
    unit: prod.unit,
    categorySlug: prod.categorySlug || '',
    imageUrl: prod.imageUrl || '',
    isFeatured: Boolean(prod.isFeatured),
    homepageOrder: prod.homepageOrder ?? 999,
    prescriptionRequired: Boolean(prod.prescriptionRequired),
    availableQuantity,
    stockStatus,
    mrpPaise: prod.mrpPaise,
    sellingPricePaise: prod.sellingPricePaise,
  };
}
