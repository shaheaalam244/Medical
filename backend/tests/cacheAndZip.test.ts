import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';
import { AdminUser } from '../src/models/AdminUser.js';
import { StoreSettings } from '../src/models/StoreSettings.js';
import { Product } from '../src/models/Product.js';
import { Batch } from '../src/models/Batch.js';
import { hashPassword } from '../src/utils/security.js';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { validateXlsxZipBuffer } from '../src/utils/zipGuard.js';
import { invalidatePublicQueryCache, queryPublicMedicines } from '../src/services/inventory.js';
import { touchInventoryTimestamp } from '../src/services/store.js';

function buildMinimalZip(entries: Array<{ name: string; compressedSize: number; uncompressedSize: number }>): Buffer {
  const cds: Buffer[] = [];
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt32LE(e.compressedSize, 20);
    cd.writeUInt32LE(e.uncompressedSize, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    nameBuf.copy(cd, 46);
    cds.push(cd);
  }
  const cdAll = Buffer.concat(cds);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdAll.length, 12);
  eocd.writeUInt32LE(0, 16);
  return Buffer.concat([cdAll, eocd]);
}

describe('ZipGuard & Multi-Process LRU Cache + Precomputed Stock Sync', () => {
  let mongod: MongoMemoryServer;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken = '';

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await Product.init();
    await Batch.init();

    const passwordHash = await hashPassword('CacheTest@12345');
    await AdminUser.create({
      singletonKey: 'SOLE_ADMIN',
      username: 'cache_admin',
      displayName: 'Cache Admin',
      passwordHash,
      role: 'owner',
      isActive: true,
      mustChangePassword: false,
    });

    await StoreSettings.create({
      singletonKey: 'STORE_SINGLETON',
      storeName: 'Cache Test Pharmacy',
      isPublished: true,
      activeInventoryVersion: 1,
      lowStockThreshold: 5,
    });

    app = createApp();
    agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      username: 'cache_admin',
      password: 'CacheTest@12345',
    });
    expect(loginRes.status).toBe(200);
    csrfToken = loginRes.body.data.csrfToken;
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongod.stop();
  });

  it('rejects Zip Slip path traversal, oversized uncompressed payload, and zip bombs', () => {
    const zipSlip = buildMinimalZip([{ name: '../../etc/passwd', compressedSize: 10, uncompressedSize: 20 }]);
    expect(() => validateXlsxZipBuffer(zipSlip)).toThrow(/Unsafe path/);

    const zipBomb = buildMinimalZip([{ name: 'xl/worksheets/sheet1.xml', compressedSize: 100, uncompressedSize: 20 * 1024 * 1024 }]);
    expect(() => validateXlsxZipBuffer(zipBomb)).toThrow(/compression ratio/);

    const tooBig = buildMinimalZip([{ name: 'xl/worksheets/sheet1.xml', compressedSize: 5 * 1024 * 1024, uncompressedSize: 30 * 1024 * 1024 }]);
    expect(() => validateXlsxZipBuffer(tooBig)).toThrow(/decompressed size/);
  });

  it('immediately reflects add, price/stock update, delete, restore, expiry, version, publish, restart, and multi-process cacheEpoch', async () => {
    // 1. Add medicine
    const baseMed = {
      sku: 'CACHE-001',
      medicineName: 'CacheTest Paracetamol',
      salt: 'Paracetamol 500mg',
      strength: '500mg',
      form: 'Tablet',
      manufacturer: 'TestLabs',
      packSize: '10 Tabs',
      unit: 'Strip',
      mrpPaise: 5000,
      sellingPricePaise: 4500,
      isPublished: true,
    };
    const createRes = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send(baseMed);
    expect(createRes.status).toBe(201);
    const medId = createRes.body.data.id;

    // Warm public cache
    let pub = await agent.get('/api/v1/public/medicines?q=CacheTest&sort=available_first');
    expect(pub.status).toBe(200);
    expect(pub.body.data.items).toHaveLength(1);
    expect(pub.body.data.items[0].sellingPricePaise).toBe(4500);
    expect(pub.body.data.items[0].stockStatus).toBe('out_of_stock');

    // 2. Price change -> immediate reflection (no stale 15s cache)
    const updRes = await agent
      .put(`/api/v1/admin/medicines/${medId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ ...baseMed, sellingPricePaise: 4000, priceChangeReason: 'Promo' });
    expect(updRes.status).toBe(200);

    pub = await agent.get('/api/v1/public/medicines?q=CacheTest&sort=available_first');
    expect(pub.body.data.items[0].sellingPricePaise).toBe(4000);

    // 3. Stock addition (batch expiring in 80ms) -> in_stock immediately, then auto-expires without manual update
    const soon = new Date(Date.now() + 80).toISOString();
    const batchRes = await agent
      .post(`/api/v1/admin/medicines/${medId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        batchNo: 'B-EXP-SOON',
        expiryDate: soon,
        quantity: 20,
      });
    expect(batchRes.status).toBe(201);

    pub = await agent.get('/api/v1/public/medicines?q=CacheTest&sort=available_first');
    expect(pub.body.data.items[0].availableQuantity).toBe(20);
    expect(pub.body.data.items[0].stockStatus).toBe('in_stock');

    // Wait for batch expiry without any admin update
    await new Promise((r) => setTimeout(r, 120));
    pub = await agent.get('/api/v1/public/medicines?q=CacheTest&sort=available_first');
    expect(pub.body.data.items[0].availableQuantity).toBe(0);
    expect(pub.body.data.items[0].stockStatus).toBe('out_of_stock');

    // Add long-lived batch
    const future = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    await agent
      .post(`/api/v1/admin/medicines/${medId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({ batchNo: 'B-FUTURE', expiryDate: future, quantity: 15 });

    pub = await agent.get('/api/v1/public/medicines?q=CacheTest&sort=available_first');
    expect(pub.body.data.items[0].availableQuantity).toBe(15);

    // 4. Multi-process simulation: Process A warms cache at epoch T1; Process B writes to DB & bumps epoch T2;
    // Process A queries with new epoch T2 WITHOUT local invalidatePublicQueryCache() and MUST get fresh data.
    const t1 = Date.now();
    const pA1 = await queryPublicMedicines({ inventoryVersion: 1, cacheEpoch: t1, q: 'CacheTest', sort: 'available_first' });
    expect(pA1.items[0].sellingPricePaise).toBe(4000);

    // Simulate Process B updating DB directly and bumping timestamp
    await Product.updateOne({ _id: medId }, { $set: { sellingPricePaise: 3700 } });
    await touchInventoryTimestamp('process_b');
    const settingsAfter = await StoreSettings.findOne({ singletonKey: 'STORE_SINGLETON' }).lean();
    const t2 = settingsAfter!.lastPublicDataUpdatedAt!.getTime();

    const pA2 = await queryPublicMedicines({ inventoryVersion: 1, cacheEpoch: t2, q: 'CacheTest', sort: 'available_first' });
    expect(pA2.items[0].sellingPricePaise).toBe(3700);

    // 5. Server restart simulation (clear in-memory cache)
    invalidatePublicQueryCache();
    pub = await agent.get('/api/v1/public/medicines?q=CacheTest&sort=available_first');
    expect(pub.body.data.items[0].sellingPricePaise).toBe(3700);

    // 6. Product archive/publication change -> hidden immediately
    await agent
      .put(`/api/v1/admin/medicines/${medId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ ...baseMed, sellingPricePaise: 3700, status: 'archived' });
    pub = await agent.get('/api/v1/public/medicines?q=CacheTest');
    expect(pub.body.data.items).toHaveLength(0);

    await agent
      .put(`/api/v1/admin/medicines/${medId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ ...baseMed, sellingPricePaise: 3700, status: 'active' });
    pub = await agent.get('/api/v1/public/medicines?q=CacheTest');
    expect(pub.body.data.items).toHaveLength(1);

    // Product isPublished: false -> hidden immediately
    await Product.updateOne({ _id: medId }, { $set: { isPublished: false } });
    await touchInventoryTimestamp('admin');
    pub = await agent.get('/api/v1/public/medicines?q=CacheTest');
    expect(pub.body.data.items).toHaveLength(0);

    // Re-publish then delete to Recycle Bin -> hidden immediately
    await Product.updateOne({ _id: medId }, { $set: { isPublished: true } });
    await touchInventoryTimestamp('admin');
    const delRes = await agent
      .post(`/api/v1/admin/medicines/${medId}/recycle`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(delRes.status).toBe(200);
    pub = await agent.get('/api/v1/public/medicines?q=CacheTest');
    expect(pub.body.data.items).toHaveLength(0);

    // 7. Inventory version change -> old version items not returned
    const settingsV2 = await queryPublicMedicines({ inventoryVersion: 2, q: 'CacheTest' });
    expect(settingsV2.items).toHaveLength(0);
  });

  it('parses prefixed <x:workbook> XLSX with t="d" ISO dates and supports all three bulk import modes', async () => {
    // Build a synthetic OpenXML-prefixed XLSX (<x:workbook> + t="d" date cells) matching Medicines-Stock-Test.xlsx format
    const buildPrefixedXlsx = (rowsXml: string): Buffer => {
      const files: Array<{ name: string; content: string }> = [
        {
          name: '[Content_Types].xml',
          content:
            '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" /><Default Extension="xml" ContentType="application/xml" /><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" /><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" /></Types>',
        },
        {
          name: '_rels/.rels',
          content:
            '<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/xl/workbook.xml" Id="R1" /></Relationships>',
        },
        {
          name: 'xl/_rels/workbook.xml.rels',
          content:
            '<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet1.xml" Id="Rws1" /></Relationships>',
        },
        {
          name: 'xl/workbook.xml',
          content:
            '<?xml version="1.0" encoding="utf-8"?><x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheets><x:sheet name="Medicines" sheetId="1" state="visible" r:id="Rws1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" /></x:sheets></x:workbook>',
        },
        {
          name: 'xl/worksheets/sheet1.xml',
          content: `<?xml version="1.0" encoding="utf-8"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>${rowsXml}</x:sheetData></x:worksheet>`,
        },
      ];
      const localParts: Buffer[] = [];
      const cdParts: Buffer[] = [];
      let offset = 0;
      for (const f of files) {
        const nameBytes = Buffer.from(f.name, 'utf8');
        const raw = Buffer.from(f.content, 'utf8');
        const data = zlib.deflateRawSync(raw);
        const crc = zlib.crc32(raw) >>> 0;
        const lfh = Buffer.alloc(30 + nameBytes.length);
        lfh.writeUInt32LE(0x04034b50, 0);
        lfh.writeUInt16LE(20, 4);
        lfh.writeUInt16LE(8, 8);
        lfh.writeUInt32LE(crc, 14);
        lfh.writeUInt32LE(data.length, 18);
        lfh.writeUInt32LE(raw.length, 22);
        lfh.writeUInt16LE(nameBytes.length, 26);
        nameBytes.copy(lfh, 30);
        const cdh = Buffer.alloc(46 + nameBytes.length);
        cdh.writeUInt32LE(0x02014b50, 0);
        cdh.writeUInt16LE(20, 4);
        cdh.writeUInt16LE(20, 6);
        cdh.writeUInt16LE(8, 10);
        cdh.writeUInt32LE(crc, 16);
        cdh.writeUInt32LE(data.length, 20);
        cdh.writeUInt32LE(raw.length, 24);
        cdh.writeUInt16LE(nameBytes.length, 28);
        cdh.writeUInt32LE(offset, 42);
        nameBytes.copy(cdh, 46);
        localParts.push(lfh, data);
        cdParts.push(cdh);
        offset += lfh.length + data.length;
      }
      const cdBuf = Buffer.concat(cdParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(files.length, 8);
      eocd.writeUInt16LE(files.length, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...localParts, cdBuf, eocd]);
    };

    const strCell = (ref: string, val: string) =>
      `<x:c r="${ref}" t="inlineStr"><x:is><x:t>${val}</x:t></x:is></x:c>`;
    const numCell = (ref: string, val: number) => `<x:c r="${ref}"><x:v>${val}</x:v></x:c>`;
    const dateCell = (ref: string, iso: string) => `<x:c r="${ref}" t="d"><x:v>${iso}</x:v></x:c>`;

    const addNewXlsx = buildPrefixedXlsx(
      `<x:row r="1">${strCell('A1', 'Medicine Name')}${strCell('B1', 'Salt / Composition')}${strCell('C1', 'Manufacturer')}${strCell('D1', 'Pack Size')}${strCell('E1', 'Batch Number')}${strCell('F1', 'Expiry Date')}${strCell('G1', 'Quantity')}${strCell('H1', 'MRP')}${strCell('I1', 'Selling Price')}${strCell('J1', 'SKU')}</x:row>` +
        `<x:row r="2">${strCell('A2', 'Augmentin 625 Duo')}${strCell('B2', 'Amoxycillin 500mg + Clavulanic Acid 125mg')}${strCell('C2', 'GSK')}${strCell('D2', '10 Tablets')}${strCell('E2', 'B-AUG-01')}${dateCell('F2', '2028-01-31T00:00:00.000Z')}${numCell('G2', 30)}${numCell('H2', 225)}${numCell('I2', 205)}${strCell('J2', 'MED-AUG-625')}</x:row>` +
        `<x:row r="3">${strCell('A3', 'Augmentin 625 Duo')}${strCell('B3', 'Amoxycillin 500mg + Clavulanic Acid 125mg')}${strCell('C3', 'GSK')}${strCell('D3', '10 Tablets')}${strCell('E3', 'B-AUG-01')}${dateCell('F3', '2028-01-31T00:00:00.000Z')}${numCell('G3', 30)}${numCell('H3', 225)}${numCell('I3', 205)}${strCell('J3', 'MED-AUG-625')}</x:row>`
    );

    // 1. Mode A: add_new (also checks duplicate row detection & t="d" expiry date parsing)
    const prevA = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'add_new')
      .attach('file', addNewXlsx, 'prefixed.xlsx');
    expect(prevA.status).toBe(200);
    expect(prevA.body.data.rows[0].expiryDate).toBe('31/01/2028');
    expect(prevA.body.data.rows[0].classification).toBe('new_medicine');
    expect(prevA.body.data.rows[1].classification).toBe('duplicate');

    const confA = await agent
      .post('/api/v1/admin/imports/bulk-confirm')
      .set('X-CSRF-Token', csrfToken)
      .send({
        filename: 'prefixed.xlsx',
        fileHash: prevA.body.data.fileHash,
        uploadType: 'add_new',
        rows: prevA.body.data.rows,
      });
    expect(confA.status).toBe(200);

    // 2. Mode B: update_stock (zero stock, price decrease, blank optional fields, unmatched rejected)
    const updateCsv = Buffer.from(
      'SKU,Batch Number,Quantity,MRP,Selling Price,Purchase Price\n' +
        'MED-AUG-625,B-AUG-01,0,225,195,\n' +
        'UNKNOWN-SKU,B-999,10,100,90,70\n',
      'utf8'
    );
    const prevB = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'update_stock')
      .field('stockMode', 'set')
      .attach('file', updateCsv, 'update.csv');
    expect(prevB.status).toBe(200);
    expect(prevB.body.data.rows[0].newQty).toBe(0);
    expect(prevB.body.data.rows[0].sellingPricePaise).toBe(19500);
    expect(prevB.body.data.rows[1].classification).toBe('error');

    const confB = await agent
      .post('/api/v1/admin/imports/bulk-confirm')
      .set('X-CSRF-Token', csrfToken)
      .send({
        filename: 'update.csv',
        fileHash: prevB.body.data.fileHash,
        uploadType: 'update_stock',
        stockMode: 'set',
        rows: prevB.body.data.rows,
      });
    expect(confB.status).toBe(200);
    expect(confB.body.data.errors).toEqual([]);
    expect(confB.body.data.summary.rejected).toBe(0);
    expect(confB.body.data.summary.changed).toBe(1);

    // Verify public website reflects updated price & zero stock immediately
    invalidatePublicQueryCache();
    const pubAug = await agent.get('/api/v1/public/medicines?q=Augmentin');
    expect(pubAug.body.data.items[0].sellingPricePaise).toBe(19500);
    expect(pubAug.body.data.items[0].stockStatus).toBe('out_of_stock');

    // 3. Mode C: add_and_update (price increase + new medicine)
    const addUpdateCsv = Buffer.from(
      'Medicine Name,Salt / Composition,Manufacturer,Pack Size,Batch Number,Expiry Date,Quantity,MRP,Selling Price,SKU\n' +
        'Augmentin 625 Duo,Amoxycillin 500mg + Clavulanic Acid 125mg,GSK,10 Tablets,B-AUG-01,31/01/2028,15,240,215,MED-AUG-625\n' +
        'Azithral 500,Azithromycin 500mg,Alembic,5 Tablets,B-AZI-01,29/02/2028,25,132,120,MED-AZI-500\n',
      'utf8'
    );
    const prevC = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'add_and_update')
      .field('stockMode', 'add')
      .attach('file', addUpdateCsv, 'add-update.csv');
    expect(prevC.status).toBe(200);
    expect(prevC.body.data.rows[0].newQty).toBe(15);
    expect(prevC.body.data.rows[1].classification).toBe('new_medicine');

    const confC = await agent
      .post('/api/v1/admin/imports/bulk-confirm')
      .set('X-CSRF-Token', csrfToken)
      .send({
        filename: 'add-update.csv',
        fileHash: prevC.body.data.fileHash,
        uploadType: 'add_and_update',
        stockMode: 'add',
        rows: prevC.body.data.rows,
      });
    expect(confC.status).toBe(200);

    // 4. Invalid XLSX never exposes raw JS TypeError
    const badRes = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'add_new')
      .attach('file', Buffer.from('PK\x03\x04not-a-valid-zip'), 'corrupt.xlsx');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.message).not.toMatch(/TypeError|Cannot read properties/);

    // 5. Supplied Medicines-Stock-Test.xlsx parses cleanly if present on disk
    const testXlsxPath = '/Users/shaheaalam244/Downloads/Medicines-Stock-Test.xlsx';
    if (fs.existsSync(testXlsxPath)) {
      const realRes = await agent
        .post('/api/v1/admin/imports/bulk-preview')
        .set('X-CSRF-Token', csrfToken)
        .field('uploadType', 'add_new')
        .attach('file', fs.readFileSync(testXlsxPath), 'Medicines-Stock-Test.xlsx');
      expect(realRes.status).toBe(200);
      expect(realRes.body.data.rows.length).toBeGreaterThan(0);
      expect(realRes.body.data.rows[0].expiryDate).toMatch(/2028$/);
    }
  });
});
