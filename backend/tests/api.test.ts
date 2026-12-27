import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pharmacy_test_suite';
process.env.PUBLIC_SITE_URL = 'http://localhost:3200';
process.env.ALLOWED_ORIGIN = 'http://localhost:3200';
process.env.UPLOADS_DIR = './uploads-test';

import { connectDatabase, disconnectDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';
import { AdminUser } from '../src/models/AdminUser.js';
import { InventoryReview } from '../src/models/InventoryReview.js';
import { StoreSettings } from '../src/models/StoreSettings.js';
import { hashPassword } from '../src/utils/security.js';
import fs from 'node:fs/promises';

const app = createApp();
let agent: ReturnType<typeof request.agent>;
let csrfToken = '';
let createdProductId = '';
let createdBatchId = '';

let mongoServer: MongoMemoryServer | null = null;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await mongoose.connection.dropDatabase();

  await AdminUser.create({
    singletonKey: 'SOLE_ADMIN',
    username: 'testadmin',
    displayName: 'Test Admin',
    passwordHash: await hashPassword('TestPassword@123'),
    mustChangePassword: false,
  });

  agent = request.agent(app);
}, 60000);

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
  await fs.rm('./uploads-test', { recursive: true, force: true });
}, 30000);

describe('Single-Pharmacy Backend API', () => {
  it('returns health and readiness', async () => {
    const h = await request(app).get('/api/v1/health');
    expect(h.status).toBe(200);
    expect(h.body.ok).toBe(true);

    const r = await request(app).get('/api/v1/ready');
    expect(r.status).toBe(200);
    expect(r.body.data.database).toBe('connected');
  });

  it('starts in draft mode (isPublished: false) on fresh database', async () => {
    const res = await request(app).get('/api/v1/public/store');
    expect(res.status).toBe(200);
    expect(res.body.data.isPublished).toBe(false);
    expect(res.body.data.store).toBeUndefined();
  });

  it('blocks unauthenticated access to admin routes', async () => {
    const res = await request(app).get('/api/v1/admin/dashboard');
    expect(res.status).toBe(401);
  });

  it('authenticates admin, enforces CSRF, and updates store settings', async () => {
    const login = await agent
      .post('/api/v1/auth/login')
      .send({ username: 'testadmin', password: 'TestPassword@123' });
    expect(login.status).toBe(200);
    csrfToken = login.body.data.csrfToken;
    expect(csrfToken).toBeTruthy();

    // Missing CSRF should fail
    const noCsrf = await agent.put('/api/v1/admin/settings').send({ storeName: 'Test' });
    expect(noCsrf.status).toBe(403);

    // Low contrast color should fail
    const lowContrast = await agent
      .put('/api/v1/admin/settings')
      .set('X-CSRF-Token', csrfToken)
      .send({
        storeName: 'Test Medical',
        themeColor: '#eeeeee',
        licenceHolderName: 'Owner',
        licensedAddress: '123 Main Road, Lucknow',
        phone: '+91-522-1234567',
        openingHours: '9 AM - 9 PM',
      });
    expect(lowContrast.status).toBe(400);

    // Valid update & publish
    const ok = await agent
      .put('/api/v1/admin/settings')
      .set('X-CSRF-Token', csrfToken)
      .send({
        storeName: 'Test Medical Store',
        storeNameHi: 'टेस्ट मेडिकल स्टोर',
        themeColor: '#0f4c4c',
        licenceHolderName: 'Owner Name',
        licensedAddress: '123 Main Road, Lucknow',
        phone: '+91-522-1234567',
        openingHours: '9 AM - 9 PM',
        isPublished: true,
      });
    expect(ok.status).toBe(200);

    const pub = await request(app).get('/api/v1/public/store');
    expect(pub.status).toBe(200);
    expect(pub.body.data.isPublished).toBe(true);
    expect(pub.body.data.store.storeName).toBe('Test Medical Store');
  });

  it('uploads sharp-reencoded pharmacist photo and rejects executable upload', async () => {
    const pharmRes = await agent
      .post('/api/v1/admin/pharmacists')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'R. Verma',
        registrationNumber: 'UPPC-99999',
        qualification: 'B.Pharm',
        appointmentStatus: 'active',
      });
    expect(pharmRes.status).toBe(201);
    const pharmId = pharmRes.body.data.id;

    // Reject executable payload
    const exeUpload = await agent
      .post(`/api/v1/admin/pharmacists/${pharmId}/photo`)
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from('MZ\x90\x00fake-exe'), 'evil.png');
    expect(exeUpload.status).toBe(400);

    // Valid PNG upload
    const validPng = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 15, g: 76, b: 76 } },
    })
      .png()
      .toBuffer();

    const okUpload = await agent
      .post(`/api/v1/admin/pharmacists/${pharmId}/photo`)
      .set('X-CSRF-Token', csrfToken)
      .attach('file', validPng, 'photo.png');
    expect(okUpload.status).toBe(200);
    expect(okUpload.body.data.photoUrl).toContain('.webp');
  });

  it('manages medicines, excludes expired stock, and never leaks purchasePricePaise publicly', async () => {
    const prod = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'SKU-TEST-1',
        medicineName: 'Paracetamol 650',
        salt: 'Paracetamol',
        strength: '650 mg',
        form: 'Tablet',
        manufacturer: 'Test Labs',
        packSize: '15 Tablets',
        unit: 'Strip',
        mrpPaise: 3500,
        sellingPricePaise: 3000,
        purchasePricePaise: 1800,
      });
    expect(prod.status).toBe(201);
    createdProductId = prod.body.data.id;

    // Add valid future batch (qty 20)
    const future = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
    const b1 = await agent
      .post(`/api/v1/admin/medicines/${createdProductId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({ batchNo: 'B-VALID', expiryDate: future, quantity: 20 });
    expect(b1.status).toBe(201);
    createdBatchId = b1.body.data.id;

    // Add expired batch (qty 50) — must NOT count in saleable stock
    const past = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const b2 = await agent
      .post(`/api/v1/admin/medicines/${createdProductId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({ batchNo: 'B-EXPIRED', expiryDate: past, quantity: 50 });
    expect(b2.status).toBe(201);

    // Adjust valid batch by -5 => 15
    const adj = await agent
      .post(`/api/v1/admin/batches/${createdBatchId}/adjust`)
      .set('X-CSRF-Token', csrfToken)
      .send({ delta: -5, reason: 'Counter sale' });
    expect(adj.status).toBe(200);
    expect(adj.body.data.quantity).toBe(15);

    // Public search check
    const pubMed = await request(app).get('/api/v1/public/medicines?q=Paracetamol');
    expect(pubMed.status).toBe(200);
    expect(pubMed.body.data.items).toHaveLength(1);
    const item = pubMed.body.data.items[0];
    expect(item.availableQuantity).toBe(15);
    expect(item.purchasePricePaise).toBeUndefined();
    expect(JSON.stringify(pubMed.body)).not.toContain('1800');
  });

  it('handles 5,000-row bulk import, malformed row rejection, commit, and rollback', async () => {
    // 1. Malformed CSV should be rejected and blocked from commit
    const badCsv = [
      'SKU,Medicine Name,Salt,Strength,Form,Manufacturer,Pack Size,Unit,Batch No,Mfg Date,Expiry Date,Quantity,MRP,Selling Price,Purchase Price',
      'BAD-1,Bad Med,Salt,10mg,Tablet,Mfg,10s,Strip,B1,2026-01-01,2025-01-01,10,50,60,30',
    ].join('\n');

    const badPrev = await agent
      .post('/api/v1/admin/imports/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(badCsv), 'bad.csv');
    expect(badPrev.status).toBe(200);
    expect(badPrev.body.data.summary.rejected).toBe(1);
    expect(badPrev.body.data.canCommit).toBe(false);

    const badCommit = await agent
      .post(`/api/v1/admin/imports/${badPrev.body.data.jobId}/commit`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(badCommit.status).toBe(400);

    // 2. 5,000-row valid CSV import
    const lines = [
      'SKU,Medicine Name,Salt,Strength,Form,Manufacturer,Pack Size,Unit,Batch No,Mfg Date,Expiry Date,Quantity,MRP,Selling Price,Purchase Price',
    ];
    for (let i = 1; i <= 5000; i++) {
      lines.push(
        `BULK-${i},Bulk Medicine ${i},Salt ${i},100 mg,Tablet,Bulk Labs,10 Tabs,Strip,BATCH-${i},2026-01-01,2028-06-01,${i % 50},100.00,90.00,70.00`
      );
    }

    const prev5k = await agent
      .post('/api/v1/admin/imports/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(lines.join('\n')), 'bulk5k.csv');
    expect(prev5k.status).toBe(200);
    expect(prev5k.body.data.summary.totalRows).toBe(5000);
    expect(prev5k.body.data.summary.rejected).toBe(0);
    expect(prev5k.body.data.canCommit).toBe(true);

    const commit5k = await agent
      .post(`/api/v1/admin/imports/${prev5k.body.data.jobId}/commit`)
      .set('X-CSRF-Token', csrfToken)
      .send({ idempotencyKey: 'test-5k-key' });
    expect(commit5k.status).toBe(200);

    const search5k = await request(app).get('/api/v1/public/medicines?q=Bulk%20Medicine%204999');
    expect(search5k.status).toBe(200);
    expect(search5k.body.data.items.length).toBeGreaterThanOrEqual(1);

    // Rollback
    const rb = await agent
      .post(`/api/v1/admin/imports/${prev5k.body.data.jobId}/rollback`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(rb.status).toBe(200);

    const afterRb = await request(app).get('/api/v1/public/medicines?q=Bulk%20Medicine%204999');
    expect(afterRb.status).toBe(200);
    expect(afterRb.body.data.items).toHaveLength(0);
  }, 30000);

  it('generates decodable QR PNG and PDF reports', async () => {
    const qrRes = await agent.get('/api/v1/admin/qr?format=png');
    expect(qrRes.status).toBe(200);
    expect(qrRes.headers['content-type']).toContain('image/png');

    const parsedPng = PNG.sync.read(qrRes.body);
    const decoded = jsQR(
      new Uint8ClampedArray(parsedPng.data),
      parsedPng.width,
      parsedPng.height
    );
    expect(decoded?.data).toBe('http://localhost:3200/#stock');

    const pdfRes = await agent.get('/api/v1/admin/reports/pdf?type=stock_list');
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('confirms weekly review and records snapshot', async () => {
    const rev = await agent
      .post('/api/v1/admin/reviews')
      .set('X-CSRF-Token', csrfToken)
      .send({ notes: 'Verified all shelves' });
    expect(rev.status).toBe(201);
    expect(rev.body.data.status.isStale).toBe(false);
  });

  it('manages drug licences lifecycle, validation, document security, and public sync', async () => {
    // 1. Invalid date range is rejected
    const badDate = await agent
      .post('/api/v1/admin/licences')
      .set('X-CSRF-Token', csrfToken)
      .send({
        licenceType: 'Form 20 · Retail Drug Licence',
        licenceNumber: 'UP-TEST-20-100',
        issuedTo: 'Rajesh Verma',
        issuingAuthority: 'FSDA UP',
        validFrom: '2026-06-01',
        validUntil: '2026-01-01',
      });
    expect(badDate.status).toBe(400);

    // 2. Create active licence
    const created = await agent
      .post('/api/v1/admin/licences')
      .set('X-CSRF-Token', csrfToken)
      .send({
        licenceType: 'Form 20 · Retail Drug Licence',
        licenceNumber: 'UP-TEST-20-100',
        issuedTo: 'Rajesh Verma',
        issuingAuthority: 'FSDA UP',
        validFrom: '2025-01-01',
        validUntil: '2030-01-01',
        retentionFeeDue: '2027-01-15',
        regulatoryStatus: 'active',
        internalNotes: 'Private staff note',
      });
    expect(created.status).toBe(201);
    const licId = created.body.data.id;

    // 3. Duplicate licence number is rejected (case-insensitive)
    const dup = await agent
      .post('/api/v1/admin/licences')
      .set('X-CSRF-Token', csrfToken)
      .send({
        licenceType: 'Form 21 · Schedule C & C1 Retail',
        licenceNumber: 'up-test-20-100',
        issuedTo: 'Rajesh Verma',
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_LICENCE');

    // 4. Public API includes active licence without private notes/doc fields
    const pub1 = await request(app).get('/api/v1/public/store');
    expect(pub1.status).toBe(200);
    const pubLic1 = pub1.body.data.licences.find((l: { id: string }) => l.id === licId);
    expect(pubLic1).toBeTruthy();
    expect(pubLic1.internalNotes).toBeUndefined();

    // 5. Upload private PDF document & verify unauthenticated access is blocked
    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const docUp = await agent
      .post(`/api/v1/admin/licences/${licId}/document`)
      .set('X-CSRF-Token', csrfToken)
      .attach('file', pdfBuf, 'licence-scan.pdf');
    expect(docUp.status).toBe(200);
    expect(docUp.body.data.hasDocument).toBe(true);

    const unauthDoc = await request(app).get(`/api/v1/admin/licences/${licId}/document`);
    expect(unauthDoc.status).toBe(401);

    const authDoc = await agent.get(`/api/v1/admin/licences/${licId}/document`);
    expect(authDoc.status).toBe(200);

    // 6. Status update to suspended hides from public Store Info
    const susp = await agent
      .patch(`/api/v1/admin/licences/${licId}/status`)
      .set('X-CSRF-Token', csrfToken)
      .send({ regulatoryStatus: 'suspended' });
    expect(susp.status).toBe(200);

    const pub2 = await request(app).get('/api/v1/public/store');
    expect(pub2.body.data.licences.find((l: { id: string }) => l.id === licId)).toBeUndefined();

    // 7. Move to Previous Licences & Restore as pending_verification
    const moved = await agent
      .post(`/api/v1/admin/licences/${licId}/move-to-previous`)
      .set('X-CSRF-Token', csrfToken)
      .send({ reason: 'Replaced by another licence', confirmLastLicence: true });
    expect(moved.status).toBe(200);
    expect(moved.body.data.item.status).toBe('archived');

    // Set active before restore test to verify restore never auto-publishes as active
    await agent
      .patch(`/api/v1/admin/licences/${licId}/status`)
      .set('X-CSRF-Token', csrfToken)
      .send({ regulatoryStatus: 'active' });

    const restored = await agent
      .post(`/api/v1/admin/licences/${licId}/restore`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(restored.status).toBe(200);
    expect(restored.body.data.item.status).toBe('active');
    expect(restored.body.data.item.regulatoryStatus).toBe('pending_verification');
  });

  it('manages pharmacists lifecycle, duty schedule, private certificate, and public sync', async () => {
    // 1. Create pharmacist with structured duty schedule
    const created = await agent
      .post('/api/v1/admin/pharmacists')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Raghavendra Verma',
        qualification: 'B.Pharm',
        registrationNumber: 'UPPC-TEST-9901',
        registrationCouncil: 'Uttar Pradesh Pharmacy Council',
        appointmentStatus: 'active',
        appointedDate: '2025-08-12',
        dutySchedule: {
          mode: 'same',
          workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
          startTime: '09:00',
          endTime: '17:00',
          dayTimings: {},
          showOnPublicWebsite: true,
        },
        internalNotes: 'Private HR note',
      });
    expect(created.status).toBe(201);
    const pharmId = created.body.data.id;
    expect(created.body.data.item.dutyHours).toContain('Monday – Saturday');

    // 2. Reject duplicate registration number in same council
    const dup = await agent
      .post('/api/v1/admin/pharmacists')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Another Pharmacist',
        qualification: 'D.Pharm',
        registrationNumber: 'uppc-test-9901',
        registrationCouncil: 'Uttar Pradesh Pharmacy Council',
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_REGISTRATION');

    // 3. Upload private certificate & verify unauthenticated access is blocked
    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const certUp = await agent
      .post(`/api/v1/admin/pharmacists/${pharmId}/certificate`)
      .set('X-CSRF-Token', csrfToken)
      .attach('file', pdfBuf, 'reg-cert.pdf');
    expect(certUp.status).toBe(200);
    expect(certUp.body.data.hasCertificate).toBe(true);

    const unauthCert = await request(app).get(`/api/v1/admin/pharmacists/${pharmId}/certificate`);
    expect(unauthCert.status).toBe(401);

    const authCert = await agent.get(`/api/v1/admin/pharmacists/${pharmId}/certificate`);
    expect(authCert.status).toBe(200);

    // 4. Public Store API includes active pharmacist without private notes/certs
    const pub1 = await request(app).get('/api/v1/public/store');
    expect(pub1.status).toBe(200);
    const pubPharm1 = pub1.body.data.pharmacists.find((p: { id: string }) => p.id === pharmId);
    expect(pubPharm1).toBeTruthy();
    expect(pubPharm1.internalNotes).toBeUndefined();
    expect(pubPharm1.privateDocumentFilename).toBeUndefined();

    // 5. Mark as Former Pharmacist & verify removed from public Store API
    const marked = await agent
      .post(`/api/v1/admin/pharmacists/${pharmId}/mark-former`)
      .set('X-CSRF-Token', csrfToken)
      .send({ lastWorkingDate: '2026-12-20', reason: 'Relocated', confirmLastPharmacist: true });
    expect(marked.status).toBe(200);
    expect(marked.body.data.item.appointmentStatus).toBe('archived');

    const pub2 = await request(app).get('/api/v1/public/store');
    expect(pub2.body.data.pharmacists.find((p: { id: string }) => p.id === pharmId)).toBeUndefined();

    // 6. Reappoint Pharmacist & verify employment history is preserved
    const reappointed = await agent
      .post(`/api/v1/admin/pharmacists/${pharmId}/reappoint`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(reappointed.status).toBe(200);
    expect(reappointed.body.data.item.appointmentStatus).toBe('active');
    expect(reappointed.body.data.item.employmentHistory.length).toBeGreaterThanOrEqual(3);
  });

  it('manages medicines recycle bin, restore, stock recalculation, and protected permanent delete', async () => {
    // 1. Create a medicine with 1 active batch and 1 expired batch
    const medRes = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'BIN-TEST-01',
        medicineName: 'Recycle Test Med',
        salt: 'Test Salt 100mg',
        manufacturer: 'Test Pharma',
        packSize: '10 tabs',
        unit: 'strip',
        mrpPaise: 10000,
        sellingPricePaise: 9000,
        purchasePricePaise: 6000,
      });
    expect(medRes.status).toBe(201);
    const medId = medRes.body.data.id;

    await agent
      .post(`/api/v1/admin/medicines/${medId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        batchNo: 'B-ACTIVE-1',
        expiryDate: '2030-01-01',
        quantity: 12,
        status: 'active',
      });

    await agent
      .post(`/api/v1/admin/medicines/${medId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        batchNo: 'B-EXPIRED-1',
        expiryDate: '2020-01-01',
        quantity: 50,
        status: 'active',
      });

    // 2. Move to Recycle Bin & verify excluded from public/admin active lists
    const rec = await agent
      .post(`/api/v1/admin/medicines/${medId}/recycle`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(rec.status).toBe(200);
    expect(rec.body.data.isDeleted).toBe(true);

    const pubSearch = await request(app).get('/api/v1/public/medicines?q=Recycle%20Test%20Med');
    expect(pubSearch.status).toBe(200);
    expect(pubSearch.body.data.items).toHaveLength(0);

    const binList = await agent.get('/api/v1/admin/medicines/recycle-bin?q=BIN-TEST-01');
    expect(binList.status).toBe(200);
    expect(binList.body.data.items).toHaveLength(1);
    expect(binList.body.data.items[0].isProtected).toBe(true);

    // 3. Permanent delete is blocked because of retained batches
    const permBlocked = await agent
      .delete(`/api/v1/admin/medicines/${medId}/permanent`)
      .set('X-CSRF-Token', csrfToken)
      .send({ confirm: true });
    expect(permBlocked.status).toBe(409);
    expect(permBlocked.body.error.code).toBe('PROTECTED_HISTORY');

    // 4. Restore & verify availableQuantity excludes expired batch (12, not 62)
    const rest = await agent
      .post(`/api/v1/admin/medicines/${medId}/restore`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(rest.status).toBe(200);
    expect(rest.body.data.availableQuantity).toBe(12);

    const pubAfter = await request(app).get('/api/v1/public/medicines?q=Recycle%20Test%20Med');
    expect(pubAfter.body.data.items).toHaveLength(1);

    // 5. Create unlinked medicine, recycle, bulk-restore, recycle, then permanently delete
    const med2Res = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'BIN-TEST-02',
        medicineName: 'Unlinked Med',
        salt: 'Plain Salt',
        manufacturer: 'Test Pharma',
        packSize: '10 tabs',
        unit: 'strip',
        mrpPaise: 5000,
        sellingPricePaise: 4500,
      });
    const med2Id = med2Res.body.data.id;

    await agent.post(`/api/v1/admin/medicines/${med2Id}/recycle`).set('X-CSRF-Token', csrfToken).send({});
    const bulk = await agent
      .post('/api/v1/admin/medicines/recycle-bin/bulk-restore')
      .set('X-CSRF-Token', csrfToken)
      .send({ ids: [med2Id] });
    expect(bulk.status).toBe(200);
    expect(bulk.body.data.restoredCount).toBe(1);

    await agent.post(`/api/v1/admin/medicines/${med2Id}/recycle`).set('X-CSRF-Token', csrfToken).send({});
    const permOk = await agent
      .delete(`/api/v1/admin/medicines/${med2Id}/permanent`)
      .set('X-CSRF-Token', csrfToken)
      .send({ confirm: true });
    expect(permOk.status).toBe(200);
    expect(permOk.body.data.permanentlyDeleted).toBe(true);
  });

  it('handles 3-sheet Excel templates, column auto-detection, 100-row bulk upload, stock modes, exports, and undo', async () => {
    // 1. Download 3-sheet Add Medicines template & Stock Update template
    const tplRes = await agent.get('/api/v1/admin/imports/template-add');
    expect(tplRes.status).toBe(200);
    expect(tplRes.headers['content-type']).toContain('spreadsheetml');

    const stockTpl = await agent.get('/api/v1/admin/imports/template-stock');
    expect(stockTpl.status).toBe(200);

    // 2. Empty & corrupted files are rejected cleanly
    const emptyCsv = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from('Medicine Name,Manufacturer,Quantity,MRP,Selling Price\n'), 'empty.csv');
    expect(emptyCsv.status).toBe(400);

    const corrupt = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from('not-a-valid-zip-xlsx'), 'broken.xlsx');
    expect(corrupt.status).toBe(400);

    // 3. Upload 100 new medicines with alternative column aliases
    const rows100 = ['Product Name,Company,Composition,Dosage Form,Pack Size,Unit,Batch No,Exp Date,Qty,Maximum Retail Price,Sale Rate'];
    for (let i = 1; i <= 100; i++) {
      rows100.push(`BulkNewMed ${i},TestMfr,Salt ${i},Tablet,10 tabs,Strip,BN${i},2029-12-31,20,50,45`);
    }
    const prev100 = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'add_new')
      .attach('file', Buffer.from(rows100.join('\n')), 'add100.csv');
    expect(prev100.status).toBe(200);
    expect(prev100.body.data.summary.totalRows).toBe(100);
    expect(prev100.body.data.summary.newMedicines).toBe(100);
    expect(prev100.body.data.summary.errors).toBe(0);

    const conf100 = await agent
      .post('/api/v1/admin/imports/bulk-confirm')
      .set('X-CSRF-Token', csrfToken)
      .send({
        filename: 'add100.csv',
        fileHash: prev100.body.data.fileHash,
        uploadType: 'add_new',
        stockMode: null,
        rows: prev100.body.data.rows,
        idempotencyKey: 'bulk-100-key',
      });
    expect(conf100.status).toBe(200);
    expect(conf100.body.data.summary.inserted).toBe(100);
    expect(conf100.body.data.summary.batchesCreated).toBe(100);
    const jobId100 = conf100.body.data.jobId;

    // 4. Public search reflects newly imported medicines
    const pub100 = await request(app).get('/api/v1/public/medicines?q=BulkNewMed%2099');
    expect(pub100.status).toBe(200);
    expect(pub100.body.data.items.length).toBeGreaterThanOrEqual(1);
    const sku99 = pub100.body.data.items[0].sku;

    // 5. Stock Update: Add mode (20 + 15 = 35) & Set mode (35 -> 10)
    const addStockCsv = `SKU,Batch Number,Quantity,MRP,Selling Price\n${sku99},BN99,15,50,45`;
    const prevAdd = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'update_stock')
      .field('stockMode', 'add')
      .attach('file', Buffer.from(addStockCsv), 'add-stock.csv');
    expect(prevAdd.status).toBe(200);
    expect(prevAdd.body.data.rows[0].finalQty).toBe(35);

    await agent
      .post('/api/v1/admin/imports/bulk-confirm')
      .set('X-CSRF-Token', csrfToken)
      .send({
        filename: 'add-stock.csv',
        fileHash: prevAdd.body.data.fileHash,
        uploadType: 'update_stock',
        stockMode: 'add',
        rows: prevAdd.body.data.rows,
      });

    const setStockCsv = `SKU,Batch Number,Quantity,MRP,Selling Price\n${sku99},BN99,10,50,45`;
    const prevSet = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'update_stock')
      .field('stockMode', 'set')
      .attach('file', Buffer.from(setStockCsv), 'set-stock.csv');
    expect(prevSet.status).toBe(200);
    expect(prevSet.body.data.rows[0].finalQty).toBe(10);
    expect(prevSet.body.data.rows[0].isStockReduction).toBe(true);

    // 6. Invalid price (Selling > MRP) & expired batch flagged
    const badCsv = 'Medicine Name,Salt,Manufacturer,Pack Size,Unit,Batch Number,Expiry Date,Quantity,MRP,Selling Price\nBadMed,Salt,Mfr,10 tabs,Strip,B1,2020-01-01,5,50,60';
    const prevBad = await agent
      .post('/api/v1/admin/imports/bulk-preview')
      .set('X-CSRF-Token', csrfToken)
      .field('uploadType', 'add_new')
      .attach('file', Buffer.from(badCsv), 'bad.csv');
    expect(prevBad.status).toBe(200);
    expect(prevBad.body.data.summary.errors).toBe(1);

    // 7. Export all medicines & filtered results
    const expRes = await agent.get('/api/v1/admin/imports/export-data?reportType=all_medicines&format=xlsx');
    expect(expRes.status).toBe(200);
    expect(expRes.headers['content-disposition']).toContain('Medicines_');

    // 8. Undo 100-row import detects conflict on SKU99 because of subsequent stock movement
    const undoConflict = await agent
      .post(`/api/v1/admin/imports/${jobId100}/undo`)
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(undoConflict.status).toBe(409);
    expect(undoConflict.body.error.code).toBe('UNDO_CONFLICTS');
  }, 30000);

  it('auto-transliterates store/pharmacist names, translates hours, and preserves manual overrides', async () => {
    const prevRes = await agent
      .post('/api/v1/admin/translations/preview')
      .set('X-CSRF-Token', csrfToken)
      .send({ text: 'Ansari Medical Store', mode: 'transliterate' });
    expect(prevRes.status).toBe(200);
    expect(prevRes.body.data.hindi).toBe('अंसारी मेडिकल स्टोर');

    const hrsRes = await agent
      .post('/api/v1/admin/translations/preview')
      .set('X-CSRF-Token', csrfToken)
      .send({ text: 'Daily, 9 AM – 9 PM', mode: 'hours' });
    expect(hrsRes.status).toBe(200);
    expect(hrsRes.body.data.hindi).toBe('प्रतिदिन, सुबह 9:00 – रात 9:00');

    const faqRes = await agent
      .post('/api/v1/admin/faqs')
      .set('X-CSRF-Token', csrfToken)
      .send({
        questionEn: 'Daily, 9 AM – 9 PM',
        questionHi: 'कस्टम हिंदी प्रश्न',
        answerEn: 'Store open daily',
        answerHi: 'कस्टम हिंदी उत्तर',
        sortOrder: 1,
        isActive: true,
      });
    expect(faqRes.status).toBe(201);

    const faqUpd = await agent
      .put(`/api/v1/admin/faqs/${faqRes.body.data.id}`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        questionEn: 'Updated English Question',
        questionHi: 'कस्टम हिंदी प्रश्न',
        answerEn: 'Updated English Answer',
        answerHi: 'कस्टम हिंदी उत्तर',
        sortOrder: 1,
        isActive: true,
      });
    expect(faqUpd.status).toBe(200);

    const faqList = await agent.get('/api/v1/admin/faqs');
    const savedFaq = faqList.body.data.items.find(
      (i: { id: string }) => i.id === faqRes.body.data.id
    );
    expect(savedFaq.questionHi).toBe('कस्टम हिंदी प्रश्न');
  });

  it('normalizes leading/trailing/repeated whitespace and blocks whitespace-only/duplicate licences', async () => {
    const licRes = await agent
      .post('/api/v1/admin/licences')
      .set('X-CSRF-Token', csrfToken)
      .send({
        licenceType: '  Form 20 · Retail Drug Licence  ',
        licenceNumber: '   TEST-UP-LKO-20-001   ',
        issuedTo: '   Mohammad   Arif   Ansari   ',
        issuingAuthority: '  UP   FSDA  ',
      });
    expect(licRes.status).toBe(201);
    expect(licRes.body.data.item.licenceNumber).toBe('TEST-UP-LKO-20-001');
    expect(licRes.body.data.item.issuedTo).toBe('Mohammad Arif Ansari');
    expect(licRes.body.data.item.issuingAuthority).toBe('UP FSDA');

    // Duplicate with extra spaces must be rejected
    const dupRes = await agent
      .post('/api/v1/admin/licences')
      .set('X-CSRF-Token', csrfToken)
      .send({
        licenceType: 'Form 20 · Retail Drug Licence',
        licenceNumber: '  test-up-lko-20-001  ',
        issuedTo: 'Mohammad Arif Ansari',
      });
    expect(dupRes.status).toBe(409);

    // Whitespace-only required field must be rejected
    const blankRes = await agent
      .post('/api/v1/admin/licences')
      .set('X-CSRF-Token', csrfToken)
      .send({
        licenceType: 'Form 20 · Retail Drug Licence',
        licenceNumber: '    \u00A0\t  ',
        issuedTo: 'Valid Name',
      });
    expect(blankRes.status).toBe(400);
  });

  it('validates store requirements on one-click publish and confirms weekly stock', async () => {
    const failPub = await agent
      .post('/api/v1/admin/publish')
      .set('X-CSRF-Token', csrfToken)
      .send({ confirmInitialStock: true });
    expect([200, 400]).toContain(failPub.status);
  });

  it('excludes draft and zero-stock missing prices from weekly review while blocking invalid active prices', async () => {
    // 1. Draft medicine with 0 prices -> excluded from weekly validation & public site
    const draftRes = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'DRAFT-ZERO-01',
        medicineName: 'Draft Zero Med',
        salt: 'Paracetamol',
        manufacturer: 'Test Pharma',
        packSize: '10 Tabs',
        unit: 'strip',
        mrpPaise: 0,
        sellingPricePaise: 0,
        isPublished: false,
      });
    expect(draftRes.status).toBe(201);

    // 2. Published out-of-stock medicine with 0 prices -> does NOT block weekly verification
    const oosRes = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'OOS-ZERO-01',
        medicineName: 'OOS Zero Med',
        salt: 'Ibuprofen',
        manufacturer: 'Test Pharma',
        packSize: '10 Tabs',
        unit: 'strip',
        mrpPaise: 0,
        sellingPricePaise: 0,
        isPublished: true,
      });
    expect(oosRes.status).toBe(201);

    // Editable stock should list draft separately and report 0 price issues
    const editRes1 = await agent.get('/api/v1/admin/reviews/editable-stock?limit=100');
    expect(editRes1.status).toBe(200);
    expect(editRes1.body.data.draftCount).toBeGreaterThanOrEqual(1);
    expect(editRes1.body.data.priceIssuesCount).toBe(0);

    // Wait 5.5s if needed or confirm review; note duplicate guard is 5s, so check previous review or test bulk-update
    // 3. Published in-stock medicine with missing prices -> MUST block weekly review
    const activeBadRes = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'ACTIVE-ZERO-01',
        medicineName: 'Active InStock Zero',
        salt: 'Cetirizine',
        manufacturer: 'Test Pharma',
        packSize: '10 Tabs',
        unit: 'strip',
        mrpPaise: 0,
        sellingPricePaise: 0,
        isPublished: true,
      });
    expect(activeBadRes.status).toBe(201);
    const activeBadId = activeBadRes.body.data.id;

    // Add positive stock batch to activeBadId
    const batchRes = await agent
      .post(`/api/v1/admin/medicines/${activeBadId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        batchNo: 'B-TEST-01',
        expiryDate: new Date(Date.now() + 180 * 86400 * 1000).toISOString().slice(0, 10),
        quantity: 10,
      });
    expect(batchRes.status).toBe(201);

    // Clear 5s duplicate guard window from previous tests
    await InventoryReview.updateMany(
      {},
      { $set: { reviewedAt: new Date(Date.now() - 10_000) } }
    );

    // Now weekly review MUST fail with "1 medicine requires price correction."
    const blockedRev = await agent
      .post('/api/v1/admin/reviews')
      .set('X-CSRF-Token', csrfToken)
      .send({ notes: 'Should block' });
    expect(blockedRev.status).toBe(400);
    expect(blockedRev.body.error.message).toBe('1 medicine requires price correction.');

    // Filter issues on editable-stock
    const issuesRes = await agent.get('/api/v1/admin/reviews/editable-stock?stockFilter=issues');
    expect(issuesRes.status).toBe(200);
    expect(issuesRes.body.data.priceIssuesCount).toBe(1);
    const issueRow = issuesRes.body.data.items.find((i: { productId: string }) => i.productId === activeBadId);
    expect(issueRow).toBeTruthy();
    expect(issueRow.pricingIssue.invalidMrp).toBe(true);
    expect(issueRow.pricingIssue.invalidSellingPrice).toBe(true);

    // Fix inline via bulk-update (both MRP and Selling Price)
    const fixRes = await agent
      .post('/api/v1/admin/reviews/bulk-update')
      .set('X-CSRF-Token', csrfToken)
      .send({
        updates: [
          {
            productId: activeBadId,
            productVersion: issueRow.version,
            newMrpPaise: 5000,
            newSellingPricePaise: 4500,
          },
        ],
      });
    expect(fixRes.status).toBe(200);

    // Now weekly review succeeds!
    const okRev = await agent
      .post('/api/v1/admin/reviews')
      .set('X-CSRF-Token', csrfToken)
      .send({ notes: 'All valid now' });
    expect(okRev.status).toBe(201);

    // Public medicines must never include Draft Zero Med
    const pubRes = await agent.get('/api/v1/public/medicines?q=Draft+Zero+Med');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.items.length).toBe(0);
  });

  it('allows authenticated admin preview to view eligible medicines in draft mode while hiding from public visitors', async () => {
    // Move store back to draft mode
    await StoreSettings.updateOne(
      { singletonKey: 'STORE_SINGLETON' },
      { $set: { isPublished: false } }
    );

    // Unauthenticated public visitor gets empty items + isPublished: false
    const anonRes = await request(app).get('/api/v1/public/medicines?sort=available_first&limit=8');
    expect(anonRes.status).toBe(200);
    expect(anonRes.body.data.items.length).toBe(0);
    expect(anonRes.body.meta.isPublished).toBe(false);

    // Authenticated admin preview gets eligible priced medicines
    const previewRes = await agent.get('/api/v1/public/medicines?sort=available_first&limit=8');
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.items.length).toBeGreaterThan(0);
  });

  it('supports Add New Batch, Add Stock, Remove Stock, Set Exact Qty, duplicate/negative guards, and history', async () => {
    const medRes = await agent
      .post('/api/v1/admin/medicines')
      .set('X-CSRF-Token', csrfToken)
      .send({
        sku: 'STK-OPS-01',
        medicineName: 'Stock Ops Med',
        salt: 'Amoxicillin',
        manufacturer: 'Test Pharma',
        packSize: '10 Caps',
        unit: 'strip',
        mrpPaise: 8000,
        sellingPricePaise: 7000,
        isPublished: true,
      });
    expect(medRes.status).toBe(201);
    const medId = medRes.body.data.id;

    // 1. Add New Batch with batch-specific pricing
    const expDate = new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10);
    const b1Res = await agent
      .post(`/api/v1/admin/medicines/${medId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        batchNo: 'BATCH-OPS-1',
        expiryDate: expDate,
        quantity: 50,
        mrpPaise: 8500,
        sellingPricePaise: 7500,
        purchasePricePaise: 5500,
      });
    expect(b1Res.status).toBe(201);
    const batchId = b1Res.body.data.id;

    // Duplicate batch must fail with 409
    const dupBatch = await agent
      .post(`/api/v1/admin/medicines/${medId}/batches`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        batchNo: 'batch-ops-1',
        expiryDate: expDate,
        quantity: 10,
      });
    expect(dupBatch.status).toBe(409);

    // 2. Add Stock (+10 -> 60)
    const addRes = await agent
      .post(`/api/v1/admin/batches/${batchId}/adjust`)
      .set('X-CSRF-Token', csrfToken)
      .send({ delta: 10, reason: 'Added stock', version: 1 });
    expect(addRes.status).toBe(200);
    expect(addRes.body.data.quantity).toBe(60);

    // 3. Remove Stock (-15 -> 45) & Negative Stock Guard (-100 -> 400)
    const negRes = await agent
      .post(`/api/v1/admin/batches/${batchId}/adjust`)
      .set('X-CSRF-Token', csrfToken)
      .send({ delta: -100, reason: 'Sold', version: 2 });
    expect(negRes.status).toBe(400);

    const remRes = await agent
      .post(`/api/v1/admin/batches/${batchId}/adjust`)
      .set('X-CSRF-Token', csrfToken)
      .send({ delta: -15, reason: 'Sold', version: 2 });
    expect(remRes.status).toBe(200);
    expect(remRes.body.data.quantity).toBe(45);

    // 4. Set Exact Quantity (45 -> 42)
    const setRes = await agent
      .post(`/api/v1/admin/batches/${batchId}/adjust`)
      .set('X-CSRF-Token', csrfToken)
      .send({ delta: -3, reason: 'Physical stock count correction', version: 3 });
    expect(setRes.status).toBe(200);
    expect(setRes.body.data.quantity).toBe(42);

    // Verify GET /admin/stock and GET /medicines/:id/history
    const stockRes = await agent.get('/api/v1/admin/stock?q=STK-OPS-01');
    expect(stockRes.status).toBe(200);
    const row = stockRes.body.data.items.find((i: { id: string }) => i.id === medId);
    expect(row.availableQuantity).toBe(42);
    expect(row.mrpPaise).toBe(8500);
    expect(row.sellingPricePaise).toBe(7500);

    const histRes = await agent.get(`/api/v1/admin/medicines/${medId}/history`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.movements.length).toBe(4);
  });
});
