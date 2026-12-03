# Deployment

## Target

Single VPS or small cloud instance, 2–4 vCPU / 4–8 GB RAM, Ubuntu 22.04+ or Debian 12,
Docker 24+ with Compose v2. All state lives in named volumes.

## Services

| Service | Image | Exposure |
| --- | --- | --- |
| `nginx` | nginx:1.27-alpine | 80, 443 (only public ports) |
| `web` | built from `infra/docker/web.Dockerfile` | internal `edge` network, :3000 |
| `api` | built from `infra/docker/api.Dockerfile` | internal `edge` + `internal`, :4000 |
| `worker` | same API image, `node dist/worker.js` | `internal` only |
| `postgres` | postgres:16-alpine | `internal: true`, never published |
| `redis` | redis:7-alpine | `internal: true`, never published |

`internal: true` on the database network means containers on it have no outbound internet.
The API sits on both networks because it needs outbound access to Binance.

## First deploy

```bash
git clone <repo> /opt/cryptopulse && cd /opt/cryptopulse
cp .env.example .env
```

Fill in `.env`:

```bash
# generate secrets
openssl rand -base64 48   # JWT_ACCESS_SECRET
openssl rand -base64 48   # JWT_REFRESH_SECRET
openssl rand -base64 48   # API_KEY_PEPPER  (changing it invalidates all API keys)
```

Set `POSTGRES_PASSWORD`, `DATABASE_URL` (same password), `REDIS_URL=redis://redis:6379`,
`CORS_ORIGINS`/`WEB_BASE_URL`/`NEXT_PUBLIC_WS_URL` to the real domain, and a strong
`ADMIN_PASSWORD`.

```bash
# TLS
mkcert -cert-file infra/nginx/certs/fullchain.pem -key-file infra/nginx/certs/privkey.pem your-domain.com
#   or point these paths at Let's Encrypt output and renew with certbot --deploy-hook 'docker compose exec nginx nginx -s reload'

docker compose build
docker compose up -d
docker compose logs -f api          # migrations run on start via entrypoint

# seed roles, plans, provider rows and the admin user (once)
docker compose exec api npx ts-node --transpile-only prisma/seed.ts
```

Then verify:

```bash
curl -fsS https://your-domain.com/api/health | jq '.status, .checks'
curl -fsS https://your-domain.com/api/web/status | jq
```

Ingest immediately instead of waiting for the schedule:

```bash
TOKEN=$(curl -s https://your-domain.com/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@your-domain.com","password":"..."}' | jq -r .accessToken)

for job in sync-exchange-info sync-tickers sync-trending; do
  curl -s -X POST "https://your-domain.com/api/market/$job" -H "Authorization: Bearer $TOKEN"; echo
done
```

## Operations

```bash
docker compose ps
docker compose logs -f worker
docker compose exec api npx prisma migrate status
docker compose restart api worker
```

Health endpoints:

- `/api/health/live` — process is up (used by Docker healthcheck)
- `/api/health/ready` — database + redis reachable
- `/api/health` — full report: database, redis, provider latency, WebSocket state, data age

## Backups

```bash
# nightly, keep 14 days, verify the dump is restorable
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > /backups/cp-$(date +%F).dump
pg_restore -l /backups/cp-$(date +%F).dump | head      # sanity check
```

Redis holds only cache, counters and queue state; a restore of Redis is not required for
correctness (quota counters reset, which is preferable to losing billing data in PostgreSQL).

## Rollback

```bash
git checkout <previous-tag>
docker compose build api worker web
docker compose up -d
docker compose exec api npx prisma migrate status
```

Migrations are additive where possible. Before deploying a migration that drops or renames a
column, take a backup and verify the down path manually; Prisma does not generate rollbacks.

## Scaling

- **API replicas:** `docker compose up -d --scale api=3`. Remove the published `4000` mapping
  and let nginx round-robin the `cryptopulse_api` upstream. Stateless: JWT + Redis.
- **Workers:** `--scale worker=3` but keep `RUN_SCHEDULER=true` on exactly one replica
  (or move schedules into a dedicated `scheduler` service).
- **PostgreSQL:** raise `shared_buffers`/`effective_cache_size` in
  `infra/postgres/postgresql.conf` before adding replicas.
- **History volume:** partition `PriceSnapshot` and `OHLCVCandle` by month
  (`PARTITION BY RANGE (openTime)`) once either passes ~50M rows, and set
  `retentionDays` on the collection jobs.

## Runbook

| Symptom | Check | Action |
| --- | --- | --- |
| `/api/health` status `degraded`, `provider.ok=false` | `docker compose logs api \| grep Binance` | Binance may be geo-restricted (451) — the client fails over to `BINANCE_REST_FALLBACKS`; verify egress region |
| `marketData.dataAgeMs` growing | worker logs, `docker compose ps` | restart worker; confirm `sync-tickers` repeatable exists in `/api/admin/infrastructure` |
| `redis.ok=false` | `docker compose logs redis` | API serves from PostgreSQL with in-process fallback; rate limits become per-process until Redis returns |
| 429 for all API clients | `/api/admin/overview` quota columns | a plan quota is exhausted by design; raise the plan row or wait for `X-Quota-Reset` |
| WebSocket clients reconnect-looping | `nginx` logs for 502 on `/socket.io` | confirm `Upgrade`/`Connection` headers and `proxy_read_timeout` |
| Migration fails on start | `docker compose logs api \| tail -50` | `npx prisma migrate status`; restore backup if a destructive migration half-applied |

## Domain, email and OAuth

1. DNS `A`/`AAAA` records for the apex and `www` to the host.
2. `MAIL_DRIVER=smtp` with a real `SMTP_URL` before enabling public signups, otherwise
   verification links only appear in logs.
3. Google OAuth: create an OAuth client, set the redirect URI to
   `https://your-domain.com/api/auth/google/callback`, then set `GOOGLE_CLIENT_ID`/`SECRET`.
4. Stripe: set `STRIPE_SECRET_KEY`, the price IDs, and register the webhook at
   `https://your-domain.com/api/billing/webhook`. Until configured, `/api/billing/checkout`
   returns 503 with an explicit message and the UI shows it.
