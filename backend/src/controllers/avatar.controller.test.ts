import { describe, expect, it, vi } from 'vitest';

import { runHandler, someUser } from '../test/handler.js';
import { deleteAvatar } from './avatar.controller.js';

const { removeOwnAvatar } = vi.hoisted(() => ({ removeOwnAvatar: vi.fn() }));

vi.mock('../services/avatar.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  removeOwnAvatar,
}));

/* docs/features/coverage-threshold.md §4.1 — an unexpected failure reaches the error handler */

describe('deleteAvatar', () => {
  it('passes a failure to remove the photo to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    removeOwnAvatar.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(deleteAvatar, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});
