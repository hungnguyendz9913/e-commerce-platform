# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
FROM node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NX_DAEMON=false NX_NO_CLOUD=true NEXT_TELEMETRY_DISABLED=1 CI=true
COPY . .
RUN npm ci --no-audit --no-fund
# Prisma config requires a URL even when generating without connecting.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run db:generate

FROM dependencies AS api-build
RUN npm run build:api
RUN test -f apps/api/dist/main.js

FROM dependencies AS web-build
RUN npm run build:web
RUN test -f apps/web/.next/BUILD_ID

# Keep workspace packages and build tooling for the existing Nx/Next config.
# Slimming to standalone output is a separate optimization after smoke tests.
FROM api-build AS api
ENV NODE_ENV=production PORT=3001
RUN chown -R node:node /app
USER node
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]

FROM web-build AS web
ENV NODE_ENV=production PORT=3000
RUN chown -R node:node /app
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "0.0.0.0", "--port", "3000"]

FROM dependencies AS migrate
RUN chown -R node:node /app
USER node
CMD ["npm", "run", "db:migrate:deploy"]
