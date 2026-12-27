import { Response, Request } from 'express';

export function getRequestId(req: Request): string {
  return (req as Request & { requestId?: string }).requestId || 'unknown';
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: Record<string, unknown>
) {
  const requestId = getRequestId(res.req);
  return res.status(statusCode).json({
    ok: true,
    data,
    ...(meta ? { meta } : {}),
    requestId,
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  fields?: Record<string, string>
) {
  const requestId = getRequestId(res.req);
  return res.status(statusCode).json({
    ok: false,
    error: {
      code,
      message,
      ...(fields ? { fields } : {}),
    },
    requestId,
  });
}
