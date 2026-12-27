import mongoose, { Schema, Document } from 'mongoose';

export interface IReviewSnapshotItem {
  productId: string;
  sku: string;
  medicineName: string;
  packSize: string;
  unit: string;
  availableQuantity: number;
  sellingPricePaise: number;
  mrpPaise: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  verified?: boolean;
  actualQuantity?: number | null;
  discrepancyReason?: string;
}

export interface IInventoryReview extends Document {
  status: 'draft' | 'confirmed';
  reviewedAt: Date;
  reviewedBy: string;
  notes: string;
  totalProducts: number;
  inStockCount: number;
  lowStockCount: number;
  zeroStockCount: number;
  expiredBatchesCount: number;
  changesCount: number;
  snapshotVersion: number;
  nextReviewDueAt: Date | null;
  checklist: {
    physicalStock: boolean;
    pricesReviewed: boolean;
    expiredChecked: boolean;
  };
  items: IReviewSnapshotItem[];
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSnapshotItemSchema = new Schema<IReviewSnapshotItem>(
  {
    productId: { type: String, required: true },
    sku: { type: String, required: true },
    medicineName: { type: String, required: true },
    packSize: { type: String, default: '' },
    unit: { type: String, default: '' },
    availableQuantity: { type: Number, required: true, default: 0 },
    sellingPricePaise: { type: Number, required: true, default: 0 },
    mrpPaise: { type: Number, required: true, default: 0 },
    stockStatus: {
      type: String,
      enum: ['in_stock', 'low_stock', 'out_of_stock'],
      default: 'in_stock',
    },
    verified: { type: Boolean, default: false },
    actualQuantity: { type: Number, default: null },
    discrepancyReason: { type: String, default: '' },
  },
  { _id: false }
);

const InventoryReviewSchema = new Schema<IInventoryReview>(
  {
    status: { type: String, enum: ['draft', 'confirmed'], default: 'confirmed', index: true },
    reviewedAt: { type: Date, required: true, default: () => new Date(), index: true },
    reviewedBy: { type: String, required: true },
    notes: { type: String, default: '', trim: true },
    totalProducts: { type: Number, required: true, default: 0 },
    inStockCount: { type: Number, required: true, default: 0 },
    lowStockCount: { type: Number, required: true, default: 0 },
    zeroStockCount: { type: Number, required: true, default: 0 },
    expiredBatchesCount: { type: Number, required: true, default: 0 },
    changesCount: { type: Number, required: true, default: 0 },
    snapshotVersion: { type: Number, required: true, default: 1 },
    nextReviewDueAt: { type: Date, default: null },
    checklist: {
      type: {
        physicalStock: { type: Boolean, default: false },
        pricesReviewed: { type: Boolean, default: false },
        expiredChecked: { type: Boolean, default: false },
      },
      default: { physicalStock: false, pricesReviewed: false, expiredChecked: false },
    },
    items: { type: [ReviewSnapshotItemSchema], default: [] },
  },
  { timestamps: true }
);

export const InventoryReview = mongoose.model<IInventoryReview>(
  'InventoryReview',
  InventoryReviewSchema
);
