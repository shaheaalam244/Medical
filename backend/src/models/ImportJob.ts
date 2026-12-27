import mongoose, { Schema } from 'mongoose';

export interface IImportRowError {
  rowNumber: number;
  sku?: string;
  message: string;
}

export interface IImportAffectedRecord {
  productId: string;
  sku: string;
  medicineName: string;
  createdProduct: boolean;
  previousStatus?: 'active' | 'archived';
  previousIsDeleted?: boolean;
  previousMrpPaise?: number;
  previousSellingPricePaise?: number;
  previousPurchasePricePaise?: number;
  batchId?: string;
  batchNo?: string;
  createdBatch?: boolean;
  previousQty?: number;
  newQty?: number;
}

export interface IImportJob {
  filename: string;
  fileHash: string;
  mode: 'merge' | 'replace';
  uploadType: 'add_new' | 'update_stock' | 'add_and_update';
  stockMode: 'add' | 'set' | null;
  status: 'previewed' | 'committed' | 'failed' | 'rolled_back';
  columnMapping: Record<string, string>;
  summary: {
    totalRows: number;
    inserted: number;
    changed: number;
    unchanged: number;
    rejected: number;
    skipped: number;
    batchesCreated: number;
    omittedProductsCount: number;
  };
  validationErrors: IImportRowError[];
  affectedRecords: IImportAffectedRecord[];
  stagedVersion: number;
  previousVersion: number;
  idempotencyKey: string | null;
  createdBy: string;
  committedBy: string | null;
  committedAt: Date | null;
  rolledBackBy: string | null;
  rolledBackAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ImportJobSchema = new Schema<IImportJob>(
  {
    filename: { type: String, required: true },
    fileHash: { type: String, default: '', index: true },
    mode: { type: String, enum: ['merge', 'replace'], required: true },
    uploadType: {
      type: String,
      enum: ['add_new', 'update_stock', 'add_and_update'],
      default: 'add_and_update',
    },
    stockMode: { type: String, enum: ['add', 'set', null], default: null },
    status: {
      type: String,
      enum: ['previewed', 'committed', 'failed', 'rolled_back'],
      default: 'previewed',
    },
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    summary: {
      totalRows: { type: Number, default: 0 },
      inserted: { type: Number, default: 0 },
      changed: { type: Number, default: 0 },
      unchanged: { type: Number, default: 0 },
      rejected: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
      batchesCreated: { type: Number, default: 0 },
      omittedProductsCount: { type: Number, default: 0 },
    },
    validationErrors: { type: [{ rowNumber: Number, sku: String, message: String }], default: [] },
    affectedRecords: { type: Schema.Types.Mixed, default: [] },
    stagedVersion: { type: Number, required: true },
    previousVersion: { type: Number, required: true },
    idempotencyKey: { type: String, default: null, index: true },
    createdBy: { type: String, required: true },
    committedBy: { type: String, default: null },
    committedAt: { type: Date, default: null },
    rolledBackBy: { type: String, default: null },
    rolledBackAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const ImportJob = mongoose.model<IImportJob>('ImportJob', ImportJobSchema);
