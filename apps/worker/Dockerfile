# syntax=docker/dockerfile:1.7
# tourism-worker: BullMQ consumers (ClamAV scan + R2 promotion, AI trip planner,
# trending recompute). Build from the repo root:
#   docker compose build worker     (context: ., dockerfile: apps/worker/Dockerfile)
ARG BUN_VERSION=1.4.4

# ---- deps: production node_modules for @tourism/worker and its workspace packages only
FROM oven/bun:${BUN_VERSION}-slim AS deps
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production --filter @tourism/worker

# ---- runtime
FROM oven/bun:${BUN_VERSION}-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app ./
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/worker apps/worker
WORKDIR /app/apps/worker
USER bun
CMD ["bun", "run", "src/index.ts"]
