import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Batch } from '../models/Batch.js';
import { Category } from '../models/Category.js';
import { StockMovement } from '../models/StockMovement.js';
import { ensureStoreSettings } from './store.js';
import { escapeCsvCell } from '../utils/security.js';
import { formatIstDateOnly, formatIstDateTime } from '../utils/date.js';

export async function generateAddMedicinesTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const categories = await Category.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).lean();
  const categoryList = categories.map((c) => c.name).filter(Boolean);

  // Sheet 1: Medicines (empty and ready for data entry)
  const ws = wb.addWorksheet('Medicines', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const columns = [
    { header: 'Medicine Name *', key: 'medicineName', width: 26 },
    { header: 'Generic Name', key: 'genericName', width: 20 },
    { header: 'Salt / Composition *', key: 'salt', width: 28 },
    { header: 'Strength', key: 'strength', width: 14 },
    { header: 'Dosage Form *', key: 'form', width: 16 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Manufacturer *', key: 'manufacturer', width: 22 },
    { header: 'Pack Size *', key: 'packSize', width: 16 },
    { header: 'Unit *', key: 'unit', width: 14 },
    { header: 'Batch Number', key: 'batchNo', width: 16 },
    { header: 'Manufacturing Date', key: 'mfgDate', width: 18 },
    { header: 'Expiry Date', key: 'expiryDate', width: 18 },
    { header: 'Quantity *', key: 'quantity', width: 12 },
    { header: 'MRP *', key: 'mrp', width: 13 },
    { header: 'Selling Price *', key: 'sellingPrice', width: 15 },
    { header: 'Purchase Price', key: 'purchasePrice', width: 15 },
    { header: 'SKU', key: 'sku', width: 18 },
    { header: 'Barcode', key: 'barcode', width: 18 },
  ];

  ws.columns = columns;
  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF007D69' },
    };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  // Preserve leading zeros as text for Batch Number (J), SKU (Q), Barcode (R)
  ws.getColumn('J').numFmt = '@';
  ws.getColumn('Q').numFmt = '@';
  ws.getColumn('R').numFmt = '@';
  ws.getColumn('K').numFmt = 'dd/mm/yyyy';
  ws.getColumn('L').numFmt = 'dd/mm/yyyy';
  ws.getColumn('M').numFmt = '#,##0';
  ws.getColumn('N').numFmt = '₹#,##0.00';
  ws.getColumn('O').numFmt = '₹#,##0.00';
  ws.getColumn('P').numFmt = '₹#,##0.00';

  const catFormula =
    categoryList.length > 0
      ? `"${categoryList.slice(0, 20).map((c) => c.replace(/"/g, '')).join(',')}"`
      : '"Fever & Pain,Vitamins & supplements,Diabetes care,Baby care,First aid,Personal care"';

  for (let r = 2; r <= 300; r++) {
    ws.getCell(`E${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Tablet,Capsule,Syrup,Injection,Drops,Cream,Ointment,Powder,Inhaler,Device,Personal Care,Other"'],
    };
    ws.getCell(`F${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [catFormula],
    };
    ws.getCell(`I${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Strip,Bottle,Box,Tube,Vial,Sachet,Piece,Pack"'],
    };
  }

  // Sheet 2: Examples (5 clearly labelled sample rows - never auto-imported)
  const ex = wb.addWorksheet('Examples', { views: [{ state: 'frozen', ySplit: 1 }] });
  ex.columns = columns;
  const exHeader = ex.getRow(1);
  exHeader.height = 24;
  exHeader.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B3B36' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  });
  ex.addRows([
    {
      medicineName: 'Dolo 650 Tablet',
      genericName: 'Paracetamol',
      salt: 'Paracetamol IP 650 mg',
      strength: '650 mg',
      form: 'Tablet',
      category: categoryList[0] || 'Fever & Pain',
      manufacturer: 'Micro Labs Ltd',
      packSize: '15 tablets',
      unit: 'Strip',
      batchNo: 'DL26A01',
      mfgDate: '10/01/2026',
      expiryDate: '10/01/2028',
      quantity: 50,
      mrp: 34.0,
      sellingPrice: 31.0,
      purchasePrice: 24.5,
      sku: 'MED-DOLO-650',
      barcode: '8901234567890',
    },
    {
      medicineName: 'Benadryl Cough Formula',
      genericName: 'Diphenhydramine',
      salt: 'Diphenhydramine + Ammonium Chloride',
      strength: '150 ml',
      form: 'Syrup',
      category: categoryList[0] || 'Fever & Pain',
      manufacturer: 'Johnson & Johnson',
      packSize: '150 ml bottle',
      unit: 'Bottle',
      batchNo: 'BN2609',
      mfgDate: '15/02/2026',
      expiryDate: '14/02/2028',
      quantity: 20,
      mrp: 138.0,
      sellingPrice: 125.0,
      purchasePrice: 98.0,
      sku: '',
      barcode: '',
    },
    {
      medicineName: 'Pan 40 Tablet',
      genericName: 'Pantoprazole',
      salt: 'Pantoprazole Sodium 40 mg',
      strength: '40 mg',
      form: 'Tablet',
      category: categoryList[0] || 'Fever & Pain',
      manufacturer: 'Alkem Laboratories',
      packSize: '15 tablets',
      unit: 'Strip',
      batchNo: 'PN40-08',
      mfgDate: '01/03/2026',
      expiryDate: '28/02/2029',
      quantity: 35,
      mrp: 155.0,
      sellingPrice: 140.0,
      purchasePrice: 108.0,
      sku: '',
      barcode: '',
    },
    {
      medicineName: 'Accu-Chek Active Strips',
      genericName: 'Blood Glucose Test Strips',
      salt: 'Diagnostic Test Strips',
      strength: '',
      form: 'Device',
      category: 'Diabetes care',
      manufacturer: 'Roche Diabetes Care',
      packSize: '50 strips',
      unit: 'Box',
      batchNo: 'AC50-26',
      mfgDate: '05/01/2026',
      expiryDate: '05/01/2028',
      quantity: 12,
      mrp: 975.0,
      sellingPrice: 890.0,
      purchasePrice: 740.0,
      sku: '',
      barcode: '',
    },
    {
      medicineName: 'Dettol Antiseptic Liquid',
      genericName: 'Chloroxylenol',
      salt: 'Chloroxylenol 4.8% w/v',
      strength: '500 ml',
      form: 'Other',
      category: 'First aid',
      manufacturer: 'Reckitt Benckiser',
      packSize: '500 ml bottle',
      unit: 'Bottle',
      batchNo: 'DT500-1',
      mfgDate: '20/01/2026',
      expiryDate: '20/01/2029',
      quantity: 18,
      mrp: 225.0,
      sellingPrice: 210.0,
      purchasePrice: 165.0,
      sku: '',
      barcode: '',
    },
  ]);

  // Sheet 3: Instructions (English & Hindi)
  const inst = wb.addWorksheet('Instructions');
  inst.columns = [
    { header: 'Topic / विषय', key: 'topic', width: 30 },
    { header: 'English Instructions', key: 'en', width: 60 },
    { header: 'हिन्दी निर्देश', key: 'hi', width: 60 },
  ];
  inst.getRow(1).font = { bold: true };
  inst.addRows([
    {
      topic: 'Where to enter data / डेटा कहाँ भरें',
      en: 'Enter all your medicines in the first sheet ("Medicines"). Do not import the Examples sheet.',
      hi: 'सभी दवाइयों की जानकारी पहली शीट ("Medicines") में भरें। Examples शीट को अपलोड न करें।',
    },
    {
      topic: 'Required fields (*) / अनिवार्य फ़ील्ड',
      en: 'Medicine Name, Salt/Composition, Dosage Form, Manufacturer, Pack Size, Unit, Quantity, MRP, Selling Price.',
      hi: 'दवाई का नाम, सॉल्ट/रचना, डोज़ेज फॉर्म, निर्माता, पैक साइज़, यूनिट, मात्रा, MRP और बिक्री मूल्य।',
    },
    {
      topic: 'Batch & Expiry / बैच और एक्सपायरी',
      en: 'Batch Number and Expiry Date (DD/MM/YYYY) are required whenever Quantity is greater than 0.',
      hi: 'जब मात्रा 0 से अधिक हो, तो बैच नंबर और एक्सपायरी तिथि (DD/MM/YYYY) भरना अनिवार्य है।',
    },
    {
      topic: 'SKU & Barcode',
      en: 'Leave SKU blank to auto-generate a unique SKU. Keep leading zeros as text.',
      hi: 'नई दवाई के लिए SKU खाली छोड़ सकते हैं (सिस्टम अपने आप बना देगा)।',
    },
    {
      topic: 'Prices / मूल्य नियम',
      en: 'Selling Price must never exceed MRP. Purchase Price is optional and kept private.',
      hi: 'बिक्री मूल्य कभी भी MRP से अधिक नहीं होना चाहिए। खरीद मूल्य वैकल्पिक व निजी रहता है।',
    },
  ]);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function generateStockUpdateTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Stock Update', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const columns = [
    { header: 'SKU *', key: 'sku', width: 20 },
    { header: 'Medicine Name (Reference)', key: 'medicineName', width: 28 },
    { header: 'Batch Number *', key: 'batchNo', width: 18 },
    { header: 'Quantity *', key: 'quantity', width: 14 },
    { header: 'MRP', key: 'mrp', width: 14 },
    { header: 'Selling Price', key: 'sellingPrice', width: 16 },
    { header: 'Purchase Price', key: 'purchasePrice', width: 16 },
    { header: 'Expiry Date (DD/MM/YYYY)', key: 'expiryDate', width: 22 },
    { header: 'Manufacturing Date', key: 'mfgDate', width: 20 },
  ];
  ws.columns = columns;
  const headerRow = ws.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF007D69' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  });
  ws.getColumn('A').numFmt = '@';
  ws.getColumn('C').numFmt = '@';
  ws.getColumn('H').numFmt = 'dd/mm/yyyy';
  ws.getColumn('I').numFmt = 'dd/mm/yyyy';

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function generateEditableStockWorkbook(): Promise<Buffer> {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const now = new Date();

  const products = await Product.find({
    inventoryVersion: ver,
    status: 'active',
    isDeleted: { $ne: true },
  })
    .sort({ medicineName: 1 })
    .lean();
  const batches = await Batch.find({
    inventoryVersion: ver,
    status: 'active',
    expiryDate: { $gt: now },
  })
    .sort({ expiryDate: 1 })
    .lean();

  const batchMap = new Map<string, typeof batches>();
  for (const b of batches) {
    const k = b.productId.toString();
    const arr = batchMap.get(k) || [];
    arr.push(b);
    batchMap.set(k, arr);
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Update Stock & Prices', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  ws.columns = [
    { header: 'Product ID', key: 'productId', width: 26 },
    { header: 'Batch ID', key: 'batchId', width: 26 },
    { header: 'SKU', key: 'sku', width: 16 },
    { header: 'Medicine Name', key: 'medicineName', width: 26 },
    { header: 'Pack Size', key: 'packSize', width: 14 },
    { header: 'Batch Number', key: 'batchNo', width: 16 },
    { header: 'Current Quantity', key: 'currentQty', width: 16 },
    { header: 'New Quantity', key: 'newQty', width: 15 },
    { header: 'Current MRP', key: 'currentMrp', width: 14 },
    { header: 'New MRP', key: 'newMrp', width: 14 },
    { header: 'Current Selling Price', key: 'currentSelling', width: 18 },
    { header: 'New Selling Price', key: 'newSelling', width: 18 },
    { header: 'Expiry Date', key: 'expiryDate', width: 14 },
    { header: 'Export Version', key: 'exportVersion', width: 14 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell, colNum) => {
    const isEditable = colNum === 8 || colNum === 10 || colNum === 12;
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isEditable ? 'FF007D69' : 'FF103C36' },
    };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 };
  });

  for (const p of products) {
    const pBatches = batchMap.get(p._id.toString()) || [];
    const mrpStr = Number((p.mrpPaise / 100).toFixed(2));
    const sellStr = Number((p.sellingPricePaise / 100).toFixed(2));

    if (pBatches.length === 0) {
      const row = ws.addRow({
        productId: p._id.toString(),
        batchId: '',
        sku: p.sku,
        medicineName: p.medicineName,
        packSize: p.packSize,
        batchNo: '',
        currentQty: 0,
        newQty: 0,
        currentMrp: mrpStr,
        newMrp: mrpStr,
        currentSelling: sellStr,
        newSelling: sellStr,
        expiryDate: '',
        exportVersion: `${p.version}:0`,
      });
      [8, 10, 12].forEach((c) => {
        row.getCell(c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE5F6F1' },
        };
      });
    } else {
      for (const b of pBatches) {
        const row = ws.addRow({
          productId: p._id.toString(),
          batchId: b._id.toString(),
          sku: p.sku,
          medicineName: p.medicineName,
          packSize: p.packSize,
          batchNo: b.batchNo,
          currentQty: b.quantity,
          newQty: b.quantity,
          currentMrp: mrpStr,
          newMrp: mrpStr,
          currentSelling: sellStr,
          newSelling: sellStr,
          expiryDate: formatIstDateOnly(b.expiryDate),
          exportVersion: `${p.version}:${b.version}`,
        });
        [8, 10, 12].forEach((c) => {
          row.getCell(c).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE5F6F1' },
          };
        });
      }
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function generateDataExport(opts: {
  reportType: string;
  format: 'xlsx' | 'csv' | 'pdf';
  category?: string;
  availability?: string;
  q?: string;
  startDate?: string;
  endDate?: string;
  canViewFinancials: boolean;
}): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;
  const globalThreshold = settings.lowStockThreshold ?? 5;
  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const storeName = settings.storeName || 'Medical Store';
  const dateTag = formatIstDateOnly(now).replace(/\//g, '-');

  if (opts.reportType === 'stock_update_template') {
    const buffer = await generateEditableStockWorkbook();
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `Stock_Update_${dateTag}.xlsx`,
    };
  }

  if (opts.reportType === 'movements') {
    const movMatch: Record<string, unknown> = {};
    if (opts.startDate || opts.endDate) {
      const range: Record<string, Date> = {};
      if (opts.startDate) range.$gte = new Date(opts.startDate);
      if (opts.endDate) {
        const ed = new Date(opts.endDate);
        ed.setUTCHours(23, 59, 59, 999);
        range.$lte = ed;
      }
      movMatch.createdAt = range;
    }
    const moves = await StockMovement.find(movMatch).sort({ createdAt: -1 }).limit(1000).lean();
    const header = ['SKU', 'Batch', 'Previous Qty', 'Delta', 'New Qty', 'Reason', 'Staff', 'Date'];
    const rows = moves.map((m) => [
      m.sku,
      m.batchNo,
      m.previousQuantity,
      m.delta,
      m.newQuantity,
      m.reason,
      m.performedBy,
      formatIstDateTime(m.createdAt),
    ]);
    return buildExportResponse(storeName, 'Stock Movements', header, rows, opts.format, 'stock-movements');
  }

  const prodMatch: Record<string, unknown> = {
    inventoryVersion: ver,
    status: 'active',
    isDeleted: { $ne: true },
  };
  if (opts.category?.trim()) prodMatch.categorySlug = opts.category.trim().toLowerCase();
  if (opts.q?.trim()) {
    const regex = new RegExp(opts.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    prodMatch.$or = [
      { medicineName: regex },
      { salt: regex },
      { sku: regex },
      { manufacturer: regex },
    ];
  }

  const products = await Product.find(prodMatch).sort({ medicineName: 1 }).lean();
  const prodIds = products.map((p) => p._id);
  const batches = await Batch.find({ inventoryVersion: ver, productId: { $in: prodIds } })
    .sort({ expiryDate: 1 })
    .lean();

  const batchMap = new Map<string, typeof batches>();
  for (const b of batches) {
    const k = b.productId.toString();
    const arr = batchMap.get(k) || [];
    arr.push(b);
    batchMap.set(k, arr);
  }

  const header = ['SKU', 'Medicine Name', 'Salt', 'Category', 'Pack Size', 'Available Qty', 'MRP (INR)', 'Selling Price (INR)', 'Status'];
  if (opts.canViewFinancials) header.push('Purchase Price (INR)');

  const rows: (string | number)[][] = [];
  for (const p of products) {
    const pBatches = batchMap.get(p._id.toString()) || [];
    let qty = 0;
    let hasExpired = false;
    let hasExpiring = false;
    for (const b of pBatches) {
      if (b.status === 'active' && b.expiryDate > now) {
        qty += b.quantity;
        if (b.quantity > 0 && b.expiryDate <= soon) hasExpiring = true;
      } else if (b.status === 'active' && b.quantity > 0 && b.expiryDate <= now) {
        hasExpired = true;
      }
    }
    const thresh = typeof p.lowStockThreshold === 'number' ? p.lowStockThreshold : globalThreshold;
    const status = qty <= 0 ? 'Out of stock' : qty <= thresh ? 'Low stock' : 'In stock';

    if (opts.reportType === 'low_stock' && status !== 'Low stock') continue;
    if (opts.reportType === 'out_of_stock' && status !== 'Out of stock') continue;
    if (opts.reportType === 'expired' && !hasExpired) continue;
    if (opts.reportType === 'expiring' && !hasExpiring) continue;
    if ((opts.availability === 'in_stock' || opts.availability === 'in') && qty <= 0) continue;
    if (opts.availability === 'low' && status !== 'Low stock') continue;
    if ((opts.availability === 'out_of_stock' || opts.availability === 'out') && qty > 0) continue;

    const r: (string | number)[] = [
      p.sku,
      p.medicineName,
      p.salt,
      p.categorySlug || '',
      p.packSize,
      qty,
      (p.mrpPaise / 100).toFixed(2),
      (p.sellingPricePaise / 100).toFixed(2),
      status,
    ];
    if (opts.canViewFinancials) r.push((p.purchasePricePaise / 100).toFixed(2));
    rows.push(r);
  }

  const labelMap: Record<string, string> = {
    all_medicines: `Medicines_${dateTag}`,
    current_stock: `Current_Stock_${dateTag}`,
    low_stock: `Low_Stock_${dateTag}`,
    out_of_stock: `Out_Of_Stock_${dateTag}`,
    expiring: `Expiring_Medicines_${dateTag}`,
    expired: `Expired_Batches_${dateTag}`,
    filtered: `Medicines_Filtered_${dateTag}`,
  };

  return buildExportResponse(
    storeName,
    opts.reportType.replace(/_/g, ' ').toUpperCase(),
    header,
    rows,
    opts.format,
    labelMap[opts.reportType] || `Medicines_${dateTag}`
  );
}

async function buildExportResponse(
  storeName: string,
  title: string,
  header: string[],
  rows: (string | number)[][],
  format: 'xlsx' | 'csv' | 'pdf',
  baseName: string
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  if (format === 'csv') {
    const lines = [header.join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
    return {
      buffer: Buffer.from(lines.join('\n'), 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      filename: `${baseName}.csv`,
    };
  }

  if (format === 'pdf') {
    const buf = await new Promise<Buffer>((resolve) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.fontSize(15).fillColor('#103E34').text(storeName);
      doc.fontSize(11).fillColor('#007D69').text(`${title} (${formatIstDateTime(new Date())})`);
      doc.moveDown(0.5);
      for (const r of rows.slice(0, 300)) {
        doc.fontSize(8.5).fillColor('#172B29').text(r.join(' | '));
      }
      doc.end();
    });
    return {
      buffer: buf,
      contentType: 'application/pdf',
      filename: `${baseName}.pdf`,
    };
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 30) || 'Data');
  ws.addRow([`${storeName} — ${title}`]);
  ws.addRow([`Generated: ${formatIstDateTime(new Date())}`]);
  const hRow = ws.addRow(header);
  hRow.font = { bold: true };
  for (const r of rows) ws.addRow(r);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    buffer: buf,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: `${baseName}.xlsx`,
  };
}

export async function previewEditableStockUpload(rows: Record<string, unknown>[]) {
  const settings = await ensureStoreSettings();
  const ver = settings.activeInventoryVersion;

  const productIds = Array.from(
    new Set(
      rows
        .map((r) => String(r['Product ID'] || r['productId'] || '').trim())
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    )
  ).map((id) => new mongoose.Types.ObjectId(id));

  const products = await Product.find({ _id: { $in: productIds }, inventoryVersion: ver }).lean();
  const prodMap = new Map(products.map((p) => [p._id.toString(), p]));

  const batches = await Batch.find({ productId: { $in: productIds }, inventoryVersion: ver }).lean();
  const batchMap = new Map(batches.map((b) => [b._id.toString(), b]));

  const previewRows: {
    rowNumber: number;
    productId: string;
    batchId: string;
    medicineName: string;
    batchNo: string;
    previousQty: number;
    newQty: number | null;
    previousPricePaise: number;
    newPricePaise: number;
    previousMrpPaise: number;
    newMrpPaise: number;
    status: 'updated' | 'unchanged' | 'error' | 'conflict';
    message: string;
  }[] = [];

  let updated = 0;
  let unchanged = 0;
  let errors = 0;
  let conflicts = 0;

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const productId = String(raw['Product ID'] || raw['productId'] || '').trim();
    const batchId = String(raw['Batch ID'] || raw['batchId'] || '').trim();
    const prod = prodMap.get(productId);
    const batch = batchId ? batchMap.get(batchId) : undefined;
    const medName = String(raw['Medicine Name'] || prod?.medicineName || 'Unknown');
    const batchNo = String(raw['Batch Number'] || batch?.batchNo || '—');

    if (!prod) {
      errors++;
      previewRows.push({
        rowNumber,
        productId,
        batchId,
        medicineName: medName,
        batchNo,
        previousQty: 0,
        newQty: null,
        previousPricePaise: 0,
        newPricePaise: 0,
        previousMrpPaise: 0,
        newMrpPaise: 0,
        status: 'error',
        message: 'Medicine not found in active store inventory.',
      });
      return;
    }

    // Export version conflict check
    const expVerRaw = String(raw['Export Version'] || '').trim();
    if (expVerRaw.includes(':')) {
      const [pvStr, bvStr] = expVerRaw.split(':');
      const pv = Number(pvStr);
      const bv = Number(bvStr);
      if ((Number.isFinite(pv) && pv !== prod.version) || (batch && Number.isFinite(bv) && bv !== batch.version)) {
        conflicts++;
        previewRows.push({
          rowNumber,
          productId,
          batchId,
          medicineName: prod.medicineName,
          batchNo,
          previousQty: batch?.quantity ?? 0,
          newQty: batch?.quantity ?? 0,
          previousPricePaise: prod.sellingPricePaise,
          newPricePaise: prod.sellingPricePaise,
          previousMrpPaise: prod.mrpPaise,
          newMrpPaise: prod.mrpPaise,
          status: 'conflict',
          message: 'This stock was updated after the Excel file was downloaded.',
        });
        return;
      }
    }

    const prevQty = batch ? batch.quantity : 0;
    const rawNewQty = String(raw['New Quantity'] ?? '').trim();
    // Blank quantity cell must NOT automatically become zero!
    const parsedNewQty = rawNewQty === '' ? prevQty : Number(rawNewQty);

    if (!Number.isInteger(parsedNewQty) || parsedNewQty < 0) {
      errors++;
      previewRows.push({
        rowNumber,
        productId,
        batchId,
        medicineName: prod.medicineName,
        batchNo,
        previousQty: prevQty,
        newQty: null,
        previousPricePaise: prod.sellingPricePaise,
        newPricePaise: prod.sellingPricePaise,
        previousMrpPaise: prod.mrpPaise,
        newMrpPaise: prod.mrpPaise,
        status: 'error',
        message: 'Quantity cannot be negative or invalid.',
      });
      return;
    }

    const rawNewMrp = String(raw['New MRP'] ?? '').trim();
    const rawNewSell = String(raw['New Selling Price'] ?? '').trim();
    const newMrpPaise = rawNewMrp === '' ? prod.mrpPaise : Math.round(Number(rawNewMrp) * 100);
    const newSellPaise = rawNewSell === '' ? prod.sellingPricePaise : Math.round(Number(rawNewSell) * 100);

    if (!Number.isFinite(newMrpPaise) || newMrpPaise < 0 || !Number.isFinite(newSellPaise) || newSellPaise < 0) {
      errors++;
      previewRows.push({
        rowNumber,
        productId,
        batchId,
        medicineName: prod.medicineName,
        batchNo,
        previousQty: prevQty,
        newQty: parsedNewQty,
        previousPricePaise: prod.sellingPricePaise,
        newPricePaise: prod.sellingPricePaise,
        previousMrpPaise: prod.mrpPaise,
        newMrpPaise: prod.mrpPaise,
        status: 'error',
        message: 'Invalid MRP or Selling Price.',
      });
      return;
    }

    if (newSellPaise > newMrpPaise) {
      errors++;
      previewRows.push({
        rowNumber,
        productId,
        batchId,
        medicineName: prod.medicineName,
        batchNo,
        previousQty: prevQty,
        newQty: parsedNewQty,
        previousPricePaise: prod.sellingPricePaise,
        newPricePaise: newSellPaise,
        previousMrpPaise: prod.mrpPaise,
        newMrpPaise: newMrpPaise,
        status: 'error',
        message: 'Selling price cannot be greater than MRP.',
      });
      return;
    }

    const isModified =
      (batch && parsedNewQty !== prevQty) ||
      newSellPaise !== prod.sellingPricePaise ||
      newMrpPaise !== prod.mrpPaise;

    if (isModified) {
      updated++;
      previewRows.push({
        rowNumber,
        productId,
        batchId,
        medicineName: prod.medicineName,
        batchNo,
        previousQty: prevQty,
        newQty: parsedNewQty,
        previousPricePaise: prod.sellingPricePaise,
        newPricePaise: newSellPaise,
        previousMrpPaise: prod.mrpPaise,
        newMrpPaise: newMrpPaise,
        status: 'updated',
        message: 'Ready to save',
      });
    } else {
      unchanged++;
      previewRows.push({
        rowNumber,
        productId,
        batchId,
        medicineName: prod.medicineName,
        batchNo,
        previousQty: prevQty,
        newQty: parsedNewQty,
        previousPricePaise: prod.sellingPricePaise,
        newPricePaise: newSellPaise,
        previousMrpPaise: prod.mrpPaise,
        newMrpPaise: newMrpPaise,
        status: 'unchanged',
        message: 'No changes',
      });
    }
  });

  return {
    summary: {
      totalRows: rows.length,
      updated,
      unchanged,
      errors,
      conflicts,
    },
    rows: previewRows,
  };
}
