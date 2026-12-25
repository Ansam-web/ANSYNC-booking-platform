# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS builder
COPY . .
# Only public build configuration and dummy, non-functional values needed for
# import-time validation. Real credentials are injected at runtime by Compose.
ARG NEXT_PUBLIC_REALTIME_URL=http://localhost:3001
ENV NEXT_PUBLIC_REALTIME_URL=$NEXT_PUBLIC_REALTIME_URL \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    TENANT_DATABASE_URL=postgresql://build:build@localhost:5432/build \
    SESSION_SECRET=build-only-placeholder-not-a-runtime-secret \
    APP_URL=http://localhost:3000
RUN npm run build

FROM base AS app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --chown=node:node scripts/container-start.mjs ./scripts/
USER node
EXPOSE 3000
CMD ["node", "scripts/container-start.mjs", "app"]

FROM base AS worker-dependencies
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM base AS worker
ENV NODE_ENV=production
COPY --from=worker-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node realtime ./realtime
COPY --chown=node:node database ./database
USER node
EXPOSE 3001
CMD ["node", "scripts/container-start.mjs", "realtime"]
