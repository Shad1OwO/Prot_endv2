# Deploying เที่ยวกัน (tourism-platform)

One Docker host runs the whole stack behind a Cloudflare Tunnel. Nothing listens on a public port:
`cloudflared` dials out to Cloudflare and forwards traffic to `web` and `api` over the `edge` network.

```
Internet ── Cloudflare ── tunnel ── cloudflared ─┬─ /api/*  → tourism-api:4520  (Elysia, Bun)
                                                  └─ /*      → tourism-web:3000  (Next.js standalone)
web ──(app, internal)──► api ──(data, internal)──► postgres (PostGIS) · redis · clamav
worker ──(app, data, egress)──► postgres · redis · clamav · R2 · AI endpoint
otel-collector · prometheus · grafana on `app` (grafana also on `edge`, see §4)
```

| Network | Internal | Members |
| --- | --- | --- |
| `edge` | no | cloudflared, web, api, grafana |
| `app` | **yes** | web, api, worker, otel-collector, prometheus, grafana |
| `data` | **yes** | api, worker, postgres, redis, clamav |
| `egress` | no | worker, clamav (signature updates) |

## 1. Host prerequisites

- Linux x86_64 or arm64 with Docker Engine 24+ and the Compose v2 plugin (`docker compose version`).
- `openssl` (used by `scripts/deploy.sh` to generate secrets).
- 4 GB RAM minimum. ClamAV alone uses about 1.5 GB once its signatures are loaded.

```bash
git clone <your-repo-url> tourism-platform && cd tourism-platform
cp .env.example .env
```

Edit `.env`. These are the values production needs:

| Variable | Value |
| --- | --- |
| `APP_HOST` | Public hostname, e.g. `travel.example.com`. Web and API share this origin. |
| `CLOUDFLARE_TUNNEL_TOKEN` | Token of the tunnel created in §2. |
| `REDIS_PASSWORD` | Long random string: `openssl rand -hex 32`. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth client from §5. |
| `ADMIN_EMAILS` | Comma-separated Google accounts promoted to `admin` when they sign in. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | See §3. |
| `NEXT_PUBLIC_R2_PUBLIC_URL` | Public bucket domain, e.g. `https://media.travel.example.com`. |
| `AI_API_KEY` (optional) | OpenAI-compatible key. Leave empty to use the built-in DB-grounded heuristic planner. |

`compose.yml` sets `NODE_ENV=production`, `DEV_AUTH_BYPASS=false` and `CLAMAV_BYPASS_DEV=false` itself.
`scripts/deploy.sh` refuses to deploy if the rendered config turns either bypass on.

Docker secrets (`secrets/postgres_password.txt`, `secrets/grafana_password.txt`) are created on the
first deploy. See `secrets/README.md` for how to create them by hand and why their permissions are set as they are.

## 2. Cloudflare Tunnel routes

Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel** (type *Cloudflared*).
Copy the token into `CLOUDFLARE_TUNNEL_TOKEN`, then add **Public hostnames** in this order.
Rules are matched top-down, so the API rule must come before the catch-all:

| # | Hostname | Path | Service |
| --- | --- | --- | --- |
| 1 | `travel.example.com` | `^/api/` | `http://tourism-api:4520` |
| 2 | `travel.example.com` | *(empty, catch-all)* | `http://tourism-web:3000` |
| 3 (optional) | `grafana.travel.example.com` | *(empty)* | `http://grafana:3000` (protect with Access, §4) |

The same routes as a locally-managed `config.yml`:

```yaml
ingress:
  - hostname: travel.example.com
    path: ^/api/
    service: http://tourism-api:4520
  - hostname: travel.example.com
    service: http://tourism-web:3000
  - hostname: grafana.travel.example.com
    service: http://grafana:3000
  - service: http_status:404
```

Notes:

- `tourism-api` and `tourism-web` are network aliases on `edge` (see `compose.yml`).
- Every route lives under `/api` (`/api/healthz`, `/api/auth/*`, `/api/v1/*`). The web app has no
  `src/app/api` routes, so the two path spaces never collide.
- `/api/metrics` returns 404 whenever `cf-connecting-ip` is present, so only Prometheus can read it over the internal `app` network.
- SSR never hairpins through Cloudflare. The web container calls `http://api:4520` (`INTERNAL_API_ORIGIN`)
  and forwards the visitor's `cookie` and `cf-connecting-ip`.
- SSL/TLS mode: **Full**. Turn on **Always Use HTTPS**. Session cookies are `Secure`.

## 3. Cloudflare R2 (media)

1. **R2 → Create bucket** named `tourism-media` (or whatever you set in `R2_BUCKET_NAME`).
2. **Settings → Public access → Custom domain**: connect `media.travel.example.com`, then put it in
   `NEXT_PUBLIC_R2_PUBLIC_URL`. Only the `public/` prefix is ever linked. Uploads first land in `quarantine/`,
   and the worker copies them to `public/` only after ClamAV reports them clean.
3. **R2 → Manage API tokens → Create API token**: permission *Object Read & Write*, scoped to this bucket
   only. Copy the Access Key ID and Secret into `.env`, and your Account ID into `R2_ACCOUNT_ID`.
4. **Settings → CORS policy**. Browsers `PUT` straight to the presigned URL on
   `<account>.r2.cloudflarestorage.com`, so allow the app origin:

```json
[
  {
    "AllowedOrigins": ["https://travel.example.com"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

   For local development against a real bucket, add `"http://localhost:3000"` to `AllowedOrigins`.
   The same policy for `wrangler r2 bucket cors set tourism-media --file cors.json`:

```json
{
  "rules": [
    {
      "allowed": {
        "origins": ["https://travel.example.com"],
        "methods": ["PUT", "GET", "HEAD"],
        "headers": ["content-type"]
      },
      "exposeHeaders": ["ETag"],
      "maxAgeSeconds": 3600
    }
  ]
}
```

5. Recommended: **Settings → Object lifecycle rules**. Add a rule for prefix `quarantine/` that deletes objects
   after 2 days. This clears out uploads that were abandoned before the scan finished.

## 4. Grafana (optional, protected)

Grafana is on `edge` only so the tunnel can reach it. Before you add hostname #3, create an application under
**Zero Trust → Access → Applications → Self-hosted** for `grafana.travel.example.com`, with an *Allow* policy
for your team's emails. Sign in as `admin` with the password in `secrets/grafana_password.txt`. Then add a
Prometheus data source with URL `http://prometheus:9090`. Alert rules are in `ops/alerts.yml`.

If you don't want Grafana reachable from outside, remove `edge` from `services.grafana.networks` in `compose.yml`.

## 5. Google OAuth

Google Cloud Console → **APIs & Services → Credentials → OAuth client ID** (type *Web application*):

- Authorized JavaScript origin: `https://travel.example.com`
- Authorized redirect URI: `https://travel.example.com/api/auth/google/callback`

## 6. Deploy

```bash
bash scripts/deploy.sh --seed      # first deploy: build, migrate, seed 77 provinces + places + community trips
bash scripts/deploy.sh             # every later deploy: build, migrate, roll out
```

The script:

1. Validates `.env` with `docker compose config`.
2. Blocks dev bypasses.
3. Creates any missing secrets.
4. Builds `web`, `api` and `worker`.
5. Starts `postgres` and `redis`, then runs migrations (and the seed, with `--seed`).
6. Starts everything and waits for `api` and `web` to report healthy.

### Manual equivalents

```bash
# Rebuild and roll out the application containers
docker compose up -d --build web api worker

# Database CLI inside the running api container (working dir /app/apps/api)
docker compose exec api bun run migrate
docker compose exec api bun run seed       # idempotent: upserts by natural keys and recomputes counters

# Logs and health
docker compose ps
docker compose logs -f api worker
docker compose exec api bun /app/apps/api/healthcheck.ts && echo api healthy
```

### Zero-cache rebuild

Do a zero-cache rebuild after changing `APP_HOST` or `NEXT_PUBLIC_R2_PUBLIC_URL`, because both are baked into the web bundle
at build time. Also do one when you suspect a stale layer:

```bash
bash scripts/deploy.sh --fresh
# or by hand:
docker compose build --pull --no-cache web api worker
docker compose up -d --force-recreate web api worker
# discard every cached build layer on the host as well (slower next build):
docker builder prune -af
```

## 7. Smoke test

```bash
curl -fsS https://travel.example.com/api/healthz         # {"ok":true,"db":"up","redis":"up"}
curl -s -o /dev/null -w '%{http_code}\n' https://travel.example.com/api/metrics   # 404 from the internet
curl -fsS -o /dev/null https://travel.example.com/        # 200
```

Then in a browser:

1. Sign in with Google using an `ADMIN_EMAILS` account.
2. Open `/admin`. The ClamAV card shows the scan queue counts.
3. Propose a place with a photo at `/places/new`. The uploader moves through "กำลังสแกนความปลอดภัย..." and ends at
   "✅ ปลอดภัย พร้อมแสดงผล".
4. Approve the place in `/admin/places`.

## 8. Backups and restore

```bash
docker compose exec -T postgres pg_dump -U travelncz -Fc travelapp > backup-$(date +%F).dump
docker compose exec -T postgres pg_restore -U travelncz -d travelapp --clean --if-exists < backup-2026-01-01.dump
```

Back up `secrets/` separately. The `postgres_data` volume can only be opened with the original `postgres_password.txt`.

## 9. Images

| Image | Base | User | Entrypoint |
| --- | --- | --- | --- |
| `tourism-web` | `node:24-bookworm-slim` | `nextjs` (1001) | `node apps/web/server.js` (Next.js standalone) |
| `tourism-api` | `oven/bun:1.4.4-slim` | `bun` (1000) | `bun run src/index.ts`, plus `bun run migrate` / `bun run seed` |
| `tourism-worker` | `oven/bun:1.4.4-slim` | `bun` (1000) | `bun run src/index.ts` |

All three use the repo root as build context (see `.dockerignore`: no `.env`, `secrets/` or tests in any image).
The api and worker images install only their own production dependency closure, with
`bun install --production --filter`, from the committed `bun.lock`.
