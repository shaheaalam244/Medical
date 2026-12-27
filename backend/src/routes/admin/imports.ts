import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import { normalizeXlsxBufferForExcelJS, validateXlsxZipBuffer, withTimeout, ZIP_LIMITS } from '../../utils/zipGuard.js';
import { AuthenticatedRequest, requireAdminAuth } from '../../middleware/auth.js';
import { Product } from '../../models/Product.js';
import { Batch } from '../../models/Batch.js';
import { StockMovement } from '../../models/StockMovement.js';
import { PriceChange } from '../../models/PriceChange.js';
import { ImportJob, IImportRowError } from '../../models/ImportJob.js';
import { InventoryRevision } from '../../models/InventoryRevision.js';
import { ensureStoreSettings, touchInventoryTimestamp } from '../../services/store.js';
import {
  generateAddMedicinesTemplate,
  generateDataExport,
  generateEditableStockWorkbook,
  generateStockUpdateTemplate,
  previewEditableStockUpload,
} from '../../services/importExport.js';
import {
  commitBulkImport,
  previewBulkImport,
  StockMode,
  undoBulkImport,
  UploadType,
} from '../../services/bulkImportEngine.js';
import { recordAuditEvent } from '../../services/audit.js';
import { rupeesToPaise } from '../../utils/currency.js';
import { escapeCsvCell, isExecutableBuffer } from '../../utils/security.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';

export const adminImportsRouter = Router();
adminImportsRouter.use(requireAdminAuth);

const MAX_IMPORT_BYTES = 15 * 1024 * 1024;
const MAX_IMPORT_ROWS = 25000;

const uploadImport = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_BYTES },
});

const TEMPLATE_HEADERS = [
  'SKU',
  'Medicine Name',
  'Salt',
  'Strength',
  'Form',
  'Manufacturer',
  'Pack Size',
  'Unit',
  'Batch No',
  'Mfg Date',
  'Expiry Date',
  'Quantity',
  'MRP',
  'Selling Price',
  'Purchase Price',
] as const;

const SAMPLE_ROW = [
  'MED-PARA-650',
  'Dolo 650 Tablet',
  'Paracetamol',
  '650 mg',
  'Tablet',
  'Micro Labs Ltd',
  '15 Tablets',
  'Strip',
  'DL2601',
  '2026-01-15',
  '2028-01-14',
  '40',
  '33.76',
  '31.00',
  '24.50',
];

function parseFlexibleDate(val: unknown): Date | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const s = String(val).trim();
  if (!s) return null;

  // YYYY-MM-DD
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (iso) {
    const d = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const d = new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

adminImportsRouter.get('/imports/template', async (req, res) => {
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';

  if (format === 'csv') {
    const csv = [
      TEMPLATE_HEADERS.map(escapeCsvCell).join(','),
      SAMPLE_ROW.map(escapeCsvCell).join(','),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inventory-import-template.csv"');
    return res.status(200).send('\uFEFF' + csv);
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Inventory');
  ws.addRow([...TEMPLATE_HEADERS]);
  ws.addRow([...SAMPLE_ROW]);
  ws.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="inventory-import-template.xlsx"');
  return res.status(200).send(Buffer.from(buf));
});

adminImportsRouter.get('/imports', async (_req, res) => {
  const jobs = await ImportJob.find().sort({ createdAt: -1 }).limit(25).lean();
  return sendSuccess(res, {
    items: jobs.map((j) => ({
      id: j._id.toString(),
      filename: j.filename,
      mode: j.mode,
      uploadType: j.uploadType || 'add_and_update',
      stockMode: j.stockMode || null,
      status: j.status,
      canUndo: j.status === 'committed' && Array.isArray(j.affectedRecords) && j.affectedRecords.length > 0,
      summary: j.summary,
      stagedVersion: j.stagedVersion,
      previousVersion: j.previousVersion,
      createdBy: j.createdBy,
      committedBy: j.committedBy,
      committedAt: j.committedAt,
      rolledBackBy: j.rolledBackBy,
      rolledBackAt: j.rolledBackAt,
      createdAt: j.createdAt,
    })),
  });
});

async function parseRowsFromFile(
  buffer: Buffer,
  filename: string
): Promise<{ headers: string[]; rows: Record<string, unknown>[] }> {
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  const lower = filename.toLowerCase();

  if (lower.endsWith('.xlsx') || isZip) {
    // Bounded decompression: reject oversized zip/xlsx, zip-slip entries, and zip bombs
    if (buffer.length > MAX_IMPORT_BYTES) {
      throw new Error('XLSX file exceeds maximum allowed size');
    }
    validateXlsxZipBuffer(buffer);
    const normalizedBuffer = normalizeXlsxBufferForExcelJS(buffer);
    const wb = new ExcelJS.Workbook();
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await withTimeout(wb.xlsx.load(normalizedBuffer as any), ZIP_LIMITS.parseTimeoutMs, 'XLSX parsing');
    } catch {
      throw new Error('Unable to read the uploaded Excel file. Please upload a valid .xlsx or .csv file.');
    }
    const nonExampleSheets = wb.worksheets.filter(
      (s) => !/instruction|example|sample|guide|readme|help/i.test(s.name) && s.rowCount > 0
    );
    const preferredSheet =
      nonExampleSheets.find((s) => /^(medicines?|inventory|stock|products?)$/i.test(s.name.trim())) ||
      nonExampleSheets[0] ||
      wb.worksheets[0];
    const ws = preferredSheet;
    if (!ws) throw new Error('Workbook has no sheets');
    if (ws.rowCount > MAX_IMPORT_ROWS + 1) {
      throw new Error(`Workbook exceeds maximum row limit of ${MAX_IMPORT_ROWS}`);
    }
    const extractCellVal = (v: unknown): unknown => {
      if (v === null || v === undefined) return '';
      if (v instanceof Date) return v;
      if (typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        if ('result' in obj && obj.result !== undefined) return extractCellVal(obj.result);
        if ('richText' in obj && Array.isArray(obj.richText)) {
          return obj.richText.map((r: { text?: unknown }) => String(r?.text ?? '')).join('');
        }
        if ('text' in obj) return String(obj.text ?? '');
      }
      return v;
    };
    const headers: string[] = [];
    const rows: Record<string, unknown>[] = [];
    ws.eachRow((row, rowNumber) => {
      const vals = (row.values as unknown[]).slice(1).map(extractCellVal);
      if (rowNumber === 1) {
        for (const h of vals) headers.push(String(h || '').trim());
      } else {
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          if (h) obj[h] = vals[idx] ?? '';
        });
        if (Object.values(obj).some((v) => String(v).trim() !== '')) {
          rows.push(obj);
        }
      }
    });
    return { headers, rows };
  }

  // CSV
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const records = parseCsv(text, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    to_line: MAX_IMPORT_ROWS + 1,
  }) as Record<string, unknown>[];
  const headers = records.length > 0 ? Object.keys(records[0]) : [];
  return { headers, rows: records };
}

adminImportsRouter.post(
  '/imports/preview',
  uploadImport.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'CSV or XLSX file is required');
    }
    if (isExecutableBuffer(req.file.buffer)) {
      return sendError(res, 400, 'EXECUTABLE_REJECTED', 'Executable or active content is rejected');
    }

    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    let columnMapping: Record<string, string> = {};
    if (typeof req.body?.columnMapping === 'string' && req.body.columnMapping.trim()) {
      try {
        columnMapping = JSON.parse(req.body.columnMapping);
      } catch {
        return sendError(res, 400, 'INVALID_MAPPING', 'Column mapping must be valid JSON');
      }
    }

    let parsedData: { headers: string[]; rows: Record<string, unknown>[] };
    try {
      parsedData = await parseRowsFromFile(req.file.buffer, req.file.originalname);
    } catch (err) {
      return sendError(
        res,
        400,
        'PARSE_ERROR',
        err instanceof Error ? err.message : 'Unable to parse import file'
      );
    }

    if (parsedData.rows.length === 0) {
      return sendError(res, 400, 'EMPTY_FILE', 'The uploaded file contains no data rows');
    }

    const settings = await ensureStoreSettings();
    const prevVersion = settings.activeInventoryVersion;
    const latestRev = await InventoryRevision.findOne().sort({ version: -1 }).lean();
    const stagedVersion = Math.max(prevVersion, latestRev?.version || 1) + 1;

    const getField = (row: Record<string, unknown>, target: string): string => {
      const mappedCol = columnMapping[target] || target;
      const val = row[mappedCol];
      return val === null || val === undefined ? '' : String(val).trim();
    };

    const existingProducts = await Product.find({ inventoryVersion: prevVersion }).lean();
    const existingBatches = await Batch.find({ inventoryVersion: prevVersion }).lean();
    const existingProdBySku = new Map(existingProducts.map((p) => [p.sku, p]));
    const existingBatchByKey = new Map(existingBatches.map((b) => [`${b.sku}::${b.batchNo}`, b]));

    const seenKeys = new Set<string>();
    const errors: IImportRowError[] = [];

    interface ValidRow {
      sku: string;
      medicineName: string;
      salt: string;
      strength: string;
      form: string;
      manufacturer: string;
      packSize: string;
      unit: string;
      categorySlug: string;
      batchNo: string;
      mfgDate: Date | null;
      expiryDate: Date;
      quantity: number;
      mrpPaise: number;
      sellingPricePaise: number;
      purchasePricePaise: number;
    }

    const validRows: ValidRow[] = [];
    let inserted = 0;
    let changed = 0;
    let unchanged = 0;

    parsedData.rows.forEach((rawRow, idx) => {
      const rowNumber = idx + 2;
      const sku = getField(rawRow, 'SKU').toUpperCase();
      const medicineName = getField(rawRow, 'Medicine Name');
      const salt = getField(rawRow, 'Salt');
      const strength = getField(rawRow, 'Strength');
      const form = getField(rawRow, 'Form') || 'Tablet';
      const manufacturer = getField(rawRow, 'Manufacturer');
      const packSize = getField(rawRow, 'Pack Size');
      const unit = getField(rawRow, 'Unit');
      const categorySlug = getField(rawRow, 'Category')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const batchNo = getField(rawRow, 'Batch No').toUpperCase();
      const mfgRaw = getField(rawRow, 'Mfg Date');
      const expRaw = getField(rawRow, 'Expiry Date');
      const qtyRaw = getField(rawRow, 'Quantity');
      const mrpRaw = getField(rawRow, 'MRP');
      const spRaw = getField(rawRow, 'Selling Price');
      const ppRaw = getField(rawRow, 'Purchase Price');

      if (!sku || !medicineName || !salt || !manufacturer || !packSize || !unit || !batchNo) {
        errors.push({
          rowNumber,
          sku,
          message: 'Missing required fields (SKU, Medicine Name, Salt, Manufacturer, Pack Size, Unit, Batch No)',
        });
        return;
      }

      const dupKey = `${sku}::${batchNo}`;
      if (seenKeys.has(dupKey)) {
        errors.push({ rowNumber, sku, message: `Duplicate SKU + Batch No (${dupKey}) in file` });
        return;
      }
      seenKeys.add(dupKey);

      const qty = Number(qtyRaw);
      if (!Number.isInteger(qty) || qty < 0) {
        errors.push({ rowNumber, sku, message: 'Quantity must be a non-negative integer' });
        return;
      }

      const mfgDate = mfgRaw ? parseFlexibleDate(mfgRaw) : null;
      if (mfgRaw && !mfgDate) {
        errors.push({ rowNumber, sku, message: `Invalid Mfg Date: ${mfgRaw}` });
        return;
      }

      const expiryDate = parseFlexibleDate(expRaw);
      if (!expiryDate) {
        errors.push({ rowNumber, sku, message: `Invalid or missing Expiry Date: ${expRaw}` });
        return;
      }
      if (mfgDate && expiryDate <= mfgDate) {
        errors.push({ rowNumber, sku, message: 'Expiry Date must be after Mfg Date' });
        return;
      }

      const mrpPaise = rupeesToPaise(mrpRaw);
      const sellingPricePaise = rupeesToPaise(spRaw);
      const purchasePricePaise = ppRaw ? rupeesToPaise(ppRaw) : 0;

      if (mrpPaise === null || sellingPricePaise === null || purchasePricePaise === null) {
        errors.push({ rowNumber, sku, message: 'Invalid MRP, Selling Price, or Purchase Price' });
        return;
      }
      if (sellingPricePaise > mrpPaise) {
        errors.push({ rowNumber, sku, message: 'Selling Price cannot exceed MRP' });
        return;
      }

      const prevP = existingProdBySku.get(sku);
      const prevB = existingBatchByKey.get(dupKey);
      if (!prevP || !prevB) {
        inserted += 1;
      } else if (
        prevP.medicineName !== medicineName ||
        prevP.mrpPaise !== mrpPaise ||
        prevP.sellingPricePaise !== sellingPricePaise ||
        prevB.quantity !== qty
      ) {
        changed += 1;
      } else {
        unchanged += 1;
      }

      validRows.push({
        sku,
        medicineName,
        salt,
        strength,
        form,
        manufacturer,
        packSize,
        unit,
        categorySlug,
        batchNo,
        mfgDate,
        expiryDate,
        quantity: qty,
        mrpPaise,
        sellingPricePaise,
        purchasePricePaise,
      });
    });

    const uploadedSkus = new Set(validRows.map((r) => r.sku));
    const omittedProductsCount =
      mode === 'replace'
        ? existingProducts.filter((p) => p.status === 'active' && !uploadedSkus.has(p.sku)).length
        : 0;

    // Stage inventory in stagedVersion only if there are zero rejected rows
    if (errors.length === 0) {
      const stagedProdMap = new Map<string, { _id: import('mongoose').Types.ObjectId }>();

      if (mode === 'merge') {
        // Clone existing active products & batches into stagedVersion first
        const prodDocs = existingProducts.map((p) => ({
          sku: p.sku,
          medicineName: p.medicineName,
          salt: p.salt,
          strength: p.strength,
          form: p.form,
          manufacturer: p.manufacturer,
          packSize: p.packSize,
          unit: p.unit,
          categorySlug: p.categorySlug || '',
          mrpPaise: p.mrpPaise,
          sellingPricePaise: p.sellingPricePaise,
          purchasePricePaise: p.purchasePricePaise,
          status: p.status,
          inventoryVersion: stagedVersion,
          version: 1,
          createdBy: p.createdBy,
          updatedBy: p.updatedBy,
        }));
        if (prodDocs.length > 0) {
          const insertedProds = await Product.insertMany(prodDocs, { ordered: false });
          for (const ip of insertedProds) {
            stagedProdMap.set(ip.sku, { _id: ip._id });
          }
        }

        const batchDocs = existingBatches
          .filter((b) => stagedProdMap.has(b.sku))
          .map((b) => ({
            productId: stagedProdMap.get(b.sku)!._id,
            sku: b.sku,
            batchNo: b.batchNo,
            mfgDate: b.mfgDate,
            expiryDate: b.expiryDate,
            quantity: b.quantity,
            status: b.status,
            inventoryVersion: stagedVersion,
            version: 1,
            createdBy: b.createdBy,
            updatedBy: b.updatedBy,
          }));
        if (batchDocs.length > 0) {
          await Batch.insertMany(batchDocs, { ordered: false });
        }
      }

      // Upsert valid rows into stagedVersion using bulkWrite
      const uniqueNewProducts = new Map<string, ValidRow>();
      for (const r of validRows) {
        uniqueNewProducts.set(r.sku, r);
      }

      const prodBulkOps = Array.from(uniqueNewProducts.values()).map((r) => ({
        updateOne: {
          filter: { inventoryVersion: stagedVersion, sku: r.sku },
          update: {
            $set: {
              medicineName: r.medicineName,
              salt: r.salt,
              strength: r.strength,
              form: r.form,
              manufacturer: r.manufacturer,
              packSize: r.packSize,
              unit: r.unit,
              ...(r.categorySlug ? { categorySlug: r.categorySlug } : {}),
              mrpPaise: r.mrpPaise,
              sellingPricePaise: r.sellingPricePaise,
              purchasePricePaise: r.purchasePricePaise,
              status: 'active' as const,
              updatedBy: req.auth!.username,
            },
            $setOnInsert: {
              sku: r.sku,
              inventoryVersion: stagedVersion,
              version: 1,
              createdBy: req.auth!.username,
            },
          },
          upsert: true,
        },
      }));

      if (prodBulkOps.length > 0) {
        await Product.bulkWrite(prodBulkOps, { ordered: false });
      }

      const stagedProds = await Product.find({ inventoryVersion: stagedVersion })
        .select('_id sku')
        .lean();
      const prodIdBySku = new Map(stagedProds.map((p) => [p.sku, p._id]));

      const batchBulkOps = validRows.map((r) => ({
        updateOne: {
          filter: { inventoryVersion: stagedVersion, sku: r.sku, batchNo: r.batchNo },
          update: {
            $set: {
              productId: prodIdBySku.get(r.sku),
              mfgDate: r.mfgDate,
              expiryDate: r.expiryDate,
              quantity: r.quantity,
              status: 'active' as const,
              updatedBy: req.auth!.username,
            },
            $setOnInsert: {
              sku: r.sku,
              batchNo: r.batchNo,
              inventoryVersion: stagedVersion,
              version: 1,
              createdBy: req.auth!.username,
            },
          },
          upsert: true,
        },
      }));

      if (batchBulkOps.length > 0) {
        await Batch.bulkWrite(batchBulkOps, { ordered: false });
      }

      await InventoryRevision.create({
        version: stagedVersion,
        status: 'staged',
        source: 'import',
        totalProducts: stagedProds.length,
        totalBatches: await Batch.countDocuments({ inventoryVersion: stagedVersion }),
        createdBy: req.auth!.username,
      });
    }

    const job = await ImportJob.create({
      filename: req.file.originalname,
      mode,
      status: errors.length > 0 ? 'failed' : 'previewed',
      columnMapping,
      summary: {
        totalRows: parsedData.rows.length,
        inserted,
        changed,
        unchanged,
        rejected: errors.length,
        omittedProductsCount,
      },
      validationErrors: errors.slice(0, 100),
      stagedVersion,
      previousVersion: prevVersion,
      createdBy: req.auth!.username,
    });

    return sendSuccess(res, {
      jobId: job._id.toString(),
      mode,
      status: job.status,
      summary: job.summary,
      errors: job.validationErrors,
      stagedVersion,
      canCommit: errors.length === 0,
    });
  }
);

adminImportsRouter.post('/imports/:id/commit', async (req: AuthenticatedRequest, res) => {
  const job = await ImportJob.findById(req.params.id);
  if (!job) return sendError(res, 404, 'NOT_FOUND', 'Import job not found');

  const idempotencyKey =
    typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : null;

  if (job.status === 'committed') {
    if (idempotencyKey && job.idempotencyKey === idempotencyKey) {
      return sendSuccess(res, {
        jobId: job._id.toString(),
        status: 'committed',
        activeInventoryVersion: job.stagedVersion,
      });
    }
    return sendError(res, 409, 'ALREADY_COMMITTED', 'This import job has already been committed');
  }

  if (job.summary.rejected > 0 || job.status === 'failed') {
    return sendError(
      res,
      400,
      'PARTIAL_IMPORT_BLOCKED',
      'Cannot commit an import with rejected rows. Fix all errors and re-upload.'
    );
  }

  if (job.mode === 'replace' && req.body?.confirmReplace !== true) {
    return sendError(
      res,
      400,
      'CONFIRMATION_REQUIRED',
      'Complete replacement requires explicit confirmation'
    );
  }

  const settings = await ensureStoreSettings();
  const prevVer = settings.activeInventoryVersion;

  await InventoryRevision.updateOne(
    { version: prevVer, status: 'active' },
    { status: 'superseded' }
  );
  await InventoryRevision.updateOne(
    { version: job.stagedVersion },
    { status: 'active', importJobId: job._id, activatedAt: new Date() }
  );

  settings.activeInventoryVersion = job.stagedVersion;
  settings.lastInventoryUpdatedAt = new Date();
  settings.lastPublicDataUpdatedAt = settings.lastInventoryUpdatedAt;
  await settings.save();

  job.status = 'committed';
  job.idempotencyKey = idempotencyKey;
  job.committedBy = req.auth!.username;
  job.committedAt = new Date();
  await job.save();

  await recordAuditEvent({
    action: 'import.committed',
    entityType: 'ImportJob',
    entityId: job._id.toString(),
    summary: `Committed ${job.mode} import (${job.filename}): +${job.summary.inserted} inserted, ${job.summary.changed} changed`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    jobId: job._id.toString(),
    status: 'committed',
    activeInventoryVersion: job.stagedVersion,
  });
});

adminImportsRouter.post('/imports/:id/rollback', async (req: AuthenticatedRequest, res) => {
  const job = await ImportJob.findById(req.params.id);
  if (!job) return sendError(res, 404, 'NOT_FOUND', 'Import job not found');
  if (job.status !== 'committed') {
    return sendError(res, 400, 'CANNOT_ROLLBACK', 'Only committed imports can be rolled back');
  }

  const settings = await ensureStoreSettings();
  if (settings.activeInventoryVersion !== job.stagedVersion) {
    return sendError(
      res,
      409,
      'VERSION_MOVED',
      'Inventory has moved to a newer version since this import'
    );
  }

  await InventoryRevision.updateOne(
    { version: job.stagedVersion },
    { status: 'rolled_back' }
  );
  await InventoryRevision.updateOne(
    { version: job.previousVersion },
    { status: 'active', activatedAt: new Date() }
  );

  settings.activeInventoryVersion = job.previousVersion;
  settings.lastInventoryUpdatedAt = new Date();
  settings.lastPublicDataUpdatedAt = settings.lastInventoryUpdatedAt;
  await settings.save();

  job.status = 'rolled_back';
  job.rolledBackBy = req.auth!.username;
  job.rolledBackAt = new Date();
  await job.save();

  await recordAuditEvent({
    action: 'import.rolled_back',
    entityType: 'ImportJob',
    entityId: job._id.toString(),
    summary: `Rolled back import ${job.filename} from v${job.stagedVersion} to v${job.previousVersion}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    jobId: job._id.toString(),
    status: 'rolled_back',
    activeInventoryVersion: job.previousVersion,
  });
});

adminImportsRouter.get('/imports/template-add', async (_req, res) => {
  const buf = await generateAddMedicinesTemplate();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="add-medicines-template.xlsx"');
  return res.status(200).send(buf);
});

adminImportsRouter.get('/imports/editable-stock', async (_req, res) => {
  const buf = await generateEditableStockWorkbook();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="current-stock-editable.xlsx"');
  return res.status(200).send(buf);
});

adminImportsRouter.get('/imports/export-data', async (req: AuthenticatedRequest, res) => {
  const reportType = typeof req.query.reportType === 'string' ? req.query.reportType : 'all_medicines';
  const formatRaw = typeof req.query.format === 'string' ? req.query.format : 'xlsx';
  const format: 'xlsx' | 'csv' | 'pdf' =
    formatRaw === 'csv' || formatRaw === 'pdf' ? formatRaw : 'xlsx';
  const canViewFinancials = req.auth?.role === 'owner' || req.auth?.role === 'manager';

  const { buffer, contentType, filename } = await generateDataExport({
    reportType,
    format,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    availability: typeof req.query.availability === 'string' ? req.query.availability : undefined,
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
    endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
    canViewFinancials,
  });

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(buffer);
});

adminImportsRouter.get('/imports/template-stock', async (_req, res) => {
  const buf = await generateStockUpdateTemplate();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="stock-update-template.xlsx"');
  return res.status(200).send(buf);
});

adminImportsRouter.post(
  '/imports/bulk-preview',
  uploadImport.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Please choose an Excel or CSV file.');
    }
    if (req.file.size > 10 * 1024 * 1024) {
      return sendError(res, 400, 'FILE_TOO_LARGE', 'Maximum file size is 10 MB.');
    }
    if (isExecutableBuffer(req.file.buffer)) {
      return sendError(res, 400, 'UNSAFE_FILE', 'Executable or invalid file rejected.');
    }
    const lower = req.file.originalname.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      return sendError(res, 400, 'UNSUPPORTED_FORMAT', 'Supported formats: XLSX, CSV.');
    }

    const uploadTypeRaw = req.body?.uploadType;
    const uploadType: UploadType =
      uploadTypeRaw === 'update_stock' || uploadTypeRaw === 'add_and_update'
        ? uploadTypeRaw
        : 'add_new';
    const stockModeRaw = req.body?.stockMode;
    const stockMode: StockMode | null =
      stockModeRaw === 'add' || stockModeRaw === 'set' ? stockModeRaw : null;

    let customMapping: Record<string, string> | undefined;
    if (typeof req.body?.customMapping === 'string' && req.body.customMapping.trim()) {
      try {
        customMapping = JSON.parse(req.body.customMapping);
      } catch {
        return sendError(res, 400, 'INVALID_MAPPING', 'Invalid column mapping format.');
      }
    }

    try {
      const { headers, rows } = await parseRowsFromFile(req.file.buffer, req.file.originalname);
      if (headers.length === 0) {
        return sendError(res, 400, 'MISSING_HEADERS', 'No column headers found in worksheet.');
      }
      if (rows.length === 0) {
        return sendError(res, 400, 'EMPTY_WORKSHEET', 'The uploaded worksheet has no data rows.');
      }

      const preview = await previewBulkImport({
        filename: req.file.originalname,
        fileBuffer: req.file.buffer,
        headers,
        rawRows: rows,
        uploadType,
        stockMode,
        customMapping,
      });

      return sendSuccess(res, { headers, ...preview });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const safeMsg =
        msg.startsWith('Unable to read') ||
        msg.startsWith('Workbook ') ||
        msg.startsWith('XLSX ') ||
        msg.startsWith('Invalid XLSX') ||
        msg.startsWith('Corrupt XLSX') ||
        msg.startsWith('Unsafe path')
          ? msg
          : 'Unable to parse spreadsheet. Please verify the file is a valid .xlsx or .csv.';
      return sendError(res, 400, 'PARSE_ERROR', safeMsg);
    }
  }
);

adminImportsRouter.post('/imports/bulk-confirm', async (req: AuthenticatedRequest, res) => {
  const { filename, fileHash, uploadType, stockMode, rows, idempotencyKey } = req.body || {};
  if (!Array.isArray(rows) || rows.length === 0) {
    return sendError(res, 400, 'NO_ROWS', 'No rows provided to import.');
  }
  const uType: UploadType =
    uploadType === 'update_stock' || uploadType === 'add_and_update' ? uploadType : 'add_new';
  const sMode: StockMode | null =
    stockMode === 'add' || stockMode === 'set' ? stockMode : null;

  if ((uType === 'update_stock' || uType === 'add_and_update') && !sMode) {
    return sendError(
      res,
      400,
      'STOCK_MODE_REQUIRED',
      'Please select Add to Existing Stock or Set Exact Stock before importing.'
    );
  }

  const result = await commitBulkImport({
    filename: typeof filename === 'string' && filename ? filename : 'bulk-upload.xlsx',
    fileHash: typeof fileHash === 'string' ? fileHash : '',
    uploadType: uType,
    stockMode: sMode,
    rows,
    idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : null,
    actorUsername: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, result);
});

adminImportsRouter.post('/imports/:id/undo', async (req: AuthenticatedRequest, res) => {
  if (req.auth?.role !== 'owner') {
    return sendError(res, 403, 'FORBIDDEN', 'Only store owners can undo an import.');
  }
  const result = await undoBulkImport(String(req.params.id), req.auth!.username, getRequestId(req));
  if (!result.ok) {
    return sendError(res, result.status, result.code, result.message);
  }
  return sendSuccess(res, { revertedCount: result.revertedCount });
});

adminImportsRouter.post('/imports/bulk-errors.xlsx', async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Row Errors');
  ws.columns = [
    { header: 'Excel Row', key: 'rowNumber', width: 12 },
    { header: 'Medicine Name', key: 'medicineName', width: 28 },
    { header: 'SKU', key: 'sku', width: 18 },
    { header: 'Batch Number', key: 'batchNo', width: 16 },
    { header: 'Issues', key: 'issues', width: 60 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const r of rows) {
    const msgs = [...(r.errors || []), ...(r.warnings || [])].join('; ');
    if (msgs) {
      ws.addRow({
        rowNumber: r.rowNumber,
        medicineName: r.medicineName || '',
        sku: r.sku || '',
        batchNo: r.batchNo || '',
        issues: msgs,
      });
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="bulk-upload-errors.xlsx"');
  return res.status(200).send(Buffer.from(buf));
});

adminImportsRouter.post(
  '/imports/stock-preview',
  uploadImport.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Please choose an Excel or CSV file.');
    if (isExecutableBuffer(req.file.buffer)) {
      return sendError(res, 400, 'UNSAFE_FILE', 'Executable or invalid file rejected.');
    }
    try {
      const { headers, rows } = await parseRowsFromFile(req.file.buffer, req.file.originalname);
      const preview = await previewEditableStockUpload(rows);
      return sendSuccess(res, {
        filename: req.file.originalname,
        headers,
        ...preview,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const safeMsg =
        msg.startsWith('Unable to read') ||
        msg.startsWith('Workbook ') ||
        msg.startsWith('XLSX ') ||
        msg.startsWith('Invalid XLSX') ||
        msg.startsWith('Corrupt XLSX') ||
        msg.startsWith('Unsafe path')
          ? msg
          : 'Unable to parse spreadsheet. Please verify the file is a valid .xlsx or .csv.';
      return sendError(res, 400, 'PARSE_ERROR', safeMsg);
    }
  }
);

adminImportsRouter.post('/imports/stock-commit', async (req: AuthenticatedRequest, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'stock-update.xlsx';
  const validUpdates = rows.filter((r: { status?: string }) => r.status === 'updated');

  if (validUpdates.length === 0) {
    return sendError(res, 400, 'NO_CHANGES', 'No modified valid rows to save.');
  }

  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const username = req.auth!.username;
  let updatedCount = 0;

  for (const r of validUpdates) {
    const prod = await Product.findOne({ _id: r.productId, inventoryVersion: ver });
    if (!prod) continue;

    if (r.newPricePaise !== prod.sellingPricePaise || r.newMrpPaise !== prod.mrpPaise) {
      await PriceChange.create({
        productId: prod._id,
        sku: prod.sku,
        medicineName: prod.medicineName,
        oldMrpPaise: prod.mrpPaise,
        newMrpPaise: r.newMrpPaise,
        oldSellingPricePaise: prod.sellingPricePaise,
        newSellingPricePaise: r.newPricePaise,
        oldPurchasePricePaise: prod.purchasePricePaise,
        newPurchasePricePaise: prod.purchasePricePaise,
        reason: `Excel stock update (${filename})`,
        changedBy: username,
      });
      prod.mrpPaise = r.newMrpPaise;
      prod.sellingPricePaise = r.newPricePaise;
      prod.version += 1;
      prod.updatedBy = username;
      await prod.save();
    }

    if (r.batchId && typeof r.newQty === 'number') {
      const batch = await Batch.findOne({ _id: r.batchId, productId: prod._id, inventoryVersion: ver });
      if (batch && batch.quantity !== r.newQty) {
        const prevQty = batch.quantity;
        batch.quantity = r.newQty;
        batch.version += 1;
        batch.updatedBy = username;
        await batch.save();
        await StockMovement.create({
          productId: prod._id,
          batchId: batch._id,
          sku: prod.sku,
          batchNo: batch.batchNo,
          delta: r.newQty - prevQty,
          previousQuantity: prevQty,
          newQuantity: r.newQty,
          reason: `Excel stock update (${filename})`,
          referenceType: 'import',
          performedBy: username,
        });
      }
    }
    updatedCount++;
  }

  await touchInventoryTimestamp(username, { reconcileAll: true });
  const job = await ImportJob.create({
    filename,
    mode: 'merge',
    status: 'committed',
    stagedVersion: ver,
    previousVersion: ver,
    summary: {
      totalRows: rows.length,
      inserted: 0,
      changed: updatedCount,
      unchanged: rows.filter((r: { status?: string }) => r.status === 'unchanged').length,
      rejected: rows.filter((r: { status?: string }) => r.status === 'error' || r.status === 'conflict').length,
      omittedProductsCount: 0,
    },
    createdBy: username,
    committedBy: username,
    committedAt: new Date(),
  });

  await recordAuditEvent({
    action: 'import.stock_updated',
    entityType: 'ImportJob',
    entityId: job._id.toString(),
    summary: `Excel stock & price update (${filename}): ${updatedCount} records updated`,
    actor: username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    jobId: job._id.toString(),
    updated: updatedCount,
    unchanged: job.summary.unchanged,
    failed: job.summary.rejected,
  });
});

adminImportsRouter.get('/imports/:id/errors.xlsx', async (req, res) => {
  const job = await ImportJob.findById(req.params.id).lean();
  if (!job) return sendError(res, 404, 'NOT_FOUND', 'Import job not found');

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Import Errors');
  ws.addRow(['Row Number', 'SKU', 'Error Reason']);
  const rowErrors =
    job.validationErrors || (job as unknown as { errors?: IImportRowError[] }).errors || [];
  for (const e of rowErrors) {
    ws.addRow([e.rowNumber, e.sku || '—', e.message]);
  }
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="import-errors-${job._id}.xlsx"`);
  return res.status(200).send(buf);
});
