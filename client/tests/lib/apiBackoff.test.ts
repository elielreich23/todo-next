import { api } from '../../src/lib/api';
import { rateLimiter } from '../../src/utils/rateLimiter';

describe('api 429 exponential backoff', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.useFakeTimers();
    rateLimiter.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });

  it('retries GET requests with exponential backoff on 429 and resolves on success', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: { get: () => null },
        json: async () => ({ message: 'Too many requests' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: { get: () => null },
        json: async () => ({ message: 'Too many requests' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, items: [1] }),
      });

    const promise = api('/api/projects/', undefined, false);

    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(500);
    await jest.advanceTimersByTimeAsync(1000);

    const data = await promise;
    expect(data).toEqual({ success: true, items: [1] });
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('does not auto-retry POST mutations on 429', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
      headers: { get: () => null },
      json: async () => ({ message: 'Too many requests. Please wait.' }),
    });

    await expect(
      api('/api/auth/signin/', { method: 'POST', body: JSON.stringify({ email: 'a@b.com' }) }, false)
    ).rejects.toThrow(/Too many requests/i);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
