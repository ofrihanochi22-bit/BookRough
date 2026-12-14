import type { User } from '@prisma/client';
import type { Request, RequestHandler, Response } from 'express';
import { vi } from 'vitest';

/**
 * Calls one Express handler directly, for the unit tests of a controller's
 * error forwarding (docs/features/coverage-threshold.md §4.1): what reaches
 * `next`, and that nothing was written to the response.
 */
export async function runHandler(handler: RequestHandler, req: Partial<Request> = {}) {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    type: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    cookie: vi.fn().mockReturnThis(),
    clearCookie: vi.fn().mockReturnThis(),
  };
  const next = vi.fn();
  const request = { params: {}, query: {}, body: {}, cookies: {}, ...req } as Request;
  await handler(request, res as unknown as Response, next);
  return { req: request, res, next };
}

/** Just enough of a signed-in user for `sessionUser(req)`. */
export const someUser = { id: '00000000-0000-4000-8000-000000000001' } as User;
