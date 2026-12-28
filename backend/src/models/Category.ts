import mongoose, { Schema } from 'mongoose';

export interface ICategory {
  name: string;
  nameHindi: string;
  nameMarathi: string;
  slug: string;
  image: string;
  backgroundColor: string;
  displayOrder: number;
  isFeatured: boolean;
  isActive: boolean;
  translations?: Record<string, unknown>;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, trim: true },
    nameHindi: { type: String, default: '', trim: true },
    nameMarathi: { type: String, default: '', trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    image: { type: String, default: '' },
    backgroundColor: { type: String, default: '#F3F8F5', trim: true },
    displayOrder: { type: Number, default: 0, index: true },
    isFeatured: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    translations: { type: Schema.Types.Mixed, default: {} },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

export const Category = mongoose.model<ICategory>('Category', CategorySchema);
