# Production deployment

The production Compose stack packages the Next.js web app, NestJS API, PostgreSQL, and a one-shot Prisma migration service.
The browser uses the Next.js API routes. By default, Compose publishes only the web port on loopback.

## SMTP configuration

Copy deploy/.env.production.example to .env.production and set distinct random values for POSTGRES_PASSWORD and JWT_SECRET with openssl rand -hex 32. Keep this file private. Set SHOPVN_PUBLIC_URL to the public HTTPS origin. HTTP is supported for loopback testing. The API appends /reset-password to this origin.

| Variable | Value |
| --- | --- |
| SMTP_HOST | SMTP relay hostname or IP address |
| SMTP_FROM | Sender email address authorized by your relay |
| SMTP_SECURITY | starttls (default) requires TLS after connecting. tls uses implicit TLS. none is for an isolated disposable relay such as Mailpit. |
| SMTP_PORT | Port provided by the relay. Leave blank for 587 with STARTTLS or 465 with implicit TLS. |
| SMTP_USER and SMTP_PASSWORD | Set both when the relay requires authentication. They require TLS. |

The API validates these settings at startup. A relay outage produces a sanitized error in the API logs. Users still get the same forgot-password response whether an account exists or the relay rejects the message. Confirm SMTP connectivity and sender authorization with a real password reset after deployment.

Production reset links carry the one-time token in a URL fragment. The browser submits it in the reset request body. Avoid configuring any proxy or tracing middleware to log authentication request bodies.

## Local production smoke test

Use Docker Engine with Compose v2 and Node 22. Run the following from the repository root on a disposable stack. The smoke override starts Mailpit and publishes its inbox API on loopback. It overrides SMTP settings for the disposable stack.

```sh
cp deploy/.env.production.example .env.production
# Fill in POSTGRES_PASSWORD and JWT_SECRET with distinct random values.
# Keep SHOPVN_PUBLIC_URL=http://localhost:3000 for this test.
export COMPOSE_FILE=compose.production.yml:deploy/compose.smoke.yml
export COMPOSE_ENV_FILES=.env.production
export COMPOSE_PROJECT_NAME=shopvn-smoke
docker compose up -d --build --wait
docker compose ps -a
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < deploy/smoke-fixture.sql
node deploy/smoke-test.mjs
docker compose down -v --remove-orphans
unset COMPOSE_FILE COMPOSE_ENV_FILES COMPOSE_PROJECT_NAME
```

The test verifies that the storefront renders a product seeded in PostgreSQL. It also covers account registration, login, secure cookies, SMTP delivery, the reset link, password change, and session revocation. The API starts only after Prisma migrations succeed. Keep the smoke fixture and Mailpit inbox confined to disposable environments.

## Cloud VM

Install Docker and Compose on a Linux VM, clone the repository, and configure a private .env.production with your SMTP relay settings.
For public HTTPS, point DNS at the VM, allow TCP 80/443, set SHOPVN_DOMAIN to the domain and SHOPVN_PUBLIC_URL to its HTTPS origin, then run:

```sh
docker compose --env-file .env.production -f compose.production.yml --profile tls up -d --build --wait
```

Caddy terminates HTTPS and forwards requests to Next.js. Persist its data volume. Production auth cookies carry the Secure attribute. For private testing without a domain, use SSH port forwarding and a loopback URL.

## Operations

Before updates, back up the database (substitute your configured database user and name):

```sh
docker compose --env-file .env.production -f compose.production.yml exec -T postgres pg_dump -U shopvn -d shopvn -Fc > shopvn.dump
docker compose --env-file .env.production -f compose.production.yml logs --tail=100 api web migrate
```

Keep backups outside the VM and test restoration to a separate database.
To update, pull a reviewed revision, rebuild and run the same Compose command.
To roll back, deploy the previous revision only if the database migration is backward-compatible. Otherwise follow a reviewed restore or forward-fix plan. Use down without -v on a persistent deployment.
Images retain workspace tooling for compatibility with the existing Nx configuration.

## Demonstration payments

The production Compose configuration defaults to COD. To enable the simulator on a demo or test stack, add `PAYMENT_MOCK_ENABLED=true` and a freshly generated `PAYMENT_MOCK_SIGNING_SECRET` to your deployment environment. Generate the secret with `openssl rand -hex 32` and configure the same value on each API instance. Use `PAYMENT_MOCK_TTL_SECONDS` to set the order payment deadline in seconds (5–3600, default 900).

Run `prisma migrate deploy` as part of the existing startup sequence. The Compose migrate service applies the payment schema before the API starts. All mock UI actions use the same-origin storefront proxy. A demo decision is recorded by the API and sent through its signed IPN handler. Production payment configuration requires no external credentials. Use [the smoke stack](testing.md#browser-and-production-smoke) to exercise checkout with a disposable database.
