import { describe, expect, it, vi } from 'vitest';

import { runHandler, someUser } from '../test/handler.js';
import { listMine } from './community.controller.js';

const { listMyCommunities } = vi.hoisted(() => ({ listMyCommunities: vi.fn() }));

vi.mock('../services/community.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listMyCommunities,
}));

/* docs/features/coverage-threshold.md §4.1 — an unexpected failure reaches the error handler */

describe('listMine', () => {
  it('passes a failure to list communities to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    listMyCommunities.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(listMine, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});
