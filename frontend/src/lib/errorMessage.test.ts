import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';

import { requestErrorMessage, UNREACHABLE_MESSAGE } from './errorMessage';

/* docs/features/coverage-threshold.md §4.2 — one helper instead of a copy per screen */

function answered(data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
    data,
    status: 422,
    statusText: '',
    headers: {},
    config,
  });
}

describe('requestErrorMessage', () => {
  it("shows the server's own message", () => {
    // Act & Assert
    expect(requestErrorMessage(answered({ message: 'That name is taken.' }), 'Failed.')).toBe(
      'That name is taken.',
    );
  });

  it('falls back when the server answered without a message', () => {
    // Act & Assert
    expect(requestErrorMessage(answered({}), 'Failed.')).toBe('Failed.');
    expect(requestErrorMessage(answered(undefined), 'Failed.')).toBe('Failed.');
  });

  it('says the server is unreachable when no answer came back', () => {
    // Arrange
    const offline = new AxiosError('Network Error', 'ERR_NETWORK');

    // Act & Assert
    expect(requestErrorMessage(offline, 'Failed.')).toBe(UNREACHABLE_MESSAGE);
  });

  it('falls back for an error that is not a request error', () => {
    // Act & Assert
    expect(requestErrorMessage(new TypeError('boom'), 'Failed.')).toBe('Failed.');
  });
});
