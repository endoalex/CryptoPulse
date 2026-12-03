import { MarketValidationService } from '../market-validation.service';
import { ProviderCandle, ProviderTicker } from '../../providers/market-data-provider.interface';

function ticker(overrides: Partial<ProviderTicker> = {}): ProviderTicker {
  return {
    exchangeSymbol: 'BTCUSDT',
    lastPrice: '59000.00',
    priceChange: '100.00',
    priceChangePct: '0.17',
    openPrice: '58900.00',
    highPrice: '59500.00',
    lowPrice: '58500.00',
    volumeBase: '1200.5',
    volumeQuote: '70000000',
    weightedAvgPrice: '59050.10',
    tradeCount: 1000,
    sourceTimestamp: new Date(),
    ...overrides,
  };
}

describe('MarketValidationService', () => {
  let service: MarketValidationService;

  beforeEach(() => {
    service = new MarketValidationService();
  });

  it('accepts a well formed ticker', () => {
    const result = service.validateTicker(ticker());
    expect(result.valid).toBe(true);
    expect(result.stale).toBe(false);
  });

  it('rejects non positive prices', () => {
    const result = service.validateTicker(ticker({ lastPrice: '0' }));
    expect(result.valid).toBe(false);
    expect(result.reasons).toContain('non_positive_price');
  });

  it('rejects high below low', () => {
    const result = service.validateTicker(ticker({ highPrice: '100', lowPrice: '200' }));
    expect(result.valid).toBe(false);
    expect(result.reasons).toContain('high_below_low');
  });

  it('rejects negative volume and malformed numbers', () => {
    expect(service.validateTicker(ticker({ volumeBase: '-5' })).reasons).toContain('negative_volume');
    expect(service.validateTicker(ticker({ priceChangePct: 'not-a-number' })).valid).toBe(false);
  });

  it('rejects timestamps in the future beyond skew', () => {
    const future = new Date(Date.now() + 10 * 60 * 1000);
    const result = service.validateTicker(ticker({ sourceTimestamp: future }));
    expect(result.valid).toBe(false);
    expect(result.reasons).toContain('future_timestamp');
  });

  it('flags stale data without rejecting it', () => {
    const old = new Date(Date.now() - 30 * 60 * 1000);
    const result = service.validateTicker(ticker({ sourceTimestamp: old }));
    expect(result.valid).toBe(true);
    expect(result.stale).toBe(true);
    expect(result.warnings).toContain('stale_source_timestamp');
  });

  it('detects duplicate payloads within the window', () => {
    const t = ticker();
    service.validateTicker(t);
    const second = service.validateTicker(t);
    expect(second.warnings).toContain('duplicate_payload');
  });

  it('flags an outlier move without dropping the tick', () => {
    service.validateTicker(ticker({ lastPrice: '100', highPrice: '110', lowPrice: '90' }));
    const result = service.validateTicker(
      ticker({ lastPrice: '200', highPrice: '210', lowPrice: '190', openPrice: '100' }),
    );
    expect(result.valid).toBe(true);
    expect(result.outlier).toBe(true);
  });

  it('drops impossible candles and keeps valid ones', () => {
    const base: ProviderCandle = {
      openTime: new Date('2026-01-01T00:00:00Z'),
      closeTime: new Date('2026-01-01T00:59:59Z'),
      open: '100',
      high: '110',
      low: '90',
      close: '105',
      volumeBase: '10',
      volumeQuote: '1000',
      tradeCount: 5,
    };
    const bad: ProviderCandle = { ...base, high: '80', low: '120' };
    const { accepted, rejected } = service.validateCandles([base, bad]);
    expect(accepted).toHaveLength(1);
    expect(rejected).toBe(1);
  });
});
