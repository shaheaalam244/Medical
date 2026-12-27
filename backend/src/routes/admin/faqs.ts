import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, requireAdminAuth } from '../../middleware/auth.js';
import { FAQ } from '../../models/FAQ.js';
import { recordAuditEvent } from '../../services/audit.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';
import { zCleanString } from '../../utils/normalize.js';
import { syncBilingualField, TranslationMetaMap } from '../../services/translation.js';

export const adminFaqsRouter = Router();
adminFaqsRouter.use(requireAdminAuth);

const FaqSchema = z.object({
  questionEn: zCleanString({ min: 3, max: 300, message: 'English question is required' }),
  questionHi: zCleanString({ max: 300 }).default(''),
  answerEn: zCleanString({ min: 3, max: 1200, message: 'English answer is required' }),
  answerHi: zCleanString({ max: 1200 }).default(''),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
});

adminFaqsRouter.get('/faqs', async (_req, res) => {
  const items = await FAQ.find().sort({ sortOrder: 1, createdAt: 1 }).lean();
  return sendSuccess(res, {
    items: items.map((f) => ({
      id: f._id.toString(),
      questionEn: f.questionEn,
      questionHi: f.questionHi,
      answerEn: f.answerEn,
      answerHi: f.answerHi,
      sortOrder: f.sortOrder,
      isActive: f.isActive,
      updatedBy: f.updatedBy,
      updatedAt: f.updatedAt,
    })),
  });
});

adminFaqsRouter.post('/faqs', async (req: AuthenticatedRequest, res) => {
  const parsed = FaqSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid FAQ input');
  }
  const [qSync, aSync] = await Promise.all([
    syncBilingualField({
      sourceText: parsed.data.questionEn,
      incomingHindi: parsed.data.questionHi || undefined,
      mode: 'translate',
    }),
    syncBilingualField({
      sourceText: parsed.data.answerEn,
      incomingHindi: parsed.data.answerHi || undefined,
      mode: 'translate',
    }),
  ]);
  const faq = await FAQ.create({
    ...parsed.data,
    questionHi: qSync.hindi,
    answerHi: aSync.hindi,
    translations: { question: qSync.meta, answer: aSync.meta },
    updatedBy: req.auth!.username,
  });
  await recordAuditEvent({
    action: 'faq.created',
    entityType: 'FAQ',
    entityId: faq._id.toString(),
    summary: `Added FAQ: ${faq.questionEn}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });
  return sendSuccess(res, { id: faq._id.toString() }, 201);
});

adminFaqsRouter.put('/faqs/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = FaqSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid FAQ input');
  }
  const existing = await FAQ.findById(req.params.id);
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'FAQ not found');
  const existingTrans = (existing.translations as TranslationMetaMap | undefined) || {};
  const [qSync, aSync] = await Promise.all([
    syncBilingualField({
      sourceText: parsed.data.questionEn,
      currentHindi: existing.questionHi,
      incomingHindi: parsed.data.questionHi,
      meta: existingTrans.question,
      mode: 'translate',
    }),
    syncBilingualField({
      sourceText: parsed.data.answerEn,
      currentHindi: existing.answerHi,
      incomingHindi: parsed.data.answerHi,
      meta: existingTrans.answer,
      mode: 'translate',
    }),
  ]);
  Object.assign(existing, parsed.data, {
    questionHi: qSync.hindi,
    answerHi: aSync.hindi,
    translations: { ...existingTrans, question: qSync.meta, answer: aSync.meta },
    updatedBy: req.auth!.username,
  });
  const faq = await existing.save();
  await recordAuditEvent({
    action: 'faq.updated',
    entityType: 'FAQ',
    entityId: faq._id.toString(),
    summary: `Updated FAQ: ${faq.questionEn}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });
  return sendSuccess(res, { id: faq._id.toString() });
});

adminFaqsRouter.delete('/faqs/:id', async (req: AuthenticatedRequest, res) => {
  const deleted = await FAQ.findByIdAndDelete(req.params.id);
  if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'FAQ not found');
  await recordAuditEvent({
    action: 'faq.deleted',
    entityType: 'FAQ',
    entityId: String(req.params.id),
    summary: `Deleted FAQ: ${deleted.questionEn}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });
  return sendSuccess(res, { deleted: true });
});
