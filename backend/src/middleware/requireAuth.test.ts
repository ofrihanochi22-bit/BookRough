import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runHandler } from '../test/handler.js';
import { signSessionToken } from '../utils/jwt.js';
import { SESSION_COOKIE } from '../utils/sessionCookie.js';
import { optionalAuth, requireAuth } from './requireAuth.js';

const { findSessionUser } = vi.hoisted(() => ({ findSessionUser: vi.fn() }));

vi.mock('../services/auth.service.js', () => ({ findSessionUser }));

/* docs/features/coverage-threshold.md §4.1 — a failed user lookup is an error, never a session */

const userId = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  vi.clearAllMocks();
});

describe.each([
  ['requireAuth', requireAuth],
  ['optionalAuth', optionalAuth],
])('%s', (_name, middleware) => {
  it('passes a failed user lookup to next and attaches no user', async () => {
    // Arrange
    const failure = new Error('database down');
    findSessionUser.mockRejectedValue(failure);
    const cookies = { [SESSION_COOKIE]: signSessionToken(userId) };

    // Act
    const { req, next } = await runHandler(middleware, { cookies });

    // Assert
    expect(findSessionUser).toHaveBeenCalledWith(userId);
    expect(next).toHaveBeenCalledWith(failure);
    expect(req.user).toBeUndefined();
  });
});
