import mongoose, { Schema, Document } from 'mongoose';

export type LicenceRegulatoryStatus =
  | 'active'
  | 'pending_verification'
  | 'suspended'
  | 'expired'
  | 'cancelled';

interface ILicenceDocumentMeta {
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date;
  uploadedBy: string;
}

export interface ILicence extends Document {
  licenceType: string;
  licenceNumber: string;
  issuedTo: string;
  issuingAuthority: string;
  validFrom: Date | null;
  validUntil: Date | null;
  retentionFeeDue: Date | null;
  documentFilename: string | null;
  documentMeta: Omit<ILicenceDocumentMeta, 'filename'> | null;
  documentHistory: ILicenceDocumentMeta[];
  internalNotes: string;
  status: 'active' | 'archived';
  regulatoryStatus: LicenceRegulatoryStatus;
  archivedAt: Date | null;
  archivedBy: string;
  archivedReason: string;
  archivedNotes: string;
  restoredAt: Date | null;
  restoredBy: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const DocumentMetaSubSchema = new Schema(
  {
    originalName: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    sizeBytes: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: { type: String, default: '' },
  },
  { _id: false }
);

const DocumentHistorySubSchema = new Schema<ILicenceDocumentMeta>(
  {
    filename: { type: String, required: true },
    originalName: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    sizeBytes: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: { type: String, default: '' },
  },
  { _id: false }
);

const LicenceSchema = new Schema<ILicence>(
  {
    licenceType: { type: String, required: true, trim: true },
    licenceNumber: { type: String, required: true, trim: true },
    issuedTo: { type: String, required: true, trim: true },
    issuingAuthority: { type: String, default: '', trim: true },
    validFrom: { type: Date, default: null },
    validUntil: { type: Date, default: null },
    retentionFeeDue: { type: Date, default: null },
    documentFilename: { type: String, default: null },
    documentMeta: { type: DocumentMetaSubSchema, default: null },
    documentHistory: { type: [DocumentHistorySubSchema], default: [] },
    internalNotes: { type: String, default: '' },
    status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
    regulatoryStatus: {
      type: String,
      enum: ['active', 'pending_verification', 'suspended', 'expired', 'cancelled'],
      default: 'active',
      index: true,
    },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: String, default: '' },
    archivedReason: { type: String, default: '' },
    archivedNotes: { type: String, default: '' },
    restoredAt: { type: Date, default: null },
    restoredBy: { type: String, default: '' },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

export const Licence = mongoose.model<ILicence>('Licence', LicenceSchema);
