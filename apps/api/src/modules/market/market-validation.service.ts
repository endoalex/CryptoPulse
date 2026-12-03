import { Injectable, Logger } from '@nestjs/common';
import Decimal from 'decimal.js';
import { ProviderCandle, ProviderTicker } from '../providers/market-data-provider.interface';

export interface ValidationResult {
  valid: boolean;
  reasons: string[];
  warnings: string[];
  stale: boolean;
  outlier: boolean;
}

/**
 * Market-data validation: malformed responses, impossible values, stale data,
 * duplicates and outliers. Corrupt payloads are rejected; suspicious-but-possible
 * moves are flagged (never silently rewritten).
 */
@Injectable()
export class MarketValidationService {
  private readonly logger = new Logger(MarketValidationService.name);
  private readonly seen = new Map<string, number>();
  private readonly lastPrice = new Map<string, { price: Decimal; at: number }>();

  /** Maximum age of a provider timestamp before data is considered stale. */
  staleAfterMs = 5 * 60 * 1000;
  /** Allowed clock skew into the future. */
  futureSkewMs = 60 * 1000;
  /** Percentage move within the outlier window that is flagged for review. */
  outlierPct = 40;

  validateTicker(ticker: ProviderTicker, now = new Date()): ValidationResult {
    const reasons: string[] = [];
    const warnings: string[] = [];

    const price = this.parse(ticker.lastPrice);
    if (!price || !price.isFinite() || price.lte(0)) reasons.push('non_positive_price');

    const high = this.parse(ticker.highPrice);
    const low = this.parse(ticker.lowPrice);
    const volume = this.parse(ticker.volumeBase);

    if (ticker.highPrice && !high) reasons.push('malformed_high');
    if (ticker.lowPrice && !low) reasons.push('malformed_low');
    if (ticker.volumeBase && !volume) reasons.push('malformed_volume');
    if (high && low && high.lt(low)) reasons.push('high_below_low');
    if (volume && volume.lt(0)) reasons.push('negative_volume');
    if (ticker.priceChangePct && !this.parse(ticker.priceChangePct)) {
      reasons.push('malformed_change_pct');
    }

    const ts = ticker.sourceTimestamp?.getTime() ?? 0;
    if (!ts || Number.isNaN(ts)) reasons.push('missing_timestamp');
    if (ts > now.getTime() + this.futureSkewMs) reasons.push('future_timestamp');
    const stale = ts > 0 && now.getTime() - ts > this.staleAfterMs;
    if (stale) warnings.push('stale_source_timestamp');

    const dedupeKey = `${ticker.exchangeSymbol}|${ticker.lastPrice}|${ticker.volumeBase}|${ts}`;
    const seenAt = this.seen.get(dedupeKey);
    const duplicate = seenAt !== undefined && now.getTime() - seenAt < 60_000;
    if (duplicate) warnings.push('duplicate_payload');
    this.seen.set(dedupeKey, now.getTime());
    if (this.seen.size > 20_000) this.seen.clear();

    let outlier = false;
    const previous = this.lastPrice.get(ticker.exchangeSymbol);
    if (previous && price && !price.isZero()) {
      const changePct = price.minus(previous.price).abs().dividedBy(previous.price).times(100);
      if (changePct.gt(this.outlierPct)) {
        outlier = true;
        warnings.push(`outlier_move_${changePct.toFixed(2)}pct`);
        this.logger.warn(`Outlier detected on ${ticker.exchangeSymbol}: ${changePct.toFixed(2)}% move`);
      }
    }
    if (price) this.lastPrice.set(ticker.exchangeSymbol, { price, at: now.getTime() });

    return { valid: reasons.length === 0, reasons, warnings, stale, outlier };
  }

  /** Safe decimal parse: provider payloads are untrusted, so never throw. */
  private parse(value: string | null | undefined): Decimal | null {
    if (value === null || value === undefined || value === '') return null;
    try {
      const d = new Decimal(String(value).trim());
      return d.isFinite() ? d : null;
    } catch {
      return null;
    }
  }

  validateCandles(candles: ProviderCandle[]): { accepted: ProviderCandle[]; rejected: number } {
    const accepted = candles.filter((c) => {
      try {
        const o = new Decimal(c.open);
        const h = new Decimal(c.high);
        const l = new Decimal(c.low);
        const cl = new Decimal(c.close);
        const v = new Decimal(c.volumeBase);
        const ok =
          [o, h, l, cl, v].every((d) => d.isFinite()) &&
          o.gt(0) &&
          cl.gt(0) &&
          h.gte(l) &&
          h.gte(o) &&
          h.gte(cl) &&
          l.lte(o) &&
          l.lte(cl) &&
          v.gte(0) &&
          c.openTime.getTime() < c.closeTime.getTime();
        return ok;
      } catch {
        return false;
      }
    });
    return { accepted, rejected: candles.length - accepted.length };
  }
}
