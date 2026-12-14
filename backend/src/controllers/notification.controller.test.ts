import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runHandler, someUser } from '../test/handler.js';
import { readAll, unreadCount } from './notification.controller.js';

const { countUnread, markAllRead } = vi.hoisted(() => ({
  countUnread: vi.fn(),
  markAllRead: vi.fn(),
}));

vi.mock('../services/notification.service.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  countUnread,
  markAllRead,
}));

/* docs/features/coverage-threshold.md §4.1 — an unexpected failure reaches the error handler */

beforeEach(() => {
  vi.clearAllMocks();
});

describe('notification controller', () => {
  it('answers the unread count', async () => {
    // Arrange
    countUnread.mockResolvedValue(3);

    // Act
    const { res, next } = await runHandler(unreadCount, { user: someUser });

    // Assert
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { count: 3 } });
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a failure to count to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    countUnread.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(unreadCount, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('passes a failure to mark all read to next and writes no response', async () => {
    // Arrange
    const failure = new Error('database down');
    markAllRead.mockRejectedValue(failure);

    // Act
    const { res, next } = await runHandler(readAll, { user: someUser });

    // Assert
    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});
