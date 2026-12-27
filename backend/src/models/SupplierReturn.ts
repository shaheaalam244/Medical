import mongoose, { Schema, Document, Types } from 'mongoose';

type SupplierReturnStatus =
  | 'return_pending'
  | 'returned'
  | 'credit_pending'
  | 'credit_received'
  | 'return_rejected';

export interface ISupplierReturn extends Document {
  productId: Types.ObjectId;
  batchId: Types.ObjectId;
  sku: string;
  medicineName: string;
  batchNo: string;
  supplierName: string;
  returnQuantity: number;
  returnDate: Date;
  returnReason: string;
  expectedCreditPaise: number;
  actualCreditPaise: number;
  referenceNumber: string;
  notes: string;
  status: SupplierReturnStatus;
  inventoryVersion: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const SupplierReturnSchema = new Schema<ISupplierReturn>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    medicineName: { type: String, required: true, trim: true },
    batchNo: { type: String, required: true, trim: true, uppercase: true },
    supplierName: { type: String, required: true, trim: true },
    returnQuantity: { type: Number, required: true, min: 1 },
    returnDate: { type: Date, required: true, default: () => new Date() },
    returnReason: { type: String, required: true, trim: true },
    expectedCreditPaise: { type: Number, default: 0, min: 0 },
    actualCreditPaise: { type: Number, default: 0, min: 0 },
    referenceNumber: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['return_pending', 'returned', 'credit_pending', 'credit_received', 'return_rejected'],
      default: 'return_pending',
      index: true,
    },
    inventoryVersion: { type: Number, required: true, default: 1, index: true },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

export const SupplierReturn = mongoose.model<ISupplierReturn>(
  'SupplierReturn',
  SupplierReturnSchema
);
