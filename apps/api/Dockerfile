# syntax=docker/dockerfile:1.7
# tourism-api: ElysiaJS on Bun. Build from the repo root:
#   docker compose build api        (context: ., dockerfile: apps/api/Dockerfile)
# Database CLI inside the running container (working dir /app/apps/api):
#   docker compose exec api bun run migrate
#   docker compose exec api bun run seed
ARG BUN_VERSION=1.4.4

# ---- deps: production node_modules for @tourism/api and its workspace packages only
FROM oven/bun:${BUN_VERSION}-slim AS deps
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production --filter @tourism/api

# ---- runtime: Bun executes the TypeScript sources directly (no bundling step)
FROM oven/bun:${BUN_VERSION}-slim AS runtime
ENV NODE_ENV=production \
    API_PORT=4520
WORKDIR /app
COPY --from=deps /app ./
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/api apps/api
WORKDIR /app/apps/api
# Sources stay root-owned and read-only for the unprivileged `bun` user (uid 1000).
USER bun
EXPOSE 4520
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD ["bun", "/app/apps/api/healthcheck.ts"]
CMD ["bun", "run", "src/index.ts"]
