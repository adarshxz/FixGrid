import type { Request, Response, RequestHandler } from 'express';
import type { Actor } from '@fixgrid/shared';
import { z } from 'zod';
declare module 'express-serve-static-core' {
  interface Request {
    user?: Actor;
  }
}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function fail(status: number, message: string): never {
  throw new HttpError(status, message);
}
export function actor(req: Request) {
  return req.user ?? fail(401, 'Please sign in.');
}
export function requireRole(...roles: Actor['role'][]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(actor(req).role)) fail(403, 'You do not have access to this action.');
    next();
  };
}
export function ok(res: Response, data: unknown, status = 200) {
  res.status(status).json({ data });
}
export function list(res: Response, data: unknown[], total: number) {
  res.json({ data, total });
}
export function page(req: Request) {
  const { page, limit } = z
    .object({
      page: z.coerce.number().int().min(1).max(1000000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    })
    .parse(req.query);
  return { skip: (page - 1) * limit, take: limit };
}
export function id(req: Request) {
  return z.uuid().parse(req.params.id);
}
