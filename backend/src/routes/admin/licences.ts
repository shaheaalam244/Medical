import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AuthenticatedRequest, requireAdminAuth } from '../../middleware/auth.js';
import { Licence, LicenceRegulatoryStatus } from '../../models/Licence.js';
import { IDutySchedule, Pharmacist } from '../../models/Pharmacist.js';
import { StoreSettings } from '../../models/StoreSettings.js';
import { recordAuditEvent } from '../../services/audit.js';
import {
  getSignedPrivateAssetUrl,
  resolvePublicImageUrl,
  resolveSafeUploadPath,
  savePrivateDocument,
  savePublicImage,
} from '../../services/uploads.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';
import { zCleanMultiline, zCleanString } from '../../utils/normalize.js';
import { syncBilingualField, syncMarathiField, TranslationMetaMap } from '../../services/translation.js';

export const adminLicencesRouter = Router();
adminLicencesRouter.use(requireAdminAuth);

const uploadFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const REGULATORY_STATUSES = [
  'active',
  'pending_verification',
  'suspended',
  'expired',
  'cancelled',
] as const;

const ARCHIVE_REASONS = [
  'Replaced by another licence',
  'No longer in use',
  'Entered by mistake',
  'Other',
] as const;

const LicenceSchema = z.object({
  licenceType: zCleanString({ min: 2, max: 160, message: 'Licence type is required' }),
  licenceNumber: zCleanString({ min: 2, max: 120, message: 'Licence number is required' }),
  issuedTo: zCleanString({ min: 2, max: 120, message: 'Licence holder name is required' }),
  issuingAuthority: zCleanString({ max: 200 }).default(''),
  validFrom: z.string().optional().nullable(),
  validUntil: z.string().optional().nullable(),
  retentionFeeDue: z.string().optional().nullable(),
  regulatoryStatus: z.enum(REGULATORY_STATUSES).optional(),
  internalNotes: zCleanMultiline({ max: 1000 }).default(''),
  status: z.enum(['active', 'archived']).optional(),
});

const StatusPatchSchema = z.object({
  regulatoryStatus: z.enum(REGULATORY_STATUSES),
});

const MoveToPreviousSchema = z.object({
  reason: z.enum(ARCHIVE_REASONS),
  notes: z.string().trim().max(500).optional().default(''),
  confirmLastLicence: z.boolean().optional().default(false),
});

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseOptionalDate(val: string | null | undefined): Date | null {
  if (!val || !val.trim()) return null;
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function validateLicenceDates(
  validFromRaw: string | null | undefined,
  validUntilRaw: string | null | undefined,
  retentionFeeDueRaw: string | null | undefined
): string | null {
  if (validFromRaw && validFromRaw.trim() && !parseOptionalDate(validFromRaw)) {
    return 'Invalid Issue Date format';
  }
  if (validUntilRaw && validUntilRaw.trim() && !parseOptionalDate(validUntilRaw)) {
    return 'Invalid Valid Until date format';
  }
  if (retentionFeeDueRaw && retentionFeeDueRaw.trim() && !parseOptionalDate(retentionFeeDueRaw)) {
    return 'Invalid Next Retention Fee Due date format';
  }
  const issueDate = parseOptionalDate(validFromRaw);
  const validUntil = parseOptionalDate(validUntilRaw);
  const retentionDue = parseOptionalDate(retentionFeeDueRaw);

  if (issueDate && validUntil && validUntil < issueDate) {
    return 'Valid Until date cannot be earlier than Issue Date';
  }
  if (issueDate && retentionDue && retentionDue < issueDate) {
    return 'Next Retention Fee Due date cannot be earlier than Issue Date';
  }
  return null;
}

function serializeLicence(l: {
  _id: { toString(): string };
  licenceType: string;
  licenceNumber: string;
  issuedTo: string;
  issuingAuthority?: string;
  validFrom?: Date | null;
  validUntil?: Date | null;
  retentionFeeDue?: Date | null;
  documentFilename?: string | null;
  documentMeta?: {
    originalName?: string;
    mimeType?: string;
    sizeBytes?: number;
    uploadedAt?: Date;
    uploadedBy?: string;
  } | null;
  documentHistory?: {
    filename: string;
    originalName?: string;
    mimeType?: string;
    sizeBytes?: number;
    uploadedAt?: Date;
    uploadedBy?: string;
  }[];
  internalNotes?: string;
  status: 'active' | 'archived';
  regulatoryStatus?: LicenceRegulatoryStatus;
  archivedAt?: Date | null;
  archivedBy?: string;
  archivedReason?: string;
  archivedNotes?: string;
  restoredAt?: Date | null;
  restoredBy?: string;
  updatedBy: string;
  updatedAt: Date;
  createdAt?: Date;
}) {
  const regStatus: LicenceRegulatoryStatus = l.regulatoryStatus || 'active';
  const isPubliclyVisible = l.status === 'active' && regStatus === 'active';
  return {
    id: l._id.toString(),
    licenceType: l.licenceType,
    licenceNumber: l.licenceNumber,
    issuedTo: l.issuedTo,
    issuingAuthority: l.issuingAuthority || '',
    validFrom: l.validFrom || null,
    validUntil: l.validUntil || null,
    retentionFeeDue: l.retentionFeeDue || null,
    hasDocument: Boolean(l.documentFilename),
    documentMeta: l.documentFilename
      ? {
          originalName: l.documentMeta?.originalName || l.documentFilename,
          mimeType: l.documentMeta?.mimeType || 'application/octet-stream',
          sizeBytes: l.documentMeta?.sizeBytes || 0,
          uploadedAt: l.documentMeta?.uploadedAt || l.updatedAt,
          uploadedBy: l.documentMeta?.uploadedBy || l.updatedBy,
        }
      : null,
    documentHistory: (l.documentHistory || []).map((h) => ({
      filename: h.filename,
      originalName: h.originalName || h.filename,
      mimeType: h.mimeType || 'application/octet-stream',
      sizeBytes: h.sizeBytes || 0,
      uploadedAt: h.uploadedAt || l.updatedAt,
      uploadedBy: h.uploadedBy || l.updatedBy,
    })),
    internalNotes: l.internalNotes || '',
    status: l.status,
    regulatoryStatus: regStatus,
    isPubliclyVisible,
    archivedAt: l.archivedAt || null,
    archivedBy: l.archivedBy || '',
    archivedReason: l.archivedReason || '',
    archivedNotes: l.archivedNotes || '',
    restoredAt: l.restoredAt || null,
    restoredBy: l.restoredBy || '',
    updatedBy: l.updatedBy,
    updatedAt: l.updatedAt,
    createdAt: l.createdAt || l.updatedAt,
  };
}

adminLicencesRouter.get('/licences', async (_req, res) => {
  const [items, settings] = await Promise.all([
    Licence.find().sort({ status: 1, createdAt: -1 }).lean(),
    StoreSettings.findOne({ key: 'primary' })
      .select('licenceHolderName storeName')
      .lean(),
  ]);
  return sendSuccess(res, {
    items: items.map(serializeLicence),
    defaultHolderName: settings?.licenceHolderName || '',
    storeName: settings?.storeName || '',
  });
});

adminLicencesRouter.post('/licences', async (req: AuthenticatedRequest, res) => {
  const parsed = LicenceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Invalid licence details'
    );
  }
  const d = parsed.data;
  const dateErr = validateLicenceDates(d.validFrom, d.validUntil, d.retentionFeeDue);
  if (dateErr) {
    return sendError(res, 400, 'VALIDATION_ERROR', dateErr);
  }

  const normalizedNumber = d.licenceNumber.trim();
  const duplicate = await Licence.findOne({
    status: 'active',
    licenceNumber: { $regex: new RegExp(`^${escapeRegex(normalizedNumber)}$`, 'i') },
  }).lean();
  if (duplicate) {
    return sendError(
      res,
      409,
      'DUPLICATE_LICENCE',
      `A current licence with number "${normalizedNumber}" already exists.`
    );
  }

  const licence = await Licence.create({
    licenceType: d.licenceType.trim(),
    licenceNumber: normalizedNumber,
    issuedTo: d.issuedTo.trim(),
    issuingAuthority: d.issuingAuthority.trim(),
    validFrom: parseOptionalDate(d.validFrom),
    validUntil: parseOptionalDate(d.validUntil),
    retentionFeeDue: parseOptionalDate(d.retentionFeeDue),
    regulatoryStatus: d.regulatoryStatus || 'active',
    internalNotes: d.internalNotes.trim(),
    status: d.status || 'active',
    createdBy: req.auth!.username,
    updatedBy: req.auth!.username,
  });

  await recordAuditEvent({
    action: 'licence.created',
    entityType: 'Licence',
    entityId: licence._id.toString(),
    summary: `Added licence ${licence.licenceType} (${licence.licenceNumber}) [${licence.regulatoryStatus}]`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: licence._id.toString(), item: serializeLicence(licence) }, 201);
});

adminLicencesRouter.put('/licences/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = LicenceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Invalid licence details'
    );
  }
  const d = parsed.data;
  const dateErr = validateLicenceDates(d.validFrom, d.validUntil, d.retentionFeeDue);
  if (dateErr) {
    return sendError(res, 400, 'VALIDATION_ERROR', dateErr);
  }

  const existing = await Licence.findById(req.params.id);
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Licence not found');

  const normalizedNumber = d.licenceNumber.trim();
  const duplicate = await Licence.findOne({
    _id: { $ne: existing._id },
    status: 'active',
    licenceNumber: { $regex: new RegExp(`^${escapeRegex(normalizedNumber)}$`, 'i') },
  }).lean();
  if (duplicate && existing.status === 'active') {
    return sendError(
      res,
      409,
      'DUPLICATE_LICENCE',
      `Another current licence with number "${normalizedNumber}" already exists.`
    );
  }

  existing.licenceType = d.licenceType.trim();
  existing.licenceNumber = normalizedNumber;
  existing.issuedTo = d.issuedTo.trim();
  existing.issuingAuthority = d.issuingAuthority.trim();
  existing.validFrom = parseOptionalDate(d.validFrom);
  existing.validUntil = parseOptionalDate(d.validUntil);
  existing.retentionFeeDue = parseOptionalDate(d.retentionFeeDue);
  if (d.regulatoryStatus) existing.regulatoryStatus = d.regulatoryStatus;
  existing.internalNotes = d.internalNotes.trim();
  if (d.status) existing.status = d.status;
  existing.updatedBy = req.auth!.username;
  await existing.save();

  await recordAuditEvent({
    action: 'licence.updated',
    entityType: 'Licence',
    entityId: existing._id.toString(),
    summary: `Updated licence ${existing.licenceNumber} (${existing.regulatoryStatus})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    id: existing._id.toString(),
    status: existing.status,
    regulatoryStatus: existing.regulatoryStatus,
    item: serializeLicence(existing),
  });
});

adminLicencesRouter.patch('/licences/:id/status', async (req: AuthenticatedRequest, res) => {
  const parsed = StatusPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid regulatory status');
  }
  const licence = await Licence.findById(req.params.id);
  if (!licence) return sendError(res, 404, 'NOT_FOUND', 'Licence not found');

  const prevStatus = licence.regulatoryStatus || 'active';
  licence.regulatoryStatus = parsed.data.regulatoryStatus;
  licence.updatedBy = req.auth!.username;
  await licence.save();

  await recordAuditEvent({
    action: 'licence.status_updated',
    entityType: 'Licence',
    entityId: licence._id.toString(),
    summary: `Changed licence ${licence.licenceNumber} status from ${prevStatus} to ${licence.regulatoryStatus}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { item: serializeLicence(licence) });
});

adminLicencesRouter.post(
  '/licences/:id/move-to-previous',
  async (req: AuthenticatedRequest, res) => {
    const parsed = MoveToPreviousSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Please select a valid reason');
    }
    const licence = await Licence.findById(req.params.id);
    if (!licence) return sendError(res, 404, 'NOT_FOUND', 'Licence not found');

    if (licence.status === 'archived') {
      return sendError(res, 400, 'ALREADY_PREVIOUS', 'Licence is already in previous records');
    }

    const isCurrentlyPublic =
      licence.status === 'active' && (licence.regulatoryStatus || 'active') === 'active';
    if (isCurrentlyPublic) {
      const otherPublicCount = await Licence.countDocuments({
        _id: { $ne: licence._id },
        status: 'active',
        $or: [{ regulatoryStatus: 'active' }, { regulatoryStatus: { $exists: false } }],
      });
      if (otherPublicCount === 0 && !parsed.data.confirmLastLicence) {
        return sendError(
          res,
          409,
          'LAST_PUBLIC_LICENCE',
          'This is the last active licence displayed on the public website. Confirm to move it to previous records.'
        );
      }
    }

    licence.status = 'archived';
    licence.archivedAt = new Date();
    licence.archivedBy = req.auth!.username;
    licence.archivedReason = parsed.data.reason;
    licence.archivedNotes = parsed.data.notes || '';
    licence.updatedBy = req.auth!.username;
    await licence.save();

    await recordAuditEvent({
      action: 'licence.moved_to_previous',
      entityType: 'Licence',
      entityId: licence._id.toString(),
      summary: `Moved licence ${licence.licenceNumber} to previous records (${parsed.data.reason})`,
      actor: req.auth!.username,
      requestId: getRequestId(req),
    });

    return sendSuccess(res, { item: serializeLicence(licence) });
  }
);

adminLicencesRouter.post('/licences/:id/restore', async (req: AuthenticatedRequest, res) => {
  const licence = await Licence.findById(req.params.id);
  if (!licence) return sendError(res, 404, 'NOT_FOUND', 'Licence not found');

  if (licence.status === 'active') {
    return sendError(res, 400, 'ALREADY_CURRENT', 'Licence is already in current licences');
  }

  const duplicate = await Licence.findOne({
    _id: { $ne: licence._id },
    status: 'active',
    licenceNumber: { $regex: new RegExp(`^${escapeRegex(licence.licenceNumber.trim())}$`, 'i') },
  }).lean();
  if (duplicate) {
    return sendError(
      res,
      409,
      'DUPLICATE_LICENCE',
      `Cannot restore: a current licence with number "${licence.licenceNumber}" already exists.`
    );
  }

  // Never auto-declare a restored licence as legally active/public without review
  if (!licence.regulatoryStatus || licence.regulatoryStatus === 'active') {
    licence.regulatoryStatus = 'pending_verification';
  }
  licence.status = 'active';
  licence.restoredAt = new Date();
  licence.restoredBy = req.auth!.username;
  licence.updatedBy = req.auth!.username;
  await licence.save();

  await recordAuditEvent({
    action: 'licence.restored',
    entityType: 'Licence',
    entityId: licence._id.toString(),
    summary: `Restored licence ${licence.licenceNumber} to current records as ${licence.regulatoryStatus}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { item: serializeLicence(licence) });
});

adminLicencesRouter.post(
  '/licences/:id/document',
  uploadFile.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Document file is required');
    }
    const licence = await Licence.findById(req.params.id);
    if (!licence) return sendError(res, 404, 'NOT_FOUND', 'Licence not found');
    try {
      const filename = await savePrivateDocument(req.file.buffer, 'licence');
      const isReplacing = Boolean(licence.documentFilename);

      if (licence.documentFilename) {
        licence.documentHistory = licence.documentHistory || [];
        licence.documentHistory.unshift({
          filename: licence.documentFilename,
          originalName: licence.documentMeta?.originalName || licence.documentFilename,
          mimeType: licence.documentMeta?.mimeType || 'application/octet-stream',
          sizeBytes: licence.documentMeta?.sizeBytes || 0,
          uploadedAt: licence.documentMeta?.uploadedAt || licence.updatedAt,
          uploadedBy: licence.documentMeta?.uploadedBy || licence.updatedBy,
        });
      }

      licence.documentFilename = filename;
      licence.documentMeta = {
        originalName: path.basename(req.file.originalname || filename),
        mimeType: req.file.mimetype || 'application/octet-stream',
        sizeBytes: req.file.size || req.file.buffer.length,
        uploadedAt: new Date(),
        uploadedBy: req.auth!.username,
      };
      licence.updatedBy = req.auth!.username;
      await licence.save();

      await recordAuditEvent({
        action: isReplacing ? 'licence.document_replaced' : 'licence.document_uploaded',
        entityType: 'Licence',
        entityId: licence._id.toString(),
        summary: `${isReplacing ? 'Replaced' : 'Uploaded'} private document for licence ${licence.licenceNumber}`,
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        hasDocument: true,
        documentMeta: licence.documentMeta,
        item: serializeLicence(licence),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_DOCUMENT',
        err instanceof Error ? err.message : 'Unable to save document'
      );
    }
  }
);

adminLicencesRouter.get('/licences/:id/document', async (req, res) => {
  const licence = await Licence.findById(req.params.id);
  if (!licence || !licence.documentFilename) {
    return sendError(res, 404, 'NOT_FOUND', 'Private licence document not found');
  }

  const requestedFile =
    typeof req.query.file === 'string' && req.query.file.trim() ? req.query.file.trim() : null;

  let targetFilename = licence.documentFilename;
  let originalName = licence.documentMeta?.originalName || targetFilename;

  if (requestedFile && requestedFile !== licence.documentFilename) {
    const historyEntry = (licence.documentHistory || []).find((h) => h.filename === requestedFile);
    if (!historyEntry) {
      return sendError(res, 404, 'NOT_FOUND', 'Document version not found');
    }
    targetFilename = historyEntry.filename;
    originalName = historyEntry.originalName || historyEntry.filename;
  }

  if (targetFilename.startsWith('cld:')) {
    const parts = targetFilename.split(':');
    const resType = parts[1] === 'raw' ? 'raw' : 'image';
    const hasFormat = parts.length >= 4 && !parts[2].includes('/');
    const format = hasFormat ? parts[2] : undefined;
    const publicId = (hasFormat ? parts.slice(3) : parts.slice(2)).join(':');
    const signedUrl = getSignedPrivateAssetUrl(publicId, resType, format);
    if (!signedUrl) return sendError(res, 503, 'CLOUDINARY_UNAVAILABLE', 'Private storage unavailable');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.redirect(302, signedUrl);
  }
  const safePath = resolveSafeUploadPath('private', targetFilename);
  if (!safePath) return sendError(res, 400, 'INVALID_FILENAME', 'Invalid file');
  try {
    await fs.access(safePath);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const safeDownloadName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeDownloadName}"`);
    return res.sendFile(safePath);
  } catch {
    return sendError(res, 404, 'NOT_FOUND', 'Document file missing');
  }
});

// Pharmacists
const uploadPhotoFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const DayTimingSchema = z.object({
  enabled: z.boolean(),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
});

const DutyScheduleInputSchema = z
  .object({
    mode: z.enum(['same', 'custom']).default('same'),
    workingDays: z.array(z.string()).default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).default('09:00'),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).default('17:00'),
    dayTimings: z.record(z.string(), DayTimingSchema).default({}),
    showOnPublicWebsite: z.boolean().default(true),
  })
  .nullable()
  .optional();

const PharmacistSchema = z.object({
  name: zCleanString({ min: 2, max: 120, message: 'Pharmacist name is required' }),
  registrationNumber: zCleanString({ min: 2, max: 120, message: 'Registration number is required' }),
  registrationCouncil: zCleanString({ max: 160 }).default(''),
  qualification: zCleanString({ min: 2, max: 120, message: 'Qualification is required' }).default('D.Pharm'),
  dutyHours: zCleanString({ max: 300 }).default(''),
  dutySchedule: DutyScheduleInputSchema,
  appointmentStatus: z.enum(['active', 'inactive', 'archived']).default('active'),
  appointedDate: z.string().optional().nullable(),
  registrationIssueDate: z.string().optional().nullable(),
  registrationRenewalDate: z.string().optional().nullable(),
  internalNotes: zCleanMultiline({ max: 1000 }).default(''),
});

const MarkFormerSchema = z.object({
  lastWorkingDate: z.string().optional().nullable(),
  reason: z.string().trim().max(300).optional().default(''),
  confirmLastPharmacist: z.boolean().optional().default(false),
});

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

const ORDERED_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_FULL_EN: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

function summarizeDutySchedule(schedule: z.infer<typeof DutyScheduleInputSchema>): string {
  if (!schedule) return '';
  if (schedule.mode === 'same') {
    const days = ORDERED_DAYS.filter((d) => schedule.workingDays.includes(d));
    if (days.length === 0) return 'Weekly Off';
    const timeRange = `${formatTime12h(schedule.startTime)} – ${formatTime12h(schedule.endTime)}`;
    if (days.length === 7) return `Daily · ${timeRange}`;
    if (days.length === 6 && !days.includes('Sun')) {
      return `Monday – Saturday · ${timeRange}`;
    }
    if (days.length === 5 && !days.includes('Sat') && !days.includes('Sun')) {
      return `Monday – Friday · ${timeRange}`;
    }
    return `${days.map((d) => DAY_FULL_EN[d] || d).join(', ')} · ${timeRange}`;
  }
  const activeEntries = ORDERED_DAYS.filter((d) => schedule.dayTimings[d]?.enabled).map(
    (d) =>
      `${d}: ${formatTime12h(schedule.dayTimings[d].start)}–${formatTime12h(
        schedule.dayTimings[d].end
      )}`
  );
  return activeEntries.length > 0 ? activeEntries.join(' · ') : 'Weekly Off';
}

function suggestCouncilFromSettings(stateName?: string, statePin?: string): string {
  const combined = `${stateName || ''} ${statePin || ''}`.toLowerCase();
  if (combined.includes('uttar pradesh') || combined.includes('u.p') || /\b2[0-8]\d{4}\b/.test(combined)) {
    return 'Uttar Pradesh Pharmacy Council';
  }
  if (combined.includes('delhi')) return 'Delhi Pharmacy Council';
  if (combined.includes('maharashtra')) return 'Maharashtra State Pharmacy Council';
  if (combined.includes('karnataka')) return 'Karnataka State Pharmacy Council';
  return stateName ? `${stateName.trim()} Pharmacy Council` : 'Uttar Pradesh Pharmacy Council';
}

function serializePharmacist(p: {
  _id: { toString(): string };
  name: string;
  registrationNumber: string;
  registrationCouncil?: string;
  qualification: string;
  dutyHours?: string;
  dutySchedule?: IDutySchedule | null;
  photoFilename?: string | null;
  appointmentStatus: 'active' | 'inactive' | 'archived';
  appointedDate?: Date | null;
  leftDate?: Date | null;
  leftReason?: string;
  reappointedAt?: Date | null;
  employmentHistory?: { action: string; date: Date; reason?: string; actor: string }[];
  registrationIssueDate?: Date | null;
  registrationRenewalDate?: Date | null;
  internalNotes?: string;
  privateDocumentFilename?: string | null;
  privateDocumentMeta?: {
    originalName?: string;
    mimeType?: string;
    sizeBytes?: number;
    uploadedAt?: Date;
    uploadedBy?: string;
  } | null;
  updatedBy: string;
  updatedAt: Date;
  createdAt?: Date;
}) {
  const versionTs = p.updatedAt ? new Date(p.updatedAt).getTime() : Date.now();
  return {
    id: p._id.toString(),
    name: p.name,
    nameHi: (p as { nameHi?: string }).nameHi || '',
    nameMr: (p as { nameMr?: string }).nameMr || '',
    registrationNumber: p.registrationNumber,
    registrationCouncil: p.registrationCouncil || '',
    qualification: p.qualification,
    dutyHours: p.dutyHours || '',
    dutySchedule: p.dutySchedule || null,
    photoUrl: p.photoFilename
      ? p.photoFilename.startsWith('http')
        ? p.photoFilename
        : `${resolvePublicImageUrl(p.photoFilename)}?v=${versionTs}`
      : null,
    appointmentStatus: p.appointmentStatus,
    appointedDate: p.appointedDate || null,
    leftDate: p.leftDate || null,
    leftReason: p.leftReason || '',
    reappointedAt: p.reappointedAt || null,
    employmentHistory: (p.employmentHistory || []).map((e) => ({
      action: e.action,
      date: e.date,
      reason: e.reason || '',
      actor: e.actor,
    })),
    registrationIssueDate: p.registrationIssueDate || null,
    registrationRenewalDate: p.registrationRenewalDate || null,
    internalNotes: p.internalNotes || '',
    hasCertificate: Boolean(p.privateDocumentFilename),
    privateDocumentMeta: p.privateDocumentFilename
      ? {
          originalName: p.privateDocumentMeta?.originalName || p.privateDocumentFilename,
          mimeType: p.privateDocumentMeta?.mimeType || 'application/octet-stream',
          sizeBytes: p.privateDocumentMeta?.sizeBytes || 0,
          uploadedAt: p.privateDocumentMeta?.uploadedAt || p.updatedAt,
          uploadedBy: p.privateDocumentMeta?.uploadedBy || p.updatedBy,
        }
      : null,
    updatedBy: p.updatedBy,
    updatedAt: p.updatedAt,
    createdAt: p.createdAt || p.updatedAt,
  };
}

adminLicencesRouter.get('/pharmacists', async (_req, res) => {
  const [items, settings] = await Promise.all([
    Pharmacist.find().sort({ appointmentStatus: 1, createdAt: -1 }).lean(),
    StoreSettings.findOne({ key: 'primary' })
      .select('stateName statePin openingHours weeklySchedule')
      .lean(),
  ]);

  return sendSuccess(res, {
    items: items.map(serializePharmacist),
    suggestedCouncil: suggestCouncilFromSettings(settings?.stateName, settings?.statePin),
    storeOpeningHours: {
      openingHours: settings?.openingHours || '',
      schedule: settings?.weeklySchedule || null,
    },
  });
});

adminLicencesRouter.post('/pharmacists', async (req: AuthenticatedRequest, res) => {
  const parsed = PharmacistSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Invalid pharmacist details'
    );
  }
  const d = parsed.data;

  const issueDate = parseOptionalDate(d.registrationIssueDate);
  const renewalDate = parseOptionalDate(d.registrationRenewalDate);
  if (issueDate && renewalDate && renewalDate < issueDate) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Registration renewal date cannot be earlier than issue date'
    );
  }

  const normalizedReg = d.registrationNumber.trim();
  const normalizedCouncil = d.registrationCouncil.trim();
  const dupQuery: Record<string, unknown> = {
    appointmentStatus: { $in: ['active', 'inactive'] },
    registrationNumber: { $regex: new RegExp(`^${escapeRegex(normalizedReg)}$`, 'i') },
  };
  if (normalizedCouncil) {
    dupQuery.registrationCouncil = {
      $regex: new RegExp(`^${escapeRegex(normalizedCouncil)}$`, 'i'),
    };
  }
  const duplicate = await Pharmacist.findOne(dupQuery).lean();
  if (duplicate) {
    return sendError(
      res,
      409,
      'DUPLICATE_REGISTRATION',
      `A current pharmacist with registration number "${normalizedReg}" is already recorded.`
    );
  }

  const computedDuty = d.dutySchedule ? summarizeDutySchedule(d.dutySchedule) : d.dutyHours.trim();
  const [syncedName, syncedNameMr] = await Promise.all([
    syncBilingualField({
      sourceText: d.name.trim(),
      mode: 'transliterate',
    }),
    syncMarathiField({
      sourceText: d.name.trim(),
      mode: 'transliterate',
    }),
  ]);

  const pharmacist = await Pharmacist.create({
    name: d.name.trim(),
    nameHi: syncedName.hindi,
    nameMr: syncedNameMr.marathi,
    translations: { name: syncedName.meta, nameMr: syncedNameMr.meta },
    registrationNumber: normalizedReg,
    registrationCouncil: normalizedCouncil,
    qualification: d.qualification.trim(),
    dutyHours: computedDuty,
    dutySchedule: d.dutySchedule || null,
    appointmentStatus: d.appointmentStatus,
    appointedDate: parseOptionalDate(d.appointedDate),
    registrationIssueDate: issueDate,
    registrationRenewalDate: renewalDate,
    internalNotes: d.internalNotes.trim(),
    employmentHistory: [
      {
        action: 'appointed',
        date: parseOptionalDate(d.appointedDate) || new Date(),
        actor: req.auth!.username,
      },
    ],
    createdBy: req.auth!.username,
    updatedBy: req.auth!.username,
  });

  await recordAuditEvent({
    action: 'pharmacist.created',
    entityType: 'Pharmacist',
    entityId: pharmacist._id.toString(),
    summary: `Added pharmacist ${pharmacist.name} (${pharmacist.registrationNumber})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(
    res,
    { id: pharmacist._id.toString(), item: serializePharmacist(pharmacist) },
    201
  );
});

adminLicencesRouter.put('/pharmacists/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = PharmacistSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Invalid pharmacist details'
    );
  }
  const d = parsed.data;
  const existing = await Pharmacist.findById(req.params.id);
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Pharmacist not found');

  const issueDate = parseOptionalDate(d.registrationIssueDate);
  const renewalDate = parseOptionalDate(d.registrationRenewalDate);
  if (issueDate && renewalDate && renewalDate < issueDate) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Registration renewal date cannot be earlier than issue date'
    );
  }

  const normalizedReg = d.registrationNumber.trim();
  const normalizedCouncil = d.registrationCouncil.trim();
  if (existing.appointmentStatus !== 'archived') {
    const dupQuery: Record<string, unknown> = {
      _id: { $ne: existing._id },
      appointmentStatus: { $in: ['active', 'inactive'] },
      registrationNumber: { $regex: new RegExp(`^${escapeRegex(normalizedReg)}$`, 'i') },
    };
    if (normalizedCouncil) {
      dupQuery.registrationCouncil = {
        $regex: new RegExp(`^${escapeRegex(normalizedCouncil)}$`, 'i'),
      };
    }
    const duplicate = await Pharmacist.findOne(dupQuery).lean();
    if (duplicate) {
      return sendError(
        res,
        409,
        'DUPLICATE_REGISTRATION',
        `Another current pharmacist with registration number "${normalizedReg}" already exists.`
      );
    }
  }

  const computedDuty = d.dutySchedule ? summarizeDutySchedule(d.dutySchedule) : d.dutyHours.trim();

  const existingTrans = (existing.translations as TranslationMetaMap | undefined) || {};
  const [syncedName, syncedNameMr] = await Promise.all([
    syncBilingualField({
      sourceText: d.name.trim(),
      currentHindi: existing.nameHi,
      meta: existingTrans.name,
      mode: 'transliterate',
    }),
    syncMarathiField({
      sourceText: d.name.trim(),
      currentMarathi: existing.nameMr,
      meta: existingTrans.nameMr,
      mode: 'transliterate',
    }),
  ]);

  existing.name = d.name.trim();
  existing.nameHi = syncedName.hindi;
  existing.nameMr = syncedNameMr.marathi;
  existing.translations = { ...existingTrans, name: syncedName.meta, nameMr: syncedNameMr.meta };
  existing.registrationNumber = normalizedReg;
  existing.registrationCouncil = normalizedCouncil;
  existing.qualification = d.qualification.trim();
  existing.dutyHours = computedDuty;
  if (d.dutySchedule !== undefined) existing.dutySchedule = d.dutySchedule || null;
  existing.appointmentStatus = d.appointmentStatus;
  existing.appointedDate = parseOptionalDate(d.appointedDate);
  existing.registrationIssueDate = issueDate;
  existing.registrationRenewalDate = renewalDate;
  existing.internalNotes = d.internalNotes.trim();
  existing.updatedBy = req.auth!.username;
  await existing.save();

  await recordAuditEvent({
    action: 'pharmacist.updated',
    entityType: 'Pharmacist',
    entityId: existing._id.toString(),
    summary: `Updated pharmacist ${existing.name} (${existing.appointmentStatus})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, {
    id: existing._id.toString(),
    appointmentStatus: existing.appointmentStatus,
    item: serializePharmacist(existing),
  });
});

adminLicencesRouter.post(
  '/pharmacists/:id/photo',
  uploadPhotoFile.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Photo image file is required');
    }
    const pharmacist = await Pharmacist.findById(req.params.id);
    if (!pharmacist) return sendError(res, 404, 'NOT_FOUND', 'Pharmacist not found');

    try {
      const filename = await savePublicImage(req.file.buffer, 'pharmacist');
      pharmacist.photoFilename = filename;
      pharmacist.updatedBy = req.auth!.username;
      await pharmacist.save();

      await recordAuditEvent({
        action: 'pharmacist.photo_updated',
        entityType: 'Pharmacist',
        entityId: pharmacist._id.toString(),
        summary: `Updated photo for pharmacist ${pharmacist.name}`,
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        photoUrl: filename.startsWith('http')
          ? filename
          : `${resolvePublicImageUrl(filename)}?v=${Date.now()}`,
        item: serializePharmacist(pharmacist),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_IMAGE',
        err instanceof Error ? err.message : 'Unable to process photo'
      );
    }
  }
);

adminLicencesRouter.delete('/pharmacists/:id/photo', async (req: AuthenticatedRequest, res) => {
  const pharmacist = await Pharmacist.findById(req.params.id);
  if (!pharmacist) return sendError(res, 404, 'NOT_FOUND', 'Pharmacist not found');

  pharmacist.photoFilename = null;
  pharmacist.updatedBy = req.auth!.username;
  await pharmacist.save();

  await recordAuditEvent({
    action: 'pharmacist.photo_removed',
    entityType: 'Pharmacist',
    entityId: pharmacist._id.toString(),
    summary: `Removed photo for pharmacist ${pharmacist.name}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { item: serializePharmacist(pharmacist) });
});

adminLicencesRouter.post(
  '/pharmacists/:id/certificate',
  uploadFile.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Certificate file is required');
    }
    const pharmacist = await Pharmacist.findById(req.params.id);
    if (!pharmacist) return sendError(res, 404, 'NOT_FOUND', 'Pharmacist not found');

    try {
      const filename = await savePrivateDocument(req.file.buffer, 'pharmacist-doc');
      const isReplacing = Boolean(pharmacist.privateDocumentFilename);
      pharmacist.privateDocumentFilename = filename;
      pharmacist.privateDocumentMeta = {
        originalName: path.basename(req.file.originalname || filename),
        mimeType: req.file.mimetype || 'application/octet-stream',
        sizeBytes: req.file.size || req.file.buffer.length,
        uploadedAt: new Date(),
        uploadedBy: req.auth!.username,
      };
      pharmacist.updatedBy = req.auth!.username;
      await pharmacist.save();

      await recordAuditEvent({
        action: isReplacing ? 'pharmacist.certificate_replaced' : 'pharmacist.certificate_uploaded',
        entityType: 'Pharmacist',
        entityId: pharmacist._id.toString(),
        summary: `${isReplacing ? 'Replaced' : 'Uploaded'} registration certificate for ${pharmacist.name}`,
        actor: req.auth!.username,
        requestId: getRequestId(req),
      });

      return sendSuccess(res, {
        hasCertificate: true,
        item: serializePharmacist(pharmacist),
      });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_DOCUMENT',
        err instanceof Error ? err.message : 'Unable to save certificate'
      );
    }
  }
);

adminLicencesRouter.get('/pharmacists/:id/certificate', async (req, res) => {
  const pharmacist = await Pharmacist.findById(req.params.id);
  if (!pharmacist || !pharmacist.privateDocumentFilename) {
    return sendError(res, 404, 'NOT_FOUND', 'Registration certificate not found');
  }
  if (pharmacist.privateDocumentFilename.startsWith('cld:')) {
    const parts = pharmacist.privateDocumentFilename.split(':');
    const resType = parts[1] === 'raw' ? 'raw' : 'image';
    const hasFormat = parts.length >= 4 && !parts[2].includes('/');
    const format = hasFormat ? parts[2] : undefined;
    const publicId = (hasFormat ? parts.slice(3) : parts.slice(2)).join(':');
    const signedUrl = getSignedPrivateAssetUrl(publicId, resType, format);
    if (!signedUrl) return sendError(res, 503, 'CLOUDINARY_UNAVAILABLE', 'Private storage unavailable');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.redirect(302, signedUrl);
  }
  const safePath = resolveSafeUploadPath('private', pharmacist.privateDocumentFilename);
  if (!safePath) return sendError(res, 400, 'INVALID_FILENAME', 'Invalid file');
  try {
    await fs.access(safePath);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const safeName = (
      pharmacist.privateDocumentMeta?.originalName || pharmacist.privateDocumentFilename
    ).replace(/[^a-zA-Z0-9._-]/g, '_');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    return res.sendFile(safePath);
  } catch {
    return sendError(res, 404, 'NOT_FOUND', 'Certificate file missing');
  }
});

adminLicencesRouter.post(
  '/pharmacists/:id/mark-former',
  async (req: AuthenticatedRequest, res) => {
    const parsed = MarkFormerSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid details');
    }
    const pharmacist = await Pharmacist.findById(req.params.id);
    if (!pharmacist) return sendError(res, 404, 'NOT_FOUND', 'Pharmacist not found');
    if (pharmacist.appointmentStatus === 'archived') {
      return sendError(res, 400, 'ALREADY_FORMER', 'Pharmacist is already marked as former');
    }

    const otherCurrentCount = await Pharmacist.countDocuments({
      _id: { $ne: pharmacist._id },
      appointmentStatus: 'active',
    });
    if (otherCurrentCount === 0 && !parsed.data.confirmLastPharmacist) {
      return sendError(
        res,
        409,
        'LAST_PUBLIC_PHARMACIST',
        'This is the last current pharmacist displayed on the public website. Confirm if you still want to mark them as former.'
      );
    }

    const leftDate = parseOptionalDate(parsed.data.lastWorkingDate) || new Date();
    pharmacist.appointmentStatus = 'archived';
    pharmacist.leftDate = leftDate;
    pharmacist.leftReason = parsed.data.reason || '';
    pharmacist.employmentHistory = pharmacist.employmentHistory || [];
    pharmacist.employmentHistory.push({
      action: 'marked_former',
      date: leftDate,
      reason: parsed.data.reason || '',
      actor: req.auth!.username,
    });
    pharmacist.updatedBy = req.auth!.username;
    await pharmacist.save();

    await recordAuditEvent({
      action: 'pharmacist.marked_former',
      entityType: 'Pharmacist',
      entityId: pharmacist._id.toString(),
      summary: `Marked ${pharmacist.name} as former pharmacist`,
      actor: req.auth!.username,
      requestId: getRequestId(req),
    });

    return sendSuccess(res, { item: serializePharmacist(pharmacist) });
  }
);

adminLicencesRouter.post('/pharmacists/:id/reappoint', async (req: AuthenticatedRequest, res) => {
  const pharmacist = await Pharmacist.findById(req.params.id);
  if (!pharmacist) return sendError(res, 404, 'NOT_FOUND', 'Pharmacist not found');
  if (pharmacist.appointmentStatus === 'active') {
    return sendError(res, 400, 'ALREADY_CURRENT', 'Pharmacist is already active');
  }

  const duplicate = await Pharmacist.findOne({
    _id: { $ne: pharmacist._id },
    appointmentStatus: { $in: ['active', 'inactive'] },
    registrationNumber: {
      $regex: new RegExp(`^${escapeRegex(pharmacist.registrationNumber.trim())}$`, 'i'),
    },
  }).lean();
  if (duplicate) {
    return sendError(
      res,
      409,
      'DUPLICATE_REGISTRATION',
      `Cannot reappoint: another current pharmacist holds registration "${pharmacist.registrationNumber}".`
    );
  }

  const now = new Date();
  pharmacist.appointmentStatus = 'active';
  pharmacist.reappointedAt = now;
  pharmacist.employmentHistory = pharmacist.employmentHistory || [];
  pharmacist.employmentHistory.push({
    action: 'reappointed',
    date: now,
    actor: req.auth!.username,
  });
  pharmacist.updatedBy = req.auth!.username;
  await pharmacist.save();

  await recordAuditEvent({
    action: 'pharmacist.reappointed',
    entityType: 'Pharmacist',
    entityId: pharmacist._id.toString(),
    summary: `Reappointed pharmacist ${pharmacist.name}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { item: serializePharmacist(pharmacist) });
});
