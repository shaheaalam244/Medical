import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IInventoryRevision extends Document {
  version: number;
  status: 'staged' | 'active' | 'superseded' | 'rolled_back';
  source: 'initial' | 'import' | 'rollback';
  importJobId: Types.ObjectId | null;
  totalProducts: number;
  totalBatches: number;
  activatedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryRevisionSchema = new Schema<IInventoryRevision>(
  {
    version: { type: Number, required: true, unique: true },
    status: {
      type: String,
      enum: ['staged', 'active', 'superseded', 'rolled_back'],
      default: 'staged',
    },
    source: { type: String, enum: ['initial', 'import', 'rollback'], default: 'initial' },
    importJobId: { type: Schema.Types.ObjectId, ref: 'ImportJob', default: null },
    totalProducts: { type: Number, default: 0 },
    totalBatches: { type: Number, default: 0 },
    activatedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);

export const InventoryRevision = mongoose.model<IInventoryRevision>(
  'InventoryRevision',
  InventoryRevisionSchema
);
