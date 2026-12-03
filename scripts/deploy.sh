#!/usr/bin/env bash
# Production deploy for tourism-platform on a single Docker host.
#
#   scripts/deploy.sh                 build web/api/worker, migrate, start everything
#   scripts/deploy.sh --fresh         same, but rebuild images with zero layer cache (--pull --no-cache)
#   scripts/deploy.sh --seed          also run the idempotent seed after migrating
#   scripts/deploy.sh --skip-build    restart with the images already built
#
# See deploy.md for first-time setup (Cloudflare Tunnel routes, R2 bucket + CORS, Google OAuth).
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

FRESH=0
SEED=0
BUILD=1

usage() {
  sed -n '2,9p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

for arg in "$@"; do
  case "$arg" in
    --fresh) FRESH=1 ;;
    --seed) SEED=1 ;;
    --skip-build) BUILD=0 ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "unknown option: $arg" >&2
      usage >&2
      exit 2
      ;;
  esac
done

log() { printf '\033[1;34m[deploy]\033[0m %s\n' "$*"; }
die() {
  printf '\033[1;31m[deploy] %s\033[0m\n' "$*" >&2
  exit 1
}

# ---------------------------------------------------------------- preflight
command -v docker >/dev/null 2>&1 || die "docker is not installed"
docker compose version >/dev/null 2>&1 || die "the docker compose v2 plugin is required"
[[ -f .env ]] || die ".env not found: cp .env.example .env and set APP_HOST, CLOUDFLARE_TUNNEL_TOKEN, REDIS_PASSWORD, R2_*, GOOGLE_*"

# `config` fails on any missing required variable (${VAR:?...} in compose.yml).
rendered="$(docker compose config)" || die "compose.yml did not render: fix the variables reported above"

# Hard safety rails: dev-only switches must never reach production containers.
if grep -Eq '(DEV_AUTH_BYPASS|CLAMAV_BYPASS_DEV): "?(true|1)"?$' <<<"$rendered"; then
  die "DEV_AUTH_BYPASS / CLAMAV_BYPASS_DEV is enabled in the rendered compose config; refusing to deploy"
fi
grep -Eq 'NODE_ENV: "?production"?$' <<<"$rendered" || die "NODE_ENV must be production in compose.yml"

# ---------------------------------------------------------------- secrets
project="${COMPOSE_PROJECT_NAME:-tourism-platform}"
mkdir -p secrets
chmod 700 secrets

ensure_secret() {
  local file="secrets/$1.txt" bytes="$2" volume="$3"
  if [[ -s "$file" ]]; then
    return
  fi
  if [[ -n "$volume" ]] && docker volume inspect "${project}_${volume}" >/dev/null 2>&1; then
    die "$file is missing but volume ${project}_${volume} already exists; restore the original secret instead of generating a new one"
  fi
  command -v openssl >/dev/null 2>&1 || die "openssl is required to generate $file"
  log "generating $file"
  (umask 077 && openssl rand -base64 "$bytes" | tr -d '\n/+=' >"$file")
}

ensure_secret postgres_password 32 postgres_data
ensure_secret grafana_password 24 grafana_data
# Compose bind-mounts file secrets with host permissions. The containers run as
# different non-root uids (bun 1000, postgres 70, grafana 472), so the files are
# world-readable while the 0700 secrets/ directory keeps other host users out.
chmod 644 secrets/postgres_password.txt secrets/grafana_password.txt

# ---------------------------------------------------------------- build
if [[ "$BUILD" == 1 ]]; then
  if [[ "$FRESH" == 1 ]]; then
    log "rebuilding web, api and worker with zero cache"
    docker compose build --pull --no-cache web api worker
  else
    log "building web, api and worker"
    docker compose build --pull web api worker
  fi
fi

# ---------------------------------------------------------------- data + migrations
log "starting postgres and redis"
docker compose up -d --wait postgres redis

log "applying database migrations"
docker compose run --rm --no-deps api bun run migrate

if [[ "$SEED" == 1 ]]; then
  log "seeding Thailand geography, places and community trips (idempotent)"
  docker compose run --rm --no-deps api bun run seed
fi

# ---------------------------------------------------------------- rollout
log "starting the full stack"
docker compose up -d --remove-orphans

wait_healthy() {
  local service="$1" timeout="$2" waited=0 id status
  id="$(docker compose ps -q "$service")"
  [[ -n "$id" ]] || die "service $service is not running"
  while :; do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id")"
    case "$status" in
      healthy) log "$service is healthy"; return 0 ;;
      unhealthy | exited | dead)
        docker compose logs --tail 80 "$service" >&2 || true
        die "$service is $status"
        ;;
    esac
    if ((waited >= timeout)); then
      docker compose logs --tail 80 "$service" >&2 || true
      die "$service did not become healthy within ${timeout}s (last status: $status)"
    fi
    sleep 3
    waited=$((waited + 3))
  done
}

wait_healthy api 180
wait_healthy web 180

docker image prune -f >/dev/null
docker compose ps
log "done. ClamAV may need a few minutes on first boot to download signatures; uploads stay in 'scanning' until it is healthy."
