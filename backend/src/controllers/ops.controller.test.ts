import { describe, expect, it, vi } from 'vitest';

import { runHandler, someUser } from '../test/handler.js';
import { overview } from './ops.controller.js';

const { getAdminOverview } = vi.hoisted(() => ({ getAdminOverview: vi.fn() }));

vi.mock('../services/adminOverview.js', () => ({ getAdminOverview }));

/* docs/features/coverage-threshold.md §4.1 — an unexpected failure reaches the error handler */

describe('overview', () => {
  it('passes a failure to build the overview to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    getAdminOverview.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(overview, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});
