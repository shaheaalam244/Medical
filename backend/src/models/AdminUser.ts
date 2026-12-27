import mongoose, { Schema, Document } from 'mongoose';

export type StaffRole = 'owner' | 'manager' | 'staff';

export interface IAdminUser extends Document {
  singletonKey: string;
  username: string;
  displayName: string;
  role: StaffRole;
  isActive: boolean;
  preferredLanguage: 'en' | 'hi';
  passwordHash: string;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AdminUserSchema = new Schema<IAdminUser>(
  {
    singletonKey: { type: String, required: true, unique: true, default: 'SOLE_ADMIN' },
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    displayName: { type: String, required: true, trim: true },
    role: { type: String, enum: ['owner', 'manager', 'staff'], default: 'owner' },
    isActive: { type: Boolean, default: true },
    preferredLanguage: { type: String, enum: ['en', 'hi'], default: 'en' },
    passwordHash: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AdminUser = mongoose.model<IAdminUser>('AdminUser', AdminUserSchema);
