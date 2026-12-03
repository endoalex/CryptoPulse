export const QUEUE_NAMES = {
  market: 'market',
  snapshots: 'snapshots',
  analytics: 'analytics',
  maintenance: 'maintenance',
  billing: 'billing',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const JOB_NAMES = {
  syncExchangeInfo: 'sync-exchange-info',
  syncTickers: 'sync-tickers',
  syncCandles: 'sync-candles',
  snapshotPrices: 'snapshot-prices',
  computeTrending: 'compute-trending',
  syncOrderBook: 'sync-order-book',
  syncRecentTrades: 'sync-recent-trades',
  cleanupRetention: 'cleanup-retention',
  expireSubscriptions: 'expire-subscriptions',
  aggregateUsage: 'aggregate-usage',
  providerHealthCheck: 'provider-health-check',
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];
