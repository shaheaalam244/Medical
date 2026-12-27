import mongoose, { Schema, Document } from 'mongoose';

export interface IProduct extends Document {
  sku: string;
  barcode: string;
  medicineName: string;
  genericName: string;
  brandName: string;
  hindiAliases: string;
  salt: string;
  strength: string;
  form: string;
  manufacturer: string;
  packSize: string;
  unit: string;
  categorySlug: string;
  imageUrl: string;
  isFeatured: boolean;
  homepageOrder: number;
  prescriptionRequired: boolean;
  lowStockThreshold: number | null;
  mrpPaise: number;
  sellingPricePaise: number;
  purchasePricePaise: number;
  status: 'active' | 'archived';
  isPublished: boolean;
  isDeleted: boolean;
  deletedAt: Date | null;
  deletedBy: string;
  deletedById: mongoose.Types.ObjectId | null;
  restoredAt: Date | null;
  restoredBy: string;
  restoredById: mongoose.Types.ObjectId | null;
  inventoryVersion: number;
  version: number;
  cachedAvailableQty: number;
  stockPriority: number;
  nextBatchExpiry: Date | null;
  stockSyncedAt: Date | null;
  searchText: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProductSchema = new Schema<IProduct>(
  {
    sku: { type: String, required: true, trim: true, uppercase: true },
    barcode: { type: String, default: '', trim: true, index: true },
    medicineName: { type: String, required: true, trim: true },
    genericName: { type: String, default: '', trim: true },
    brandName: { type: String, default: '', trim: true },
    hindiAliases: { type: String, default: '', trim: true },
    salt: { type: String, required: true, trim: true },
    strength: { type: String, default: '', trim: true },
    form: { type: String, default: 'Tablet', trim: true },
    manufacturer: { type: String, required: true, trim: true },
    packSize: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    categorySlug: { type: String, default: '', trim: true, lowercase: true, index: true },
    imageUrl: { type: String, default: '', trim: true },
    isFeatured: { type: Boolean, default: false, index: true },
    homepageOrder: { type: Number, default: 999, index: true },
    prescriptionRequired: { type: Boolean, default: false },
    lowStockThreshold: { type: Number, default: null },
    mrpPaise: { type: Number, required: true, min: 0 },
    sellingPricePaise: { type: Number, required: true, min: 0 },
    purchasePricePaise: { type: Number, required: true, min: 0, default: 0 },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    isPublished: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String, default: '' },
    deletedById: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    restoredAt: { type: Date, default: null },
    restoredBy: { type: String, default: '' },
    restoredById: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    inventoryVersion: { type: Number, required: true, default: 1, index: true },
    version: { type: Number, required: true, default: 1 },
    cachedAvailableQty: { type: Number, default: 0 },
    stockPriority: { type: Number, default: 2, index: true },
    nextBatchExpiry: { type: Date, default: null },
    stockSyncedAt: { type: Date, default: null },
    searchText: { type: String, default: '' },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

ProductSchema.index({ inventoryVersion: 1, sku: 1 }, { unique: true });
ProductSchema.index({ inventoryVersion: 1, status: 1, medicineName: 1 });
ProductSchema.index({ inventoryVersion: 1, status: 1, categorySlug: 1, medicineName: 1 });
ProductSchema.index({ inventoryVersion: 1, status: 1, updatedAt: -1 });
ProductSchema.index({
  inventoryVersion: 1,
  status: 1,
  isDeleted: 1,
  isPublished: 1,
  mrpPaise: 1,
  sellingPricePaise: 1,
});
ProductSchema.index({ medicineName: 'text', salt: 'text', manufacturer: 'text', strength: 'text', sku: 'text' });
ProductSchema.index({
  inventoryVersion: 1,
  status: 1,
  isDeleted: 1,
  isPublished: 1,
  stockPriority: 1,
  isFeatured: -1,
  homepageOrder: 1,
  medicineName: 1,
});
ProductSchema.index({ inventoryVersion: 1, status: 1, isDeleted: 1, nextBatchExpiry: 1 });
ProductSchema.index({ inventoryVersion: 1, status: 1, isDeleted: 1, stockSyncedAt: 1 });

export function buildProductSearchText(p: {
  medicineName?: string;
  genericName?: string;
  brandName?: string;
  hindiAliases?: string;
  salt?: string;
  manufacturer?: string;
  strength?: string;
  sku?: string;
}): string {
  return [
    p.medicineName,
    p.genericName,
    p.brandName,
    p.hindiAliases,
    p.salt,
    p.manufacturer,
    p.strength,
    p.sku,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

ProductSchema.pre('save', function () {
  this.searchText = buildProductSearchText(this);
});

export const Product = mongoose.model<IProduct>('Product', ProductSchema);
