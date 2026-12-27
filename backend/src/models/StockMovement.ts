import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IStockMovement extends Document {
  productId: Types.ObjectId;
  batchId: Types.ObjectId;
  sku: string;
  batchNo: string;
  delta: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  referenceType:
    | 'manual_adjustment'
    | 'batch_create'
    | 'import'
    | 'rollback'
    | 'supplier_return'
    | 'disposal';
  performedBy: string;
  createdAt: Date;
}

const StockMovementSchema = new Schema<IStockMovement>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
    sku: { type: String, required: true },
    batchNo: { type: String, required: true },
    delta: { type: Number, required: true },
    previousQuantity: { type: Number, required: true },
    newQuantity: { type: Number, required: true },
    reason: { type: String, required: true, trim: true },
    referenceType: {
      type: String,
      enum: ['manual_adjustment', 'batch_create', 'import', 'rollback', 'supplier_return', 'disposal'],
      required: true,
    },
    performedBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const StockMovement = mongoose.model<IStockMovement>('StockMovement', StockMovementSchema);
