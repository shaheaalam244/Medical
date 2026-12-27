import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AdminUser, StaffRole } from '../models/AdminUser.js';
import { Session } from '../models/Session.js';
import { sendError } from '../utils/response.js';
import { hashToken } from '../utils/security.js';

export const SESSION_COOKIE_NAME = 'sp_sid';

export async function hasValidAdminSession(req: Request): Promise<boolean> {
  try {
    const rawSid = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawSid || typeof rawSid !== 'string') return false;
    const tokenHash = hashToken(rawSid, env.SESSION_SECRET);
    const session = await Session.findOne({
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select('adminId')
      .lean();
    if (!session) return false;
    const admin = await AdminUser.findById(session.adminId)
      .select('isActive mustChangePassword')
      .lean();
    return Boolean(admin && admin.isActive !== false && !admin.mustChangePassword);
  } catch {
    return false;
  }
}

export interface AuthenticatedRequest extends Request {
  requestId?: string;
  auth?: {
    sessionId: string;
    adminId: string;
    username: string;
    role: StaffRole;
    csrfToken: string;
  };
}

export function verifyOriginMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }

  const origin = req.header('Origin');
  const referer = req.header('Referer');
  const allowed = env.ALLOWED_ORIGIN;

  if (origin) {
    if (origin !== allowed) {
      return sendError(res, 403, 'FORBIDDEN_ORIGIN', 'Request origin is not permitted');
    }
    return next();
  }

  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (`${refUrl.protocol}//${refUrl.host}` !== allowed) {
        return sendError(res, 403, 'FORBIDDEN_ORIGIN', 'Request referer is not permitted');
      }
    } catch {
      return sendError(res, 403, 'FORBIDDEN_ORIGIN', 'Invalid referer header');
    }
  }

  return next();
}

export async function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const rawSid = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawSid || typeof rawSid !== 'string') {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }

    const tokenHash = hashToken(rawSid, env.SESSION_SECRET);
    const session = await Session.findOne({
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Session expired or invalid');
    }

    const method = req.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const csrfHeader = req.header('X-CSRF-Token');
      if (!csrfHeader || csrfHeader !== session.csrfToken) {
        return sendError(res, 403, 'CSRF_INVALID', 'Invalid or missing CSRF token');
      }
    }

    const admin = await AdminUser.findById(session.adminId)
      .select('role isActive mustChangePassword')
      .lean();
    if (!admin || admin.isActive === false) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Account is disabled or not found');
    }
    if (admin.mustChangePassword) {
      const isAuthSelfRoute =
        req.baseUrl.endsWith('/auth') &&
        ['/me', '/change-password', '/logout'].includes(req.path);
      if (!isAuthSelfRoute) {
        return sendError(
          res,
          403,
          'PASSWORD_CHANGE_REQUIRED',
          'Password change is required before accessing store management'
        );
      }
    }

    req.auth = {
      sessionId: session._id.toString(),
      adminId: session.adminId.toString(),
      username: session.username,
      role: (admin.role as StaffRole) || 'owner',
      csrfToken: session.csrfToken,
    };

    return next();
  } catch {
    return sendError(res, 500, 'AUTH_CHECK_FAILED', 'Unable to verify session');
  }
}

export function requireRole(...roles: StaffRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission for this action');
    }
    return next();
  };
}
