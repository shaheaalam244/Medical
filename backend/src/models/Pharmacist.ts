import mongoose, { Schema, Document } from 'mongoose';

interface IDayTiming {
  enabled: boolean;
  start: string;
  end: string;
}

export interface IDutySchedule {
  mode: 'same' | 'custom';
  workingDays: string[];
  startTime: string;
  endTime: string;
  dayTimings: Record<string, IDayTiming>;
  showOnPublicWebsite: boolean;
}

interface IPharmacistDocumentMeta {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date;
  uploadedBy: string;
}

interface IEmploymentHistoryEntry {
  action: 'appointed' | 'marked_former' | 'reappointed';
  date: Date;
  reason?: string;
  actor: string;
}

export interface IPharmacist extends Document {
  name: string;
  nameHi: string;
  nameMr: string;
  translations?: Record<string, unknown>;
  registrationNumber: string;
  registrationCouncil: string;
  qualification: string;
  dutyHours: string;
  dutySchedule: IDutySchedule | null;
  photoFilename: string | null;
  appointmentStatus: 'active' | 'inactive' | 'archived';
  appointedDate: Date | null;
  leftDate: Date | null;
  leftReason: string;
  reappointedAt: Date | null;
  employmentHistory: IEmploymentHistoryEntry[];
  registrationIssueDate: Date | null;
  registrationRenewalDate: Date | null;
  internalNotes: string;
  privateDocumentFilename: string | null;
  privateDocumentMeta: IPharmacistDocumentMeta | null;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const DutyScheduleSchema = new Schema(
  {
    mode: { type: String, enum: ['same', 'custom'], default: 'same' },
    workingDays: { type: [String], default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
    startTime: { type: String, default: '09:00' },
    endTime: { type: String, default: '17:00' },
    dayTimings: { type: Schema.Types.Mixed, default: {} },
    showOnPublicWebsite: { type: Boolean, default: true },
  },
  { _id: false }
);

const DocumentMetaSchema = new Schema(
  {
    originalName: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    sizeBytes: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: { type: String, default: '' },
  },
  { _id: false }
);

const EmploymentHistorySchema = new Schema<IEmploymentHistoryEntry>(
  {
    action: { type: String, enum: ['appointed', 'marked_former', 'reappointed'], required: true },
    date: { type: Date, required: true },
    reason: { type: String, default: '' },
    actor: { type: String, required: true },
  },
  { _id: false }
);

const PharmacistSchema = new Schema<IPharmacist>(
  {
    name: { type: String, required: true, trim: true },
    nameHi: { type: String, default: '', trim: true },
    nameMr: { type: String, default: '', trim: true },
    translations: { type: Schema.Types.Mixed, default: {} },
    registrationNumber: { type: String, required: true, trim: true },
    registrationCouncil: { type: String, default: '', trim: true },
    qualification: { type: String, default: 'D.Pharm', trim: true },
    dutyHours: { type: String, default: '', trim: true },
    dutySchedule: { type: DutyScheduleSchema, default: null },
    photoFilename: { type: String, default: null },
    appointmentStatus: {
      type: String,
      enum: ['active', 'inactive', 'archived'],
      default: 'active',
      index: true,
    },
    appointedDate: { type: Date, default: null },
    leftDate: { type: Date, default: null },
    leftReason: { type: String, default: '' },
    reappointedAt: { type: Date, default: null },
    employmentHistory: { type: [EmploymentHistorySchema], default: [] },
    registrationIssueDate: { type: Date, default: null },
    registrationRenewalDate: { type: Date, default: null },
    internalNotes: { type: String, default: '' },
    privateDocumentFilename: { type: String, default: null },
    privateDocumentMeta: { type: DocumentMetaSchema, default: null },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

export const Pharmacist = mongoose.model<IPharmacist>('Pharmacist', PharmacistSchema);
