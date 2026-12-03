import { SymbolNormalizer, STABLECOINS } from '../symbol-normalizer';

describe('SymbolNormalizer', () => {
  it('normalizes exchange symbols to upper case alphanumerics', () => {
    expect(SymbolNormalizer.toExchangeSymbol(' btc-usdt ')).toBe('BTCUSDT');
    expect(SymbolNormalizer.toExchangeSymbol('eth/usdt')).toBe('ETHUSDT');
    expect(SymbolNormalizer.toExchangeSymbol('btcusdt')).toBe('BTCUSDT');
  });

  it('uses authoritative base/quote from exchangeInfo', () => {
    const pair = SymbolNormalizer.fromExchangeInfo('BTCUSDT', 'BTC', 'USDT');
    expect(pair).toEqual({ exchangeSymbol: 'BTCUSDT', baseSymbol: 'BTC', quoteSymbol: 'USDT' });
  });

  it('guesses the longest matching quote asset to avoid bad splits', () => {
    expect(SymbolNormalizer.guess('BTCUSDT')).toEqual({
      exchangeSymbol: 'BTCUSDT',
      baseSymbol: 'BTC',
      quoteSymbol: 'USDT',
    });
    // USDC must win over the shorter USDT-less match; BTCFDUSD over BTC+FUSD
    expect(SymbolNormalizer.guess('BTCFDUSD')?.quoteSymbol).toBe('FDUSD');
    expect(SymbolNormalizer.guess('ETHBTC')).toEqual({
      exchangeSymbol: 'ETHBTC',
      baseSymbol: 'ETH',
      quoteSymbol: 'BTC',
    });
  });

  it('returns null for symbols with no known quote asset', () => {
    expect(SymbolNormalizer.guess('WEIRD')).toBeNull();
  });

  it('flags stablecoins explicitly', () => {
    expect(SymbolNormalizer.isStablecoin('usdt')).toBe(true);
    expect(SymbolNormalizer.isStablecoin('BTC')).toBe(false);
    expect(STABLECOINS.has('FDUSD')).toBe(true);
  });
});
