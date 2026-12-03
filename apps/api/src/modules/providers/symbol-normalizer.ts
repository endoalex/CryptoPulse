import { normalizeSymbol } from '../../common/utils/format';

export interface NormalizedPair {
  exchangeSymbol: string;
  baseSymbol: string;
  quoteSymbol: string;
}

/**
 * Exchange-specific symbol handling.
 *
 * A ticker symbol never uniquely identifies an asset: "BTC" on one venue is a
 * different instrument from a token that reuses the ticker elsewhere. We therefore
 * keep the exchange-native symbol on the TradingPair and treat (base, quote) only
 * as a *hint* used to build canonical asset records.
 */
export class SymbolNormalizer {
  static toExchangeSymbol(raw: string): string {
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /** Splits an exchange symbol using the authoritative base/quote from exchangeInfo. */
  static fromExchangeInfo(exchangeSymbol: string, baseAsset: string, quoteAsset: string): NormalizedPair {
    return {
      exchangeSymbol: this.toExchangeSymbol(exchangeSymbol),
      baseSymbol: normalizeSymbol(baseAsset),
      quoteSymbol: normalizeSymbol(quoteAsset),
    };
  }

  /**
   * Best-effort split for symbols without exchangeInfo (e.g. user input "BTC-USDT").
   * Known quote assets are matched longest-first to avoid BTCUSDT -> BTCU/SDT.
   */
  static guess(exchangeSymbol: string, knownQuotes: string[] = DEFAULT_QUOTES): NormalizedPair | null {
    const symbol = this.toExchangeSymbol(exchangeSymbol);
    const sorted = [...knownQuotes].sort((a, b) => b.length - a.length);
    for (const quote of sorted) {
      if (symbol.length > quote.length && symbol.endsWith(quote)) {
        return {
          exchangeSymbol: symbol,
          baseSymbol: symbol.slice(0, symbol.length - quote.length),
          quoteSymbol: quote,
        };
      }
    }
    return null;
  }

  static isStablecoin(symbol: string): boolean {
    return STABLECOINS.has(normalizeSymbol(symbol));
  }
}

export const DEFAULT_QUOTES = ['USDT', 'USDC', 'FDUSD', 'TUSD', 'BUSD', 'BIDR', 'BRL', 'TRY', 'EUR', 'GBP', 'JPY', 'ZAR', 'UAH', 'RUB', 'BTC', 'ETH', 'BNB', 'DAI', 'AEUR', 'XRP', 'DOGE', 'PAXG'];

export const STABLECOINS = new Set(['USDT', 'USDC', 'FDUSD', 'TUSD', 'BUSD', 'DAI', 'USDP', 'PYUSD', 'USDD', 'AEUR']);
