import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runHandler, someUser } from '../test/handler.js';
import { communities, users } from './admin.controller.js';

const { listUsers, listCommunities } = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listCommunities: vi.fn(),
}));

vi.mock('../services/admin.service.js', () => ({ listUsers, listCommunities }));

/* docs/features/coverage-threshold.md §4.1 — an unexpected failure reaches the error handler */

beforeEach(() => {
  vi.clearAllMocks();
});

describe('admin lists', () => {
  it('passes a failure to list users to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    listUsers.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(users, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('passes a failure to list communities to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    listCommunities.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(communities, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});
