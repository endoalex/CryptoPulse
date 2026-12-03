import { Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';

export interface CuratedAssetMetadata {
  name?: string;
  website?: string;
  description?: string;
}

/**
 * Loads curated, verified *non-market* metadata (display name, official website,
 * neutral description). No price, supply or market-cap figures are ever stored
 * here: Binance does not publish them, so CryptoPulse returns null instead.
 */
@Injectable()
export class MetadataService {
  private readonly logger = new Logger(MetadataService.name);
  private cache: Record<string, CuratedAssetMetadata> | null = null;

  private load(): Record<string, CuratedAssetMetadata> {
    if (this.cache) return this.cache;
    const candidates = [
      join(process.cwd(), 'prisma/data/asset-metadata.json'),
      join(__dirname, '../../../prisma/data/asset-metadata.json'),
    ];
    for (const path of candidates) {
      try {
        const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
        const { _note, ...rest } = raw as Record<string, CuratedAssetMetadata>;
        this.cache = rest;
        return this.cache;
      } catch {
        continue;
      }
    }
    this.logger.warn('Curated asset metadata file not found; all metadata will be null');
    this.cache = {};
    return this.cache;
  }

  get(symbol: string): CuratedAssetMetadata | null {
    const entry = this.load()[symbol.toUpperCase()];
    return entry ?? null;
  }
}
