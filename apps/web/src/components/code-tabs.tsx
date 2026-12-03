'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';

const SNIPPETS: Record<string, string> = {
  cURL: `curl -s "https://your-domain.com/api/v1/prices/BTC" \\
  -H "X-API-Key: $CRYPTOPULSE_API_KEY"

# OHLCV candles
curl -s "https://your-domain.com/api/v1/ohlcv/BTCUSDT?interval=1h&limit=200" \\
  -H "X-API-Key: $CRYPTOPULSE_API_KEY"`,
  JavaScript: `const res = await fetch('https://your-domain.com/api/v1/coins?limit=50&sort=volume', {
  headers: { 'X-API-Key': process.env.CRYPTOPULSE_API_KEY },
});

if (!res.ok) {
  const { error } = await res.json();
  throw new Error(\`\${error.code}: \${error.message}\`);
}

const { data, meta } = await res.json();
console.log(meta.total, data[0].symbol, data[0].price);`,
  Python: `import os, requests

r = requests.get(
    "https://your-domain.com/api/v1/ohlcv/BTCUSDT",
    params={"interval": "1h", "limit": 200},
    headers={"X-API-Key": os.environ["CRYPTOPULSE_API_KEY"]},
    timeout=10,
)
r.raise_for_status()
payload = r.json()
for candle in payload["candles"][-5:]:
    print(candle["openTime"], candle["close"])`,
  PHP: `<?php
$ch = curl_init('https://your-domain.com/api/v1/prices/ETH');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['X-API-Key: ' . getenv('CRYPTOPULSE_API_KEY')],
]);
$body = json_decode(curl_exec($ch), true);
echo $body['price'], PHP_EOL;`,
};

export function CodeTabs() {
  const [active, setActive] = useState('cURL');
  return (
    <div className="panel overflow-hidden">
      <div className="flex gap-1 border-b border-edge p-2">
        {Object.keys(SNIPPETS).map((key) => (
          <button
            key={key}
            onClick={() => setActive(key)}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-ring',
              active === key ? 'bg-white/[0.07] text-content' : 'text-muted hover:text-content',
            )}
          >
            {key}
          </button>
        ))}
      </div>
      <pre className="overflow-x-auto p-4 text-2xs leading-relaxed text-muted">
        <code>{SNIPPETS[active]}</code>
      </pre>
    </div>
  );
}
