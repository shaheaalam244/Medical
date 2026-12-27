import { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('X-Request-Id');
  const requestId = incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)
    ? incoming
    : crypto.randomUUID();
  (req as Request & { requestId: string }).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    if (process.env.NODE_ENV === 'test') return;
    // In development, suppress noisy successful HTTP request logs while preserving errors/warnings
    if (process.env.NODE_ENV === 'development' && res.statusCode < 400) return;

    // Redacted log: never log query tokens, cookies, authorization headers, or request bodies
    const logFn = res.statusCode >= 500 ? console.error : res.statusCode >= 400 ? console.warn : console.log;
    logFn(
      JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs,
      })
    );
  });

  next();
}
