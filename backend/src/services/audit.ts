import { AuditEvent } from '../models/AuditEvent.js';

const REDACTED_KEYS = new Set(['password', 'passwordHash', 'token', 'tokenHash', 'csrfToken', 'secret']);

function redactMetadata(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.has(k)) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = redactMetadata(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export async function recordAuditEvent(params: {
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actor: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}) {
  await AuditEvent.create({
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
    actor: params.actor,
    requestId: params.requestId || 'system',
    metadata: params.metadata ? redactMetadata(params.metadata) : {},
    before: params.before ? redactMetadata(params.before) : null,
    after: params.after ? redactMetadata(params.after) : null,
  });
}
