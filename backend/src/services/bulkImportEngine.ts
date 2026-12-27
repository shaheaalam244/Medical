import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Batch } from '../models/Batch.js';
import { Category } from '../models/Category.js';
import { ImportJob, IImportAffectedRecord } from '../models/ImportJob.js';
import { StockMovement } from '../models/StockMovement.js';
import { PriceChange } from '../models/PriceChange.js';
import { ensureStoreSettings, touchInventoryTimestamp } from './store.js';
import { recordAuditEvent } from './audit.js';
import { rupeesToPaise } from '../utils/currency.js';
import { escapeRegex } from '../utils/security.js';

export type UploadType = 'add_new' | 'update_stock' | 'add_and_update';
export type StockMode = 'add' | 'set';
type RowClassification =
  | 'new_medicine'
  | 'existing_medicine'
  | 'new_batch'
  | 'stock_update'
  | 'price_update'
  | 'duplicate'
  | 'needs_review'
  | 'error'
  | 'no_changes'
  | 'recycle_bin';

const CANONICAL_FIELDS = [
  'medicineName',
  'genericName',
  'salt',
  'strength',
  'form',
  'category',
  'manufacturer',
  'packSize',
  'unit',
  'batchNo',
  'mfgDate',
  'expiryDate',
  'quantity',
  'mrp',
  'sellingPrice',
  'purchasePrice',
  'sku',
  'barcode',
] as const;

export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

const FIELD_ALIASES: Record<CanonicalField, string[]> = {
  medicineName: [
    'medicine name',
    'medicinename',
    'product name',
    'item name',
    'drug name',
    'product',
    'name',
    'medicine',
  ],
  genericName: ['generic name', 'genericname', 'generic'],
  salt: ['salt', 'salt composition', 'composition', 'generic composition', 'ingredients'],
  strength: ['strength', 'dose', 'dosage strength', 'mg'],
  form: ['dosage form', 'medicine form', 'form', 'type'],
  category: ['category', 'category name', 'cat'],
  manufacturer: ['manufacturer', 'company', 'manufacturer name', 'company name', 'mfr', 'brand'],
  packSize: ['pack size', 'packsize', 'pack', 'packing'],
  unit: ['unit', 'selling unit', 'uom'],
  batchNo: ['batch number', 'batch no', 'batch', 'batch id', 'batchno'],
  mfgDate: ['manufacturing date', 'mfg date', 'mfgdate', 'mfg'],
  expiryDate: ['expiry date', 'expiry', 'exp date', 'exp', 'expirydate'],
  quantity: ['quantity', 'qty', 'stock', 'stock packs', 'available stock', 'balance qty', 'avail qty'],
  mrp: ['mrp', 'maximum retail price', 'retail mrp', 'mrp inr'],
  sellingPrice: ['selling price', 'sale rate', 'selling rate', 'store price', 'selling price inr', 'rate'],
  purchasePrice: ['purchase price', 'cost price', 'buy price', 'purchase rate', 'purchase price inr'],
  sku: ['sku', 'product code', 'item code', 'medicine code'],
  barcode: ['barcode', 'ean', 'upc', 'gtin'],
};

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[*:/_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectColumns(headers: string[], uploadType: UploadType) {
  const mapping: Record<string, CanonicalField | ''> = {};
  const usedFields = new Set<CanonicalField>();
  const unmappedHeaders: string[] = [];

  for (const h of headers) {
    const norm = normalizeHeader(h);
    let matched: CanonicalField | '' = '';
    for (const field of CANONICAL_FIELDS) {
      if (usedFields.has(field)) continue;
      if (FIELD_ALIASES[field].includes(norm)) {
        matched = field;
        usedFields.add(field);
        break;
      }
    }
    mapping[h] = matched;
    if (!matched) unmappedHeaders.push(h);
  }

  const requiredFields: CanonicalField[] =
    uploadType === 'update_stock'
      ? ['sku', 'quantity']
      : ['medicineName', 'mrp', 'sellingPrice'];

  const missingRequiredFields = requiredFields.filter((f) => !usedFields.has(f));

  return { mapping, unmappedHeaders, missingRequiredFields };
}

function parseSpreadsheetDate(val: unknown): { date: Date | null; display: string; ambiguous: boolean } {
  if (val === null || val === undefined || val === '') {
    return { date: null, display: '', ambiguous: false };
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const d = String(val.getUTCDate()).padStart(2, '0');
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const y = val.getUTCFullYear();
    return { date: val, display: `${d}/${m}/${y}`, ambiguous: false };
  }
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    // Excel serial date
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 86400000;
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      const d = String(dt.getUTCDate()).padStart(2, '0');
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      return { date: dt, display: `${d}/${m}/${dt.getUTCFullYear()}`, ambiguous: false };
    }
  }
  const s = String(val).trim();
  if (!s) return { date: null, display: '', ambiguous: false };

  // YYYY-MM-DD
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      return {
        date: dt,
        display: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
        ambiguous: false,
      };
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    const y = Number(dmy[3]);
    // Flag ambiguous if both <= 12 and slash/dash format could be MM/DD vs DD/MM?
    // Standard Indian pharmacy convention is DD/MM/YYYY; reject impossible month (>12 in second pos)
    if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) {
      const dt = new Date(Date.UTC(y, p2 - 1, p1));
      return {
        date: dt,
        display: `${String(p1).padStart(2, '0')}/${String(p2).padStart(2, '0')}/${y}`,
        ambiguous: false,
      };
    }
    return { date: null, display: s, ambiguous: true };
  }

  // MM/YYYY or MM-YYYY -> last day of month
  const my = /^(\d{1,2})[/-](\d{4})$/.exec(s);
  if (my) {
    const m = Number(my[1]);
    const y = Number(my[2]);
    if (m >= 1 && m <= 12) {
      const dt = new Date(Date.UTC(y, m, 0));
      return {
        date: dt,
        display: `${String(dt.getUTCDate()).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
        ambiguous: false,
      };
    }
  }

  return { date: null, display: s, ambiguous: true };
}

function normStr(v: unknown): string {
  return String(v ?? '').trim();
}

function normIdentity(name: string, strength: string, mfr: string, form: string, pack: string): string {
  return [name, strength, mfr, form, pack]
    .map((x) => x.toLowerCase().replace(/\s+/g, ' ').trim())
    .join('|');
}

export interface PreviewRowItem {
  rowNumber: number;
  classification: RowClassification;
  sku: string;
  barcode: string;
  medicineName: string;
  genericName: string;
  salt: string;
  strength: string;
  form: string;
  category: string;
  manufacturer: string;
  packSize: string;
  unit: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  currentQty: number;
  newQty: number | null;
  finalQty: number;
  currentMrpPaise: number | null;
  mrpPaise: number | null;
  currentSellingPaise: number | null;
  sellingPricePaise: number | null;
  purchasePricePaise: number | null;
  existingProductId: string | null;
  inRecycleBin: boolean;
  isStockReduction: boolean;
  isPriceChange: boolean;
  suggestedFields: string[];
  errors: string[];
  warnings: string[];
  skip: boolean;
}

export async function previewBulkImport(params: {
  filename: string;
  fileBuffer: Buffer;
  headers: string[];
  rawRows: Record<string, unknown>[];
  uploadType: UploadType;
  stockMode: StockMode | null;
  customMapping?: Record<string, string>;
}) {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const now = new Date();
  const fileHash = crypto.createHash('sha256').update(params.fileBuffer).digest('hex');

  const priorDuplicateFile = await ImportJob.findOne({
    fileHash,
    status: 'committed',
  })
    .select('filename committedAt')
    .lean();

  const detected = detectColumns(params.headers, params.uploadType);
  const effectiveMapping: Record<string, CanonicalField | ''> = { ...detected.mapping };
  if (params.customMapping) {
    for (const [k, v] of Object.entries(params.customMapping)) {
      if (v === '' || CANONICAL_FIELDS.includes(v as CanonicalField)) {
        effectiveMapping[k] = v as CanonicalField | '';
      }
    }
  }

  // Invert mapping: canonicalField -> headerName
  const fieldToHeader = new Map<CanonicalField, string>();
  for (const [hdr, field] of Object.entries(effectiveMapping)) {
    if (field && !fieldToHeader.has(field)) fieldToHeader.set(field, hdr);
  }

  const [existingProducts, existingBatches, categories] = await Promise.all([
    Product.find({ inventoryVersion: ver }).lean(),
    Batch.find({ inventoryVersion: ver }).lean(),
    Category.find({ isActive: true }).lean(),
  ]);

  const catSlugByName = new Map<string, string>();
  for (const c of categories) {
    catSlugByName.set(c.name.toLowerCase().trim(), c.slug);
    catSlugByName.set(c.slug.toLowerCase().trim(), c.slug);
  }

  const bySku = new Map<string, (typeof existingProducts)[0]>();
  const byBarcode = new Map<string, (typeof existingProducts)[0]>();
  const byIdentity = new Map<string, (typeof existingProducts)[0][]>();
  for (const p of existingProducts) {
    bySku.set(p.sku.toUpperCase(), p);
    if (p.barcode) byBarcode.set(p.barcode.trim().toLowerCase(), p);
    const idKey = normIdentity(p.medicineName, p.strength, p.manufacturer, p.form, p.packSize);
    const arr = byIdentity.get(idKey) || [];
    arr.push(p);
    byIdentity.set(idKey, arr);
  }

  const batchesByProd = new Map<string, (typeof existingBatches)[0][]>();
  for (const b of existingBatches) {
    const k = b.productId.toString();
    const arr = batchesByProd.get(k) || [];
    arr.push(b);
    batchesByProd.set(k, arr);
  }

  const seenFileSkus = new Set<string>();
  const seenFileSkuBatch = new Set<string>();
  const seenFileBarcodes = new Set<string>();

  const rows: PreviewRowItem[] = [];
  const summary = {
    totalRows: params.rawRows.length,
    newMedicines: 0,
    existingMedicines: 0,
    newBatches: 0,
    needsReview: 0,
    errors: 0,
    duplicates: 0,
    unchanged: 0,
    stockReductions: 0,
    priceChanges: 0,
  };

  for (let i = 0; i < params.rawRows.length; i++) {
    const raw = params.rawRows[i];
    const rowNumber = i + 2;
    const get = (f: CanonicalField): unknown => {
      const h = fieldToHeader.get(f);
      return h ? raw[h] : undefined;
    };

    const skuRaw = normStr(get('sku')).toUpperCase();
    const barcode = normStr(get('barcode'));
    const medicineName = normStr(get('medicineName'));
    const genericName = normStr(get('genericName'));
    const salt = normStr(get('salt'));
    const strength = normStr(get('strength'));
    const rawForm = normStr(get('form'));
    const rawUnit = normStr(get('unit'));
    const lowerName = medicineName.toLowerCase();
    const inferredForm =
      rawForm ||
      (/\b(syrup|suspension|drops|solution|liquid)\b/.test(lowerName)
        ? 'Syrup'
        : /\b(capsule|cap)\b/.test(lowerName)
          ? 'Capsule'
          : /\b(injection|inj|vial)\b/.test(lowerName)
            ? 'Injection'
            : /\b(cream|gel|ointment|lotion)\b/.test(lowerName)
              ? 'Ointment'
              : 'Tablet');
    const form = inferredForm;
    const categoryRaw = normStr(get('category'));
    const category = catSlugByName.get(categoryRaw.toLowerCase()) || categoryRaw.toLowerCase();
    const manufacturer = normStr(get('manufacturer'));
    const rawPackSize = normStr(get('packSize'));
    const unit =
      rawUnit ||
      (form === 'Syrup'
        ? 'Bottle'
        : form === 'Injection'
          ? 'Vial'
          : form === 'Ointment'
            ? 'Tube'
            : 'Strip');
    const packSize =
      rawPackSize ||
      (unit === 'Bottle'
        ? '1 bottle'
        : unit === 'Vial'
          ? '1 vial'
          : unit === 'Tube'
            ? '1 tube'
            : '1 strip');
    const batchNo = normStr(get('batchNo'));

    const mfgParsed = parseSpreadsheetDate(get('mfgDate'));
    const expParsed = parseSpreadsheetDate(get('expiryDate'));

    const qtyRaw = get('quantity');
    const hasQty = qtyRaw !== undefined && qtyRaw !== null && String(qtyRaw).trim() !== '';
    const qtyNum = hasQty ? Number(String(qtyRaw).replace(/,/g, '').trim()) : null;

    const mrpRaw = get('mrp');
    const hasMrp = mrpRaw !== undefined && mrpRaw !== null && String(mrpRaw).trim() !== '';
    const mrpPaise = hasMrp ? rupeesToPaise(String(mrpRaw)) : null;

    const sellRaw = get('sellingPrice');
    const hasSell = sellRaw !== undefined && sellRaw !== null && String(sellRaw).trim() !== '';
    const sellingPricePaise = hasSell ? rupeesToPaise(String(sellRaw)) : null;

    const purchRaw = get('purchasePrice');
    const hasPurch = purchRaw !== undefined && purchRaw !== null && String(purchRaw).trim() !== '';
    const purchasePricePaise = hasPurch ? rupeesToPaise(String(purchRaw)) : null;

    const rowErrors: string[] = [];
    const rowWarnings: string[] = [];
    const suggestedFields: string[] = [];

    // Match existing medicine: 1. SKU, 2. Barcode, 3. Confirmed identity
    let matchedProd = skuRaw ? bySku.get(skuRaw) : undefined;
    if (!matchedProd && barcode) {
      matchedProd = byBarcode.get(barcode.toLowerCase());
    }
    if (!matchedProd && medicineName && manufacturer && packSize) {
      const idKey = normIdentity(medicineName, strength, manufacturer, form, packSize);
      const candidates = byIdentity.get(idKey) || [];
      if (candidates.length === 1) {
        matchedProd = candidates[0];
      } else if (candidates.length > 1) {
        rowWarnings.push('Multiple medicines found. Please select the correct one.');
      }
    }

    const inRecycleBin = Boolean(matchedProd?.isDeleted);

    // Check file-level duplicates
    let isDuplicate = false;
    if (skuRaw && batchNo) {
      const sbKey = `${skuRaw}|${batchNo.toLowerCase()}`;
      if (seenFileSkuBatch.has(sbKey)) {
        isDuplicate = true;
        rowErrors.push(`Row ${rowNumber} — Duplicate SKU and Batch (${skuRaw} / ${batchNo}) in file.`);
      }
      seenFileSkuBatch.add(sbKey);
    } else if (skuRaw && !batchNo) {
      if (seenFileSkus.has(skuRaw)) {
        isDuplicate = true;
        rowErrors.push(`Row ${rowNumber} — Duplicate SKU (${skuRaw}) in file.`);
      }
      seenFileSkus.add(skuRaw);
    }
    if (barcode) {
      const bKey = barcode.toLowerCase();
      if (seenFileBarcodes.has(bKey) && !matchedProd) {
        rowErrors.push(`Row ${rowNumber} — Duplicate Barcode (${barcode}) in file.`);
      }
      seenFileBarcodes.add(bKey);
    }

    // Validate numeric quantities & prices
    if (hasQty && (qtyNum === null || Number.isNaN(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 0)) {
      rowErrors.push(`Row ${rowNumber} — Quantity must be a non-negative whole number.`);
    }
    if (hasMrp && (mrpPaise === null || mrpPaise < 0)) {
      rowErrors.push(`Row ${rowNumber} — MRP must be a valid positive amount.`);
    }
    if (hasSell && (sellingPricePaise === null || sellingPricePaise < 0)) {
      rowErrors.push(`Row ${rowNumber} — Selling price must be a valid positive amount.`);
    }
    if (hasPurch && (purchasePricePaise === null || purchasePricePaise < 0)) {
      rowErrors.push(`Row ${rowNumber} — Purchase price cannot be negative.`);
    }

    const effectiveMrp = mrpPaise ?? matchedProd?.mrpPaise ?? null;
    const effectiveSell = sellingPricePaise ?? matchedProd?.sellingPricePaise ?? null;
    if (effectiveMrp !== null && effectiveSell !== null && effectiveSell > effectiveMrp) {
      rowErrors.push(`Row ${rowNumber} — Selling price cannot exceed MRP.`);
    }

    if (mfgParsed.ambiguous) {
      rowErrors.push(`Row ${rowNumber} — Invalid Manufacturing Date (${mfgParsed.display}). Use DD/MM/YYYY.`);
    }
    if (expParsed.ambiguous) {
      rowErrors.push(`Row ${rowNumber} — Invalid Expiry Date (${expParsed.display}). Use DD/MM/YYYY.`);
    }
    if (mfgParsed.date && expParsed.date && mfgParsed.date > expParsed.date) {
      rowErrors.push(`Row ${rowNumber} — Manufacturing date cannot be after Expiry date.`);
    }
    if (expParsed.date && expParsed.date <= now) {
      rowWarnings.push(`Row ${rowNumber} — This batch has already expired (${expParsed.display}).`);
    }

    // Mode-specific required checks
    if (!matchedProd) {
      if (params.uploadType === 'update_stock') {
        rowErrors.push(`Row ${rowNumber} — Medicine (${skuRaw || medicineName || 'Unknown'}) not found for stock update.`);
      } else {
        if (!medicineName) rowErrors.push(`Row ${rowNumber} — Medicine Name is missing.`);
        if (!salt) rowErrors.push(`Row ${rowNumber} — Salt / Composition is missing.`);
        if (!manufacturer) rowErrors.push(`Row ${rowNumber} — Manufacturer is missing.`);
        if (!rawPackSize) suggestedFields.push('packSize');
        if (!hasQty) rowErrors.push(`Row ${rowNumber} — Quantity is missing.`);
        if (!hasMrp) rowErrors.push(`Row ${rowNumber} — MRP is missing.`);
        if (!hasSell) rowErrors.push(`Row ${rowNumber} — Selling Price is missing.`);
        if (qtyNum !== null && qtyNum > 0 && (!batchNo || !expParsed.date)) {
          rowErrors.push(`Row ${rowNumber} — Batch Number and Expiry Date are required for positive stock.`);
        }
      }
    } else if (params.uploadType === 'add_new') {
      rowWarnings.push(`Row ${rowNumber} — Medicine already exists (${matchedProd.sku}).`);
    }

    // Batch lookup & quantity calculation
    let currentQty = 0;
    let existingBatch: (typeof existingBatches)[0] | undefined;
    if (matchedProd) {
      const pBatches = batchesByProd.get(matchedProd._id.toString()) || [];
      if (batchNo) {
        existingBatch = pBatches.find((b) => b.batchNo.toLowerCase() === batchNo.toLowerCase());
        currentQty = existingBatch?.quantity ?? 0;
        if (existingBatch && expParsed.date) {
          const sameExp =
            existingBatch.expiryDate.toISOString().slice(0, 10) ===
            expParsed.date.toISOString().slice(0, 10);
          if (!sameExp) {
            rowWarnings.push(
              `Row ${rowNumber} — Batch ${batchNo} has a different expiry date in system.`
            );
          }
        }
        if (!existingBatch && qtyNum !== null && qtyNum > 0 && !expParsed.date) {
          rowErrors.push(`Row ${rowNumber} — Expiry Date is required for new batch ${batchNo}.`);
        }
      } else {
        currentQty = pBatches
          .filter((b) => b.status === 'active' && b.expiryDate > now)
          .reduce((acc, b) => acc + b.quantity, 0);
      }
    }

    const effectiveStockMode: StockMode = params.stockMode || 'add';
    const finalQty =
      qtyNum === null
        ? currentQty
        : matchedProd
          ? effectiveStockMode === 'set'
            ? qtyNum
            : currentQty + qtyNum
          : qtyNum;

    const isStockReduction = Boolean(
      matchedProd && qtyNum !== null && effectiveStockMode === 'set' && qtyNum < currentQty
    );
    const isPriceChange = Boolean(
      matchedProd &&
        ((mrpPaise !== null && mrpPaise !== matchedProd.mrpPaise) ||
          (sellingPricePaise !== null && sellingPricePaise !== matchedProd.sellingPricePaise))
    );

    let classification: RowClassification = 'new_medicine';
    if (inRecycleBin) {
      classification = 'recycle_bin';
    } else if (isDuplicate) {
      classification = 'duplicate';
    } else if (rowErrors.length > 0) {
      classification = 'error';
    } else if (rowWarnings.length > 0) {
      classification = 'needs_review';
    } else if (!matchedProd) {
      classification = 'new_medicine';
    } else if (batchNo && !existingBatch) {
      classification = 'new_batch';
    } else if (qtyNum !== null && finalQty !== currentQty) {
      classification = 'stock_update';
    } else if (isPriceChange) {
      classification = 'price_update';
    } else {
      classification = 'no_changes';
    }

    if (classification === 'error') summary.errors++;
    else if (classification === 'duplicate') summary.duplicates++;
    else if (classification === 'needs_review' || classification === 'recycle_bin') summary.needsReview++;
    else if (classification === 'new_medicine') summary.newMedicines++;
    else if (classification === 'new_batch') {
      summary.existingMedicines++;
      summary.newBatches++;
    } else if (classification === 'no_changes') summary.unchanged++;
    else summary.existingMedicines++;

    if (isStockReduction) summary.stockReductions++;
    if (isPriceChange) summary.priceChanges++;

    rows.push({
      rowNumber,
      classification,
      sku: skuRaw || matchedProd?.sku || '',
      barcode: barcode || matchedProd?.barcode || '',
      medicineName: medicineName || matchedProd?.medicineName || '',
      genericName: genericName || matchedProd?.genericName || '',
      salt: salt || matchedProd?.salt || '',
      strength: strength || matchedProd?.strength || '',
      form: form || matchedProd?.form || 'Tablet',
      category: category || matchedProd?.categorySlug || '',
      manufacturer: manufacturer || matchedProd?.manufacturer || '',
      packSize: packSize || matchedProd?.packSize || '',
      unit: unit || matchedProd?.unit || 'Strip',
      batchNo,
      mfgDate: mfgParsed.display,
      expiryDate: expParsed.display,
      currentQty,
      newQty: qtyNum,
      finalQty,
      currentMrpPaise: matchedProd?.mrpPaise ?? null,
      mrpPaise,
      currentSellingPaise: matchedProd?.sellingPricePaise ?? null,
      sellingPricePaise,
      purchasePricePaise,
      existingProductId: matchedProd?._id.toString() || null,
      inRecycleBin,
      isStockReduction,
      isPriceChange,
      suggestedFields,
      errors: rowErrors,
      warnings: rowWarnings,
      skip: classification === 'error' || classification === 'duplicate' || classification === 'recycle_bin',
    });
  }

  return {
    filename: params.filename,
    fileHash,
    priorDuplicateFile: priorDuplicateFile
      ? { filename: priorDuplicateFile.filename, committedAt: priorDuplicateFile.committedAt }
      : null,
    detectedColumns: detected,
    summary,
    rows,
  };
}

function generateAutoSku(medicineName: string, index: number): string {
  const prefix = medicineName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 5)
    .padEnd(3, 'X');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MED-${prefix}-${suffix}${index}`;
}

export async function commitBulkImport(params: {
  filename: string;
  fileHash: string;
  uploadType: UploadType;
  stockMode: StockMode | null;
  rows: PreviewRowItem[];
  idempotencyKey?: string | null;
  actorUsername: string;
  requestId: string;
}) {
  if (params.idempotencyKey) {
    const existingJob = await ImportJob.findOne({
      idempotencyKey: params.idempotencyKey,
      status: 'committed',
    }).lean();
    if (existingJob) {
      return {
        jobId: existingJob._id.toString(),
        alreadyCommitted: true,
        summary: existingJob.summary,
      };
    }
  }

  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const now = new Date();
  const affectedRecords: IImportAffectedRecord[] = [];

  let inserted = 0;
  let changed = 0;
  let batchesCreated = 0;
  let skipped = 0;
  let failed = 0;
  const rowErrors: { rowNumber: number; sku?: string; message: string }[] = [];

  const existingProducts = await Product.find({ inventoryVersion: ver }).lean();
  const prodById = new Map(existingProducts.map((p) => [p._id.toString(), p]));
  const usedSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));

  for (let i = 0; i < params.rows.length; i++) {
    const r = params.rows[i];
    if (r.skip || r.classification === 'error' || r.classification === 'duplicate' || r.classification === 'no_changes') {
      skipped++;
      continue;
    }

    try {
      const productDoc = r.existingProductId ? prodById.get(r.existingProductId) : undefined;

      if (!productDoc) {
        let finalSku = (r.sku || '').trim().toUpperCase();
        if (!finalSku || usedSkus.has(finalSku)) {
          finalSku = generateAutoSku(r.medicineName || 'MED', i);
          while (usedSkus.has(finalSku)) {
            finalSku = generateAutoSku(r.medicineName || 'MED', i + Math.floor(Math.random() * 100));
          }
        }
        usedSkus.add(finalSku);

        const created = await Product.create({
          sku: finalSku,
          barcode: r.barcode || '',
          medicineName: r.medicineName,
          genericName: r.genericName || '',
          salt: r.salt || r.medicineName,
          strength: r.strength || '',
          form: r.form || 'Tablet',
          manufacturer: r.manufacturer,
          packSize: r.packSize,
          unit: r.unit || 'Strip',
          categorySlug: r.category || '',
          mrpPaise: r.mrpPaise ?? 0,
          sellingPricePaise: r.sellingPricePaise ?? r.mrpPaise ?? 0,
          purchasePricePaise: r.purchasePricePaise ?? 0,
          status: 'active',
          isDeleted: false,
          inventoryVersion: ver,
          createdBy: params.actorUsername,
          updatedBy: params.actorUsername,
        });
        inserted++;

        let createdBatchId: string | undefined;
        if (r.batchNo && r.expiryDate) {
          const exp = parseSpreadsheetDate(r.expiryDate).date;
          const mfg = parseSpreadsheetDate(r.mfgDate).date;
          if (exp) {
            const batch = await Batch.create({
              productId: created._id,
              sku: finalSku,
              batchNo: r.batchNo,
              mfgDate: mfg,
              expiryDate: exp,
              quantity: Math.max(0, r.finalQty),
              status: exp <= now ? 'archived' : 'active',
              inventoryVersion: ver,
              createdBy: params.actorUsername,
              updatedBy: params.actorUsername,
            });
            createdBatchId = batch._id.toString();
            batchesCreated++;
          }
        }

        affectedRecords.push({
          productId: created._id.toString(),
          sku: finalSku,
          medicineName: created.medicineName,
          createdProduct: true,
          batchId: createdBatchId,
          batchNo: r.batchNo || undefined,
          createdBatch: Boolean(createdBatchId),
          previousQty: 0,
          newQty: r.finalQty,
        });
        continue;
      }

      // Existing medicine update
      const prodUpdate: Record<string, unknown> = { updatedBy: params.actorUsername };
      const prevMrp = productDoc.mrpPaise;
      const prevSell = productDoc.sellingPricePaise;
      const prevPurch = productDoc.purchasePricePaise;

      if (r.mrpPaise !== null && r.mrpPaise !== prevMrp) prodUpdate.mrpPaise = r.mrpPaise;
      if (r.sellingPricePaise !== null && r.sellingPricePaise !== prevSell) {
        prodUpdate.sellingPricePaise = r.sellingPricePaise;
      }
      if (r.purchasePricePaise !== null && r.purchasePricePaise !== prevPurch) {
        prodUpdate.purchasePricePaise = r.purchasePricePaise;
      }

      if (Object.keys(prodUpdate).length > 1) {
        await Product.updateOne({ _id: productDoc._id }, { $set: prodUpdate, $inc: { version: 1 } });
        if (
          (r.mrpPaise !== null && r.mrpPaise !== prevMrp) ||
          (r.sellingPricePaise !== null && r.sellingPricePaise !== prevSell)
        ) {
          await PriceChange.create({
            productId: productDoc._id,
            sku: productDoc.sku,
            medicineName: productDoc.medicineName,
            oldMrpPaise: prevMrp,
            newMrpPaise: r.mrpPaise ?? prevMrp,
            oldSellingPricePaise: prevSell,
            newSellingPricePaise: r.sellingPricePaise ?? prevSell,
            oldPurchasePricePaise: prevPurch ?? 0,
            newPurchasePricePaise: r.purchasePricePaise ?? prevPurch ?? 0,
            reason: 'Bulk Excel upload',
            changedBy: params.actorUsername,
          });
        }
      }

      let batchId: string | undefined;
      let createdBatch = false;
      let prevBatchQty = r.currentQty;

      if (r.batchNo) {
        const existingBatch = await Batch.findOne({
          productId: productDoc._id,
          inventoryVersion: ver,
          batchNo: { $regex: new RegExp(`^${escapeRegex(r.batchNo)}$`, 'i') },
        });
        if (existingBatch) {
          prevBatchQty = existingBatch.quantity;
          const targetQty =
            r.newQty === null
              ? prevBatchQty
              : params.stockMode === 'set'
                ? r.newQty
                : prevBatchQty + r.newQty;
          if (targetQty !== prevBatchQty) {
            await Batch.updateOne(
              { _id: existingBatch._id },
              { $set: { quantity: Math.max(0, targetQty), updatedBy: params.actorUsername }, $inc: { version: 1 } }
            );
            await StockMovement.create({
              productId: productDoc._id,
              batchId: existingBatch._id,
              sku: productDoc.sku,
              batchNo: existingBatch.batchNo,
              delta: targetQty - prevBatchQty,
              previousQuantity: prevBatchQty,
              newQuantity: Math.max(0, targetQty),
              reason: `Bulk upload (${params.stockMode === 'set' ? 'Exact set' : 'Stock added'})`,
              referenceType: 'import',
              performedBy: params.actorUsername,
            });
          }
          batchId = existingBatch._id.toString();
        } else {
          const exp = parseSpreadsheetDate(r.expiryDate).date;
          const mfg = parseSpreadsheetDate(r.mfgDate).date;
          if (!exp) {
            throw new Error(`Expiry Date is required for new batch ${r.batchNo}`);
          }
          const nb = await Batch.create({
            productId: productDoc._id,
            sku: productDoc.sku,
            batchNo: r.batchNo,
            mfgDate: mfg,
            expiryDate: exp,
            quantity: Math.max(0, r.newQty ?? 0),
            status: exp <= now ? 'archived' : 'active',
            inventoryVersion: ver,
            createdBy: params.actorUsername,
            updatedBy: params.actorUsername,
          });
          batchId = nb._id.toString();
          createdBatch = true;
          batchesCreated++;
        }
      }

      changed++;
      affectedRecords.push({
        productId: productDoc._id.toString(),
        sku: productDoc.sku,
        medicineName: productDoc.medicineName,
        createdProduct: false,
        previousStatus: productDoc.status,
        previousIsDeleted: productDoc.isDeleted,
        previousMrpPaise: prevMrp,
        previousSellingPricePaise: prevSell,
        previousPurchasePricePaise: prevPurch,
        batchId,
        batchNo: r.batchNo || undefined,
        createdBatch,
        previousQty: prevBatchQty,
        newQty: r.finalQty,
      });
    } catch (err) {
      failed++;
      rowErrors.push({
        rowNumber: r.rowNumber,
        sku: r.sku,
        message: err instanceof Error ? err.message : 'Row failed during import',
      });
    }
  }

  const job = await ImportJob.create({
    filename: params.filename,
    fileHash: params.fileHash,
    mode: 'merge',
    uploadType: params.uploadType,
    stockMode: params.stockMode,
    status: 'committed',
    summary: {
      totalRows: params.rows.length,
      inserted,
      changed,
      unchanged: 0,
      rejected: failed,
      skipped,
      batchesCreated,
      omittedProductsCount: 0,
    },
    validationErrors: rowErrors,
    affectedRecords,
    stagedVersion: ver,
    previousVersion: ver,
    idempotencyKey: params.idempotencyKey || null,
    createdBy: params.actorUsername,
    committedBy: params.actorUsername,
    committedAt: new Date(),
  });

  await touchInventoryTimestamp(params.actorUsername, {
    productIds: affectedRecords.map((a) => new mongoose.Types.ObjectId(a.productId)),
    inventoryVersion: ver,
    lowStockThreshold: settings.lowStockThreshold,
    reconcileAll: affectedRecords.length === 0,
  });

  await recordAuditEvent({
    action: 'imports.bulk_committed',
    entityType: 'ImportJob',
    entityId: job._id.toString(),
    summary: `Bulk import ${params.filename}: ${inserted} added, ${changed} updated, ${batchesCreated} batches created`,
    actor: params.actorUsername,
    requestId: params.requestId,
  });

  return {
    jobId: job._id.toString(),
    alreadyCommitted: false,
    summary: job.summary,
    errors: rowErrors,
  };
}

export async function undoBulkImport(jobId: string, actorUsername: string, requestId: string) {
  const job = await ImportJob.findById(jobId);
  if (!job) return { ok: false as const, status: 404, code: 'NOT_FOUND', message: 'Import job not found' };
  if (job.status === 'rolled_back') {
    return { ok: false as const, status: 400, code: 'ALREADY_UNDONE', message: 'This import has already been undone.' };
  }
  if (!job.affectedRecords || job.affectedRecords.length === 0) {
    return { ok: false as const, status: 400, code: 'NO_RECORDS', message: 'No reversible records found for this import.' };
  }

  const committedAt = job.committedAt || job.createdAt;
  const prodIds = job.affectedRecords
    .map((r) => r.productId)
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  // Detect subsequent stock movements or price changes
  const [subsequentMoves, subsequentPrices] = await Promise.all([
    StockMovement.find({ productId: { $in: prodIds }, createdAt: { $gt: committedAt } })
      .select('sku reason createdAt')
      .lean(),
    PriceChange.find({ productId: { $in: prodIds }, createdAt: { $gt: committedAt } })
      .select('sku reason createdAt')
      .lean(),
  ]);

  if (subsequentMoves.length > 0 || subsequentPrices.length > 0) {
    const conflictSkus = Array.from(
      new Set([...subsequentMoves.map((m) => m.sku), ...subsequentPrices.map((p) => p.sku)])
    );
    return {
      ok: false as const,
      status: 409,
      code: 'UNDO_CONFLICTS',
      message: `Cannot safely undo: ${conflictSkus.length} medicine(s) (${conflictSkus.slice(0, 5).join(', ')}) have newer stock or price changes after this import.`,
    };
  }

  for (const rec of job.affectedRecords) {
    if (rec.createdProduct) {
      await Product.updateOne(
        { _id: rec.productId },
        {
          $set: {
            isDeleted: true,
            status: 'archived',
            deletedAt: new Date(),
            deletedBy: actorUsername,
            updatedBy: actorUsername,
          },
        }
      );
      if (rec.batchId) {
        await Batch.updateOne({ _id: rec.batchId }, { $set: { status: 'archived', quantity: 0 } });
      }
    } else {
      const restoreSet: Record<string, unknown> = { updatedBy: actorUsername };
      if (typeof rec.previousMrpPaise === 'number') restoreSet.mrpPaise = rec.previousMrpPaise;
      if (typeof rec.previousSellingPricePaise === 'number') {
        restoreSet.sellingPricePaise = rec.previousSellingPricePaise;
      }
      if (typeof rec.previousPurchasePricePaise === 'number') {
        restoreSet.purchasePricePaise = rec.previousPurchasePricePaise;
      }
      await Product.updateOne({ _id: rec.productId }, { $set: restoreSet });

      if (rec.batchId) {
        if (rec.createdBatch) {
          await Batch.updateOne({ _id: rec.batchId }, { $set: { status: 'archived', quantity: 0 } });
        } else if (typeof rec.previousQty === 'number') {
          await Batch.updateOne({ _id: rec.batchId }, { $set: { quantity: rec.previousQty } });
        }
      }
    }
  }

  job.status = 'rolled_back';
  job.rolledBackBy = actorUsername;
  job.rolledBackAt = new Date();
  await job.save();

  await touchInventoryTimestamp(actorUsername, { reconcileAll: true });
  await recordAuditEvent({
    action: 'imports.bulk_undone',
    entityType: 'ImportJob',
    entityId: job._id.toString(),
    summary: `Undid bulk import ${job.filename} (${job.affectedRecords.length} records reverted)`,
    actor: actorUsername,
    requestId,
  });

  return { ok: true as const, revertedCount: job.affectedRecords.length };
}
