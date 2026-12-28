import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AuthenticatedRequest, requireAdminAuth } from '../../middleware/auth.js';
import { Category } from '../../models/Category.js';
import { recordAuditEvent } from '../../services/audit.js';
import { resolvePublicImageUrl, savePublicImage } from '../../services/uploads.js';
import { getRequestId, sendError, sendSuccess } from '../../utils/response.js';
import { zCleanString } from '../../utils/normalize.js';
import { syncBilingualField, syncMarathiField, TranslationMetaMap } from '../../services/translation.js';

export const adminCategoriesRouter = Router();
adminCategoriesRouter.use(requireAdminAuth);

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const CategorySchema = z.object({
  name: zCleanString({ min: 2, max: 120, message: 'Category name is required' }),
  nameHindi: zCleanString({ max: 120 }).default(''),
  nameMarathi: zCleanString({ max: 120 }).default(''),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens')
    .optional(),
  image: z.string().trim().max(500).default(''),
  backgroundColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Background color must be a 6-digit hex color')
    .default('#F3F8F5'),
  displayOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

adminCategoriesRouter.get('/categories', async (_req, res) => {
  const items = await Category.find().sort({ displayOrder: 1, name: 1 }).lean();
  return sendSuccess(res, {
    items: items.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      nameHindi: c.nameHindi,
      nameMarathi: (c as { nameMarathi?: string }).nameMarathi || '',
      slug: c.slug,
      image: c.image,
      backgroundColor: c.backgroundColor,
      displayOrder: c.displayOrder,
      isFeatured: c.isFeatured,
      isActive: c.isActive,
      updatedBy: c.updatedBy,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
  });
});

adminCategoriesRouter.post('/categories', async (req: AuthenticatedRequest, res) => {
  const parsed = CategorySchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid category input');
  }
  const d = parsed.data;
  const slug = d.slug || toSlug(d.name);
  const exists = await Category.findOne({ slug });
  if (exists) {
    return sendError(res, 409, 'DUPLICATE_SLUG', `Category slug "${slug}" already exists`);
  }

  const [syncedName, syncedNameMr] = await Promise.all([
    syncBilingualField({
      sourceText: d.name,
      incomingHindi: d.nameHindi || undefined,
      mode: 'translate',
    }),
    syncMarathiField({
      sourceText: d.name,
      incomingMarathi: d.nameMarathi || undefined,
      mode: 'translate',
    }),
  ]);

  const cat = await Category.create({
    ...d,
    nameHindi: syncedName.hindi,
    nameMarathi: syncedNameMr.marathi,
    translations: { name: syncedName.meta, nameMr: syncedNameMr.meta },
    slug,
    updatedBy: req.auth!.username,
  });

  await recordAuditEvent({
    action: 'category.created',
    entityType: 'Category',
    entityId: cat._id.toString(),
    summary: `Created category ${cat.name} (${cat.slug})`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: cat._id.toString(), slug: cat.slug }, 201);
});

adminCategoriesRouter.patch('/categories/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = CategorySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid category update');
  }

  const existing = await Category.findById(req.params.id);
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Category not found');

  const nextName = parsed.data.name ?? existing.name;
  const existingTrans = (existing.translations as TranslationMetaMap | undefined) || {};
  const [syncedName, syncedNameMr] = await Promise.all([
    syncBilingualField({
      sourceText: nextName,
      currentHindi: existing.nameHindi,
      incomingHindi: parsed.data.nameHindi,
      meta: existingTrans.name,
      mode: 'translate',
    }),
    syncMarathiField({
      sourceText: nextName,
      currentMarathi: existing.nameMarathi,
      incomingMarathi: parsed.data.nameMarathi,
      meta: existingTrans.nameMr,
      mode: 'translate',
    }),
  ]);

  Object.assign(existing, parsed.data, {
    nameHindi: syncedName.hindi,
    nameMarathi: syncedNameMr.marathi,
    translations: { ...existingTrans, name: syncedName.meta, nameMr: syncedNameMr.meta },
    updatedBy: req.auth!.username,
  });
  const cat = await existing.save();

  await recordAuditEvent({
    action: 'category.updated',
    entityType: 'Category',
    entityId: cat._id.toString(),
    summary: `Updated category ${cat.name}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { id: cat._id.toString() });
});

adminCategoriesRouter.delete('/categories/:id', async (req: AuthenticatedRequest, res) => {
  const deleted = await Category.findByIdAndDelete(req.params.id);
  if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Category not found');

  await recordAuditEvent({
    action: 'category.deleted',
    entityType: 'Category',
    entityId: String(req.params.id),
    summary: `Deleted category ${deleted.name}`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { deleted: true });
});

adminCategoriesRouter.post(
  '/categories/:id/image',
  uploadImage.single('file'),
  async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      return sendError(res, 400, 'FILE_REQUIRED', 'Category image file is required');
    }
    const cat = await Category.findById(req.params.id);
    if (!cat) return sendError(res, 404, 'NOT_FOUND', 'Category not found');

    try {
      const saved = await savePublicImage(req.file.buffer, 'category');
      cat.image = resolvePublicImageUrl(saved);
      cat.updatedBy = req.auth!.username;
      await cat.save();
      return sendSuccess(res, { image: cat.image });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_IMAGE',
        err instanceof Error ? err.message : 'Unable to process image'
      );
    }
  }
);
