import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AdminUser } from '../models/AdminUser.js';
import { Session } from '../models/Session.js';
import {
  AuthenticatedRequest,
  requireAdminAuth,
  SESSION_COOKIE_NAME,
} from '../middleware/auth.js';
import { recordAuditEvent } from '../services/audit.js';
import { getRequestId, sendError, sendSuccess } from '../utils/response.js';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../utils/security.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    sendError(res, 429, 'RATE_LIMITED', 'Too many login attempts. Please wait and try again.');
  },
});

const LoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(10, 'New password must be at least 10 characters')
    .max(128, 'Password too long'),
});

function setSessionCookie(res: import('express').Response, rawToken: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

authRouter.post('/login', loginLimiter, async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Username and password are required');
  }

  const username = parsed.data.username.toLowerCase();
  const admin = await AdminUser.findOne({ username });
  if (!admin || admin.isActive === false) {
    return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid username or password or account disabled');
  }

  const ok = await verifyPassword(parsed.data.password, admin.passwordHash);
  if (!ok) {
    return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid username or password');
  }

  const rawSid = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSid, env.SESSION_SECRET);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  await Session.create({
    tokenHash,
    csrfToken,
    adminId: admin._id,
    username: admin.username,
    userAgent: (req.header('User-Agent') || '').slice(0, 200),
    ip: req.ip || '',
    expiresAt,
  });

  admin.lastLoginAt = new Date();
  await admin.save();

  await recordAuditEvent({
    action: 'auth.login',
    entityType: 'AdminUser',
    entityId: admin._id.toString(),
    summary: `Admin ${admin.username} signed in`,
    actor: admin.username,
    requestId: getRequestId(req),
  });

  setSessionCookie(res, rawSid, expiresAt);

  return sendSuccess(res, {
    user: {
      id: admin._id.toString(),
      username: admin.username,
      displayName: admin.displayName,
      mustChangePassword: admin.mustChangePassword,
    },
    csrfToken,
    expiresAt: expiresAt.toISOString(),
  });
});

authRouter.get('/me', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const admin = await AdminUser.findById(req.auth!.adminId).select('-passwordHash');
  if (!admin) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Admin account not found');
  }
  return sendSuccess(res, {
    user: {
      id: admin._id.toString(),
      username: admin.username,
      displayName: admin.displayName,
      role: admin.role || 'owner',
      preferredLanguage: admin.preferredLanguage || 'en',
      mustChangePassword: admin.mustChangePassword,
      lastLoginAt: admin.lastLoginAt,
    },
    csrfToken: req.auth!.csrfToken,
  });
});

authRouter.patch('/language', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const lang = req.body?.language === 'hi' ? 'hi' : 'en';
  await AdminUser.findByIdAndUpdate(req.auth!.adminId, { preferredLanguage: lang });
  return sendSuccess(res, { preferredLanguage: lang });
});

authRouter.post('/logout', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  await Session.findByIdAndUpdate(req.auth!.sessionId, { revokedAt: new Date() });
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });

  await recordAuditEvent({
    action: 'auth.logout',
    entityType: 'Session',
    entityId: req.auth!.sessionId,
    summary: `Admin ${req.auth!.username} signed out`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { loggedOut: true });
});

authRouter.post('/change-password', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = ChangePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fields[issue.path.join('.')] = issue.message;
    }
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid password input', fields);
  }

  const admin = await AdminUser.findById(req.auth!.adminId);
  if (!admin) {
    return sendError(res, 404, 'NOT_FOUND', 'Admin account not found');
  }

  const valid = await verifyPassword(parsed.data.currentPassword, admin.passwordHash);
  if (!valid) {
    return sendError(res, 400, 'INVALID_PASSWORD', 'Current password is incorrect', {
      currentPassword: 'Current password is incorrect',
    });
  }

  admin.passwordHash = await hashPassword(parsed.data.newPassword);
  admin.mustChangePassword = false;
  await admin.save();

  // Rotate session & revoke all other sessions
  await Session.updateMany(
    { adminId: admin._id, _id: { $ne: req.auth!.sessionId }, revokedAt: null },
    { revokedAt: new Date() }
  );

  await recordAuditEvent({
    action: 'auth.password_changed',
    entityType: 'AdminUser',
    entityId: admin._id.toString(),
    summary: `Admin ${admin.username} changed password and revoked other sessions`,
    actor: admin.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { changed: true });
});

authRouter.post('/revoke-sessions', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const result = await Session.updateMany(
    { adminId: req.auth!.adminId, _id: { $ne: req.auth!.sessionId }, revokedAt: null },
    { revokedAt: new Date() }
  );

  await recordAuditEvent({
    action: 'auth.sessions_revoked',
    entityType: 'Session',
    entityId: req.auth!.sessionId,
    summary: `Revoked ${result.modifiedCount} other active sessions`,
    actor: req.auth!.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(res, { revokedCount: result.modifiedCount });
});

const OwnerSetupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, ., _, -'),
  displayName: z.string().trim().min(2, 'Display name is required').max(80),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128, 'Password too long'),
});

authRouter.get('/setup-status', async (_req, res) => {
  const ownerExists = await AdminUser.exists({ role: 'owner', isActive: true });
  return sendSuccess(res, { ownerInitialized: Boolean(ownerExists) });
});

authRouter.post('/setup-owner', loginLimiter, async (req, res) => {
  const ownerExists = await AdminUser.exists({ role: 'owner', isActive: true });
  if (ownerExists) {
    return sendError(
      res,
      403,
      'SETUP_DISABLED',
      'Initial owner account has already been created. Sign in instead.'
    );
  }

  const parsed = OwnerSetupSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Invalid owner setup details'
    );
  }

  const username = parsed.data.username.toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);
  const owner = await AdminUser.create({
    username,
    displayName: parsed.data.displayName,
    role: 'owner',
    passwordHash,
    mustChangePassword: false,
    isActive: true,
  });

  await recordAuditEvent({
    action: 'auth.owner_initialized',
    entityType: 'AdminUser',
    entityId: owner._id.toString(),
    summary: `Initialized first store owner account (${owner.username})`,
    actor: owner.username,
    requestId: getRequestId(req),
  });

  return sendSuccess(
    res,
    { id: owner._id.toString(), username: owner.username, role: owner.role },
    201
  );
});
