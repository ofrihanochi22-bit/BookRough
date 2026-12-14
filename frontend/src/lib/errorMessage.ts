import { isAxiosError } from 'axios';

export const UNREACHABLE_MESSAGE = "Can't reach the server. Check your connection and try again.";

/**
 * What a screen shows inline when a request fails: the server's own message,
 * a connection hint when no answer came back, otherwise the screen's fallback.
 */
export function requestErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ message?: string }>(error)) {
    if (!error.response) {
      return UNREACHABLE_MESSAGE;
    }
    return error.response.data?.message ?? fallback;
  }
  return fallback;
}
