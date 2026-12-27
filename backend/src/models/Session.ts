import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISession extends Document {
  tokenHash: string;
  csrfToken: string;
  adminId: Types.ObjectId;
  username: string;
  userAgent: string;
  ip: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    tokenHash: { type: String, required: true, unique: true },
    csrfToken: { type: String, required: true },
    adminId: { type: Schema.Types.ObjectId, ref: 'AdminUser', required: true, index: true },
    username: { type: String, required: true },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: '' },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Session = mongoose.model<ISession>('Session', SessionSchema);
