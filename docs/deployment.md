# Production deployment

The production Compose stack is separate from the existing development database stack.
It packages the Next.js web app, NestJS API, PostgreSQL, and a one-shot Prisma migration service.
The browser uses the existing Next.js API routes; the API and database are not published.
Only the web port on loopback is published by default.

## Local production smoke test

Requirements: Docker Engine with Compose v2, Git, and Node 22 (for the smoke script).
From repository root:

```sh
cp deploy/.env.production.example .env.production
openssl rand -hex 32
openssl rand -hex 32
# Set POSTGRES_PASSWORD and JWT_SECRET to the two distinct generated values.
docker compose --env-file .env.production -f compose.production.yml up -d --build --wait
docker compose --env-file .env.production -f compose.production.yml ps -a
node deploy/smoke-test.mjs
```

Visit http://localhost:3000. Production auth cookies are Secure; use HTTPS for remote browsers.
The smoke script creates a test user; run it only on a disposable staging database.
Do not use pgAdmin or expose PostgreSQL on public interfaces.
The API health probe checks its HTTP endpoint; the smoke test additionally verifies database-backed auth.
The migrate service must exit successfully before the API starts.

## Cloud VM

Install Docker and Compose on a Linux VM, clone the repository, and configure a private .env.production.
For public access with a domain, point DNS at the VM, allow TCP 80/443, set SHOPVN_DOMAIN and SHOPVN_PUBLIC_URL=https://your-domain, then:

```sh
docker compose --env-file .env.production -f compose.production.yml --profile tls up -d --build --wait
```

Caddy terminates HTTPS and forwards requests to Next.js. Persist its data volume.
Without a domain, use SSH port forwarding for private testing; do not expose the app over public HTTP.
Never commit secrets. No cloud provider or paid service is required by the configuration.

## Operations

Before updates, back up the database (replace shopvn if using other credentials):

```sh
docker compose --env-file .env.production -f compose.production.yml exec -T postgres pg_dump -U shopvn -d shopvn -Fc > shopvn.dump
docker compose --env-file .env.production -f compose.production.yml logs --tail=100 api web migrate
```

Keep backups outside the VM and test restoration to a separate database.
To update, pull a reviewed revision, rebuild and run the same Compose command.
To roll back, deploy the previous revision only if the database migration is backward-compatible;
otherwise follow a reviewed restore/forward-fix plan. Do not use down -v on a persistent deployment.
Images retain workspace tooling for compatibility with the existing Nx configuration; standalone image optimization is deferred.
