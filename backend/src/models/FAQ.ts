import mongoose, { Schema } from 'mongoose';

export interface IFAQ {
  questionEn: string;
  questionHi: string;
  questionMr: string;
  answerEn: string;
  answerHi: string;
  answerMr: string;
  sortOrder: number;
  isActive: boolean;
  translations?: Record<string, unknown>;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FAQSchema = new Schema<IFAQ>(
  {
    questionEn: { type: String, required: true, trim: true },
    questionHi: { type: String, default: '', trim: true },
    questionMr: { type: String, default: '', trim: true },
    answerEn: { type: String, required: true, trim: true },
    answerHi: { type: String, default: '', trim: true },
    answerMr: { type: String, default: '', trim: true },
    sortOrder: { type: Number, default: 0, index: true },
    isActive: { type: Boolean, default: true, index: true },
    translations: { type: Schema.Types.Mixed, default: {} },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

export const FAQ = mongoose.model<IFAQ>('FAQ', FAQSchema);
