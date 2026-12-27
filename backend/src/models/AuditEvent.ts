import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditEvent extends Document {
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actor: string;
  requestId: string;
  metadata: Record<string, unknown>;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: Date;
}

const AuditEventSchema = new Schema<IAuditEvent>(
  {
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true },
    summary: { type: String, required: true },
    actor: { type: String, required: true },
    requestId: { type: String, default: 'system' },
    metadata: { type: Schema.Types.Mixed, default: {} },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

AuditEventSchema.index({ createdAt: -1 });

export const AuditEvent = mongoose.model<IAuditEvent>('AuditEvent', AuditEventSchema);
