# Compliance and data terms

> This document is an engineering checklist, not legal advice. Have counsel review it before
> commercial launch, especially before reselling Binance data.

## Upstream data terms (Binance)

CryptoPulse uses **public** Binance Spot market data endpoints only:

- `GET /api/v3/exchangeInfo`, `/ticker/24hr`, `/klines`, `/depth`, `/trades` (public, unauthenticated)
- WebSocket streams from `wss://data-stream.binance.vision` (`@ticker`, `@trade`, `@depth20`)

No API key, no trading permission, no user account data and no order placement is involved.

Obligations to review before charging for access:

1. **Redistribution.** Binance's terms restrict commercial redistribution of market data. Any paid
   plan that serves Binance-derived prices must be cleared with Binance (or a licensed
   redistributor) first. This is the single largest legal dependency of the product.
2. **Attribution.** Every surface names the provider: API payloads carry `"provider": "binance"`,
   the UI states "Binance Spot", and the footer credits Binance. Keep this if the provider changes.
3. **Rate limits.** Binance weights are tracked per endpoint (`x-mbx-used-weight-1m`) and the client
   backs off near the limit. Sustained 418/429 responses must not be worked around by adding
   connections or IPs.
4. **No implied endorsement.** Do not imply Binance endorses, sponsors or partners with CryptoPulse.
   The UI and marketing copy must not use Binance marks beyond nominative attribution.
5. **No derived "global" claims.** Do not label an exchange-specific figure as a global or
   volume-weighted price. The API sets `exchangeSpecific: true` for exactly this reason.

## What CryptoPulse deliberately does not claim

| Figure | Status | Reason |
| --- | --- | --- |
| Market capitalization | `null` | Binance does not publish supply; computing it would require an unlicensed third-party supply source |
| Circulating / total supply | `null` | same |
| BTC/ETH dominance | `null` | requires a global market-cap data set |
| Global 24h volume | `null` | CryptoPulse reports **Binance USDT quote volume**, labelled as such |
| Cross-exchange best price | not offered | would imply aggregation across venues the platform does not ingest |

These are enforced in code (`capabilities`, `market-capability.util.ts`, query mappers) so a future
contributor cannot quietly start estimating them.

## Asset metadata

Coin names, slugs and descriptions come from a curated file (`prisma/data/asset-metadata.ts`) for
well-known assets; everything else falls back to the exchange symbol with `metadataSource: null`.
No logo or brand asset is bundled or hotlinked; the UI renders deterministic monograms. This avoids
shipping third-party trademarks with unclear licensing.

## User data (GDPR-style checklist)

Implemented:

- Data minimisation: email, optional display name, hashed password, sessions (IP + user agent),
  API keys (hash + prefix only), billing identifiers from the payment provider.
- Purpose limitation: usage rows exist to meter quotas and show the customer their own traffic.
- Access and portability: `/api/users/me` and the dashboard expose the stored account data;
  API usage is available per key.
- Erasure: admin can suspend and delete an account; cascading deletes remove sessions, keys, usage,
  favorites and notifications.
- Retention: `cleanup-retention` prunes market-data series; auth tokens and expired sessions are
  removed on use/expiry.

Not implemented (needed before an EU launch):

- Self-service data export (JSON archive) and self-service account deletion.
- A published privacy policy, cookie policy and DPA template.
- Consent capture for marketing email (transactional email only today).
- Data-processing register and sub-processor list (Stripe, SMTP provider, hosting).

## Payments

- Stripe handles card data; CryptoPulse never sees or stores card numbers.
- Subscription state is derived from webhooks, not from the browser redirect.
- Tax/VAT handling, invoices and refund policy are **not** implemented beyond storing invoice and
  payment rows from the provider.

## Accessibility and consumer protection

- Colour is never the only signal for a price move: percentages carry a sign and an arrow.
- Figures always state exchange, pair and freshness, so a user cannot mistake a single-venue price
  for a global one.
- The UI includes an explicit "not investment advice" disclosure on the market pages and footer.

## Action list before charging customers

1. Clear redistribution rights with Binance (or switch to a licensed data vendor).
2. Publish Terms of Service, Privacy Policy, Refund Policy and an SLA.
3. Complete the GDPR items above if serving EU/UK users.
4. Confirm Stripe account, tax settings and invoice requirements for the target jurisdictions.
5. Keep the "not investment advice" disclosure visible wherever prices are shown.
