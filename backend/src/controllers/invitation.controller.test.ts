import { describe, expect, it, vi } from 'vitest';

import { runHandler, someUser } from '../test/handler.js';
import { count } from './invitation.controller.js';

const { countMyInvitations } = vi.hoisted(() => ({ countMyInvitations: vi.fn() }));

vi.mock('../services/invitation.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  countMyInvitations,
}));

/* docs/features/coverage-threshold.md §4.1 — an unexpected failure reaches the error handler */

describe('count', () => {
  it('passes a failure to count invitations to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    countMyInvitations.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(count, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});
