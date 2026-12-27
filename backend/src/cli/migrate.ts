import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { Product } from '../models/Product.js';
import { Licence } from '../models/Licence.js';
import { Pharmacist } from '../models/Pharmacist.js';
import { Batch } from '../models/Batch.js';
import { ImportJob } from '../models/ImportJob.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`Starting safe database migration (dryRun=${dryRun})...`);

  await connectDatabase(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME || undefined,
    retries: 2,
  });

  // 1. Count legacy archived products needing migration to Recycle Bin fields
  const legacyArchivedCount = await Product.countDocuments({
    status: 'archived',
    isDeleted: { $ne: true },
  });

  // 2. Count legacy licences missing regulatoryStatus
  const legacyLicenceCount = await Licence.countDocuments({
    regulatoryStatus: { $exists: false },
  });

  console.log(`Found ${legacyArchivedCount} legacy archived medicine(s) to migrate to Recycle Bin.`);
  console.log(`Found ${legacyLicenceCount} legacy licence(s) needing regulatoryStatus backfill.`);

  if (!dryRun) {
    if (legacyArchivedCount > 0) {
      const docs = await Product.find({ status: 'archived', isDeleted: { $ne: true } })
        .select('_id updatedAt createdAt updatedBy createdBy')
        .lean();
      await Product.bulkWrite(
        docs.map((p) => ({
          updateOne: {
            filter: { _id: p._id, isDeleted: { $ne: true } },
            update: {
              $set: {
                isDeleted: true,
                deletedAt: p.updatedAt || p.createdAt || new Date(),
                deletedBy: p.updatedBy || p.createdBy || 'migration',
              },
            },
          },
        }))
      );
    }

    if (legacyLicenceCount > 0) {
      await Licence.updateMany(
        { regulatoryStatus: { $exists: false } },
        { $set: { regulatoryStatus: 'active' } }
      );
    }

    // Sync indexes safely
    await Promise.all([
      Product.syncIndexes(),
      Batch.syncIndexes(),
      Licence.syncIndexes(),
      Pharmacist.syncIndexes(),
      ImportJob.syncIndexes(),
    ]);
    console.log('Migration and index synchronization completed successfully.');
  } else {
    console.log('Dry-run completed. No database records were modified.');
  }

  await disconnectDatabase();
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
