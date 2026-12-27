import mongoose, { Schema, Document } from 'mongoose';

export interface IReportHistory extends Document {
  reportType: string;
  reportName: string;
  format: 'pdf' | 'xlsx' | 'csv' | 'png' | 'svg';
  dateRangeLabel: string;
  fromDate: string;
  toDate: string;
  recordCount: number;
  status: 'generated';
  generatedBy: string;
  createdAt: Date;
}

const ReportHistorySchema = new Schema<IReportHistory>(
  {
    reportType: { type: String, required: true, index: true },
    reportName: { type: String, required: true },
    format: { type: String, enum: ['pdf', 'xlsx', 'csv', 'png', 'svg'], required: true },
    dateRangeLabel: { type: String, default: 'Current' },
    fromDate: { type: String, default: '' },
    toDate: { type: String, default: '' },
    recordCount: { type: Number, default: 0 },
    status: { type: String, enum: ['generated'], default: 'generated' },
    generatedBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const ReportHistory = mongoose.model<IReportHistory>('ReportHistory', ReportHistorySchema);
