import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IPriceChange extends Document {
  productId: Types.ObjectId;
  sku: string;
  medicineName: string;
  oldMrpPaise: number;
  newMrpPaise: number;
  oldSellingPricePaise: number;
  newSellingPricePaise: number;
  oldPurchasePricePaise: number;
  newPurchasePricePaise: number;
  reason: string;
  changedBy: string;
  createdAt: Date;
}

const PriceChangeSchema = new Schema<IPriceChange>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sku: { type: String, required: true },
    medicineName: { type: String, required: true },
    oldMrpPaise: { type: Number, required: true },
    newMrpPaise: { type: Number, required: true },
    oldSellingPricePaise: { type: Number, required: true },
    newSellingPricePaise: { type: Number, required: true },
    oldPurchasePricePaise: { type: Number, required: true },
    newPurchasePricePaise: { type: Number, required: true },
    reason: { type: String, default: 'Price update' },
    changedBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const PriceChange = mongoose.model<IPriceChange>('PriceChange', PriceChangeSchema);
