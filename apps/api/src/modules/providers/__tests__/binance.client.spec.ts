import { ProviderRequestError } from '../binance/binance.client';

const requestMock = jest.fn();

jest.mock('undici', () => ({ request: (...args: unknown[]) => requestMock(...args) }));

import { BinanceClient } from '../binance/binance.client';

function config(values: Record<string, unknown> = {}) {
  const defaults: Record<string, unknown> = {
    'binance.restBase': 'https://primary.example',
    'binance.restFallbacks': ['https://fallback.example'],
    'binance.timeoutMs': 50,
    'binance.maxRetries': 2,
    'binance.rateLimitPerMinute': 1200,
    ...values,
  };
  return { get: (key: string) => defaults[key] } as never;
}

function response(statusCode: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    statusCode,
    headers,
    body: { text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) },
  };
}

describe('BinanceClient', () => {
  beforeEach(() => requestMock.mockReset());

  it('returns parsed JSON on success and tracks weight', async () => {
    requestMock.mockResolvedValue(response(200, { serverTime: 1 }, { 'x-mbx-used-weight-1m': '42' }));
    const client = new BinanceClient(config());
    await expect(client.get('/api/v3/time')).resolves.toEqual({ serverTime: 1 });
    expect(client.currentWeight).toBe(42);
  });

  it('falls back to a secondary endpoint on HTTP 451 geo-block', async () => {
    requestMock
      .mockResolvedValueOnce(response(451, { msg: 'restricted' }))
      .mockResolvedValueOnce(response(200, { ok: true }));
    const client = new BinanceClient(config());
    await expect(client.get('/api/v3/ping')).resolves.toEqual({ ok: true });
    expect(requestMock).toHaveBeenCalledTimes(2);
  });

  it('retries server errors with backoff and eventually throws', async () => {
    requestMock.mockResolvedValue(response(500, 'boom'));
    const client = new BinanceClient(config({ 'binance.maxRetries': 1 }));
    await expect(client.get('/api/v3/ping')).rejects.toBeInstanceOf(ProviderRequestError);
    expect(requestMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('does not retry non-retryable client errors', async () => {
    requestMock.mockResolvedValue(response(400, { msg: 'bad symbol' }));
    const client = new BinanceClient(config());
    await expect(client.get('/api/v3/ticker/24hr')).rejects.toMatchObject({ status: 400, retryable: false });
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed JSON', async () => {
    requestMock.mockResolvedValue(response(200, 'not json at all'));
    const client = new BinanceClient(config({ 'binance.maxRetries': 0 }));
    await expect(client.get('/api/v3/ping')).rejects.toThrow(/Malformed JSON/);
  });

  it('reports rate limit awareness', async () => {
    requestMock.mockResolvedValue(response(200, {}, { 'x-mbx-used-weight-1m': '1199' }));
    const client = new BinanceClient(config());
    await client.get('/api/v3/ping');
    expect(client.isNearRateLimit()).toBe(true);
  });
});
