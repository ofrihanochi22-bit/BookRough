import { describe, expect, it } from 'vitest';

import { AppError } from '../utils/AppError.js';
import { runHandler } from '../test/handler.js';
import { getSession } from './auth.controller.js';

/* docs/features/coverage-threshold.md §4.1 — mounted without requireAuth, it still refuses */

describe('getSession', () => {
  it('passes a 401 to next when the request carries no session user', async () => {
    // Act
    const { res, next } = await runHandler(getSession);

    // Assert
    const error = next.mock.calls[0]?.[0] as AppError;
    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(401);
    expect(res.json).not.toHaveBeenCalled();
  });
});
