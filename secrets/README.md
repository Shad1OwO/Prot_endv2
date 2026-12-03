# Docker secrets

Create these files before `docker compose up` (they are git-ignored):

```bash
openssl rand -base64 32 | tr -d '\n/+=' > secrets/postgres_password.txt
openssl rand -base64 24 | tr -d '\n/+=' > secrets/grafana_password.txt
chmod 700 secrets
chmod 644 secrets/*.txt
```

- `postgres_password.txt` is mounted at `/run/secrets/postgres_password` in `postgres`, `api` and `worker`.
  `packages/shared/src/env.ts` builds `postgresql://travelncz:<secret>@postgres:5432/travelapp` from it.
- `grafana_password.txt` is mounted into `grafana` as the admin password.

`scripts/deploy.sh` generates both files on first deploy if they are missing (and refuses to
regenerate `postgres_password.txt` once the `postgres_data` volume exists).

Why `644` files inside a `700` directory: Compose (non-Swarm) bind-mounts file secrets with their
host permissions, and the containers read them as different non-root users (`bun` 1000,
`postgres` 70, `grafana` 472). The directory mode keeps other host accounts out.

Local `bun dev` never reads this folder: it uses `DATABASE_URL` from `.env`.
