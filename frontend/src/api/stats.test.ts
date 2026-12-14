import { AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';

import { api } from './client';
import { getCommunityStats, getMyStats } from './stats';

/* docs/features/analytics.md — both screens show their own error state, so no toast */

function respondWith(data: unknown): InternalAxiosRequestConfig[] {
  const seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config);
    return { data, status: 200, statusText: '', headers: new AxiosHeaders(), config };
  };
  api.defaults.adapter = adapter;
  return seen;
}

function failWith(status: number): void {
  api.defaults.adapter = async (config) => {
    const error = Object.assign(new Error(`Request failed with status code ${status}`), {
      isAxiosError: true,
      config,
      response: {
        data: { status: 'error', code: status, message: 'Community not found.' },
        status,
        statusText: '',
        headers: new AxiosHeaders(),
        config,
      },
    });
    throw error;
  };
}

afterEach(() => {
  delete api.defaults.adapter;
});

describe('stats API module', () => {
  it('reads a community’s stats quietly, escaping the id, and unwraps the data', async () => {
    // Arrange
    const stats = { members: 3 };
    const seen = respondWith({ status: 'success', data: stats });

    // Act
    const result = await getCommunityStats('a/b');

    // Assert
    expect(result).toEqual(stats);
    expect(seen[0]?.method).toBe('get');
    expect(seen[0]?.url).toBe('/communities/a%2Fb/stats');
    expect(seen[0]?.skipErrorToast).toBe(true);
  });

  it('reads the caller’s own stats quietly and unwraps the data', async () => {
    // Arrange
    const stats = { totals: { sent: 2 } };
    const seen = respondWith({ status: 'success', data: stats });

    // Act
    const result = await getMyStats();

    // Assert
    expect(result).toEqual(stats);
    expect(seen[0]?.url).toBe('/users/me/stats');
    expect(seen[0]?.skipErrorToast).toBe(true);
  });

  it('rejects when the server refuses, leaving the error to the screen', async () => {
    // Arrange
    failWith(404);

    // Act
    const error = await getCommunityStats('missing').catch((caught: unknown) => caught);

    // Assert
    expect(error).toMatchObject({ response: { status: 404 } });
  });
});
