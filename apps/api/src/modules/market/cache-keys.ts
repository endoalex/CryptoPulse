export const CacheKeys = {
  overview: 'cp:v1:overview',
  tickersAll: 'cp:v1:tickers:all',
  ticker: (symbol: string) => `cp:v1:ticker:${symbol}`,
  coinsList: (hash: string) => `cp:v1:coins:${hash}`,
  coin: (slug: string) => `cp:v1:coin:${slug}`,
  trending: 'cp:v1:trending',
  exchanges: 'cp:v1:exchanges',
  exchange: (slug: string) => `cp:v1:exchange:${slug}`,
  candles: (symbol: string, interval: string, limit: number) => `cp:v1:candles:${symbol}:${interval}:${limit}`,
  search: (q: string) => `cp:v1:search:${q.toLowerCase()}`,
  healthProvider: (key: string) => `cp:v1:provider:health:${key}`,
};

export const CacheTtl = {
  overviewSeconds: 20,
  tickerSeconds: 10,
  tickersSeconds: 15,
  coinsSeconds: 20,
  coinSeconds: 30,
  trendingSeconds: 60,
  exchangesSeconds: 120,
  candlesSeconds: 30,
  searchSeconds: 60,
};
