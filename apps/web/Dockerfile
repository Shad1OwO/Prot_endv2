# syntax=docker/dockerfile:1.7
# tourism-web: Next.js standalone server. Build from the repo root:
#   docker compose build web        (context: ., dockerfile: apps/web/Dockerfile)
# NEXT_PUBLIC_* values are inlined into the client bundle at build time, so a
# change of APP_HOST or the R2 public domain requires rebuilding this image.
ARG BUN_VERSION=1.4.4
ARG NODE_VERSION=24

FROM oven/bun:${BUN_VERSION}-slim AS bun

# ---- builder: Node runs `next build`; Bun only installs the workspace from bun.lock
FROM node:${NODE_VERSION}-bookworm-slim AS builder
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
# Full install: the build type-checks the Eden client against @tourism/api's route types.
RUN bun install --frozen-lockfile

COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/api apps/api
COPY apps/web apps/web

ARG NEXT_PUBLIC_API_ORIGIN
ARG NEXT_PUBLIC_WEB_ORIGIN
ARG NEXT_PUBLIC_R2_PUBLIC_URL=""
RUN for name in NEXT_PUBLIC_API_ORIGIN NEXT_PUBLIC_WEB_ORIGIN; do \
      eval "value=\${$name:-}"; \
      if [ -z "$value" ]; then echo "build arg $name is required" >&2; exit 1; fi; \
    done
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_API_ORIGIN=${NEXT_PUBLIC_API_ORIGIN} \
    NEXT_PUBLIC_WEB_ORIGIN=${NEXT_PUBLIC_WEB_ORIGIN} \
    NEXT_PUBLIC_R2_PUBLIC_URL=${NEXT_PUBLIC_R2_PUBLIC_URL}
WORKDIR /app/apps/web
RUN bun run build

# ---- runner: traced standalone output only, unprivileged `nextjs` user
FROM node:${NODE_VERSION}-bookworm-slim AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs --no-create-home nextjs
WORKDIR /app
# outputFileTracingRoot is the monorepo root, so server.js lives under apps/web/.
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/web/server.js"]
