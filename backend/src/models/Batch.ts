import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IBatch extends Document {
  productId: Types.ObjectId;
  sku: string;
  batchNo: string;
  mfgDate: Date | null;
  expiryDate: Date;
  quantity: number;
  supplierName: string;
  mrpPaise?: number | null;
  sellingPricePaise?: number | null;
  purchasePricePaise?: number | null;
  status: 'active' | 'recalled' | 'quarantined' | 'disposed' | 'archived';
  inventoryVersion: number;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const BatchSchema = new Schema<IBatch>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    batchNo: { type: String, required: true, trim: true, uppercase: true },
    mfgDate: { type: Date, default: null },
    expiryDate: { type: Date, required: true, index: true },
    quantity: { type: Number, required: true, min: 0 },
    supplierName: { type: String, default: '', trim: true, index: true },
    mrpPaise: { type: Number, default: null, min: 0 },
    sellingPricePaise: { type: Number, default: null, min: 0 },
    purchasePricePaise: { type: Number, default: null, min: 0 },
    status: {
      type: String,
      enum: ['active', 'recalled', 'quarantined', 'disposed', 'archived'],
      default: 'active',
    },
    inventoryVersion: { type: Number, required: true, default: 1, index: true },
    version: { type: Number, required: true, default: 1 },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

BatchSchema.index({ inventoryVersion: 1, sku: 1, batchNo: 1 }, { unique: true });
BatchSchema.index({ inventoryVersion: 1, productId: 1, status: 1, expiryDate: 1 });
BatchSchema.index({ inventoryVersion: 1, status: 1, expiryDate: 1, quantity: 1 });

export const Batch = mongoose.model<IBatch>('Batch', BatchSchema);
