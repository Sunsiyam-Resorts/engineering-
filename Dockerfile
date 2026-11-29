# syntax=docker/dockerfile:1
# The full Node image includes OpenSSL and CA certificates. Reuse this base so
# application builds need no separate Debian APT download (often blocked on :80).
FROM node:24-bookworm AS base
RUN openssl version && test -s /etc/ssl/certs/ca-certificates.crt

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY scripts/check-native-deps.cjs scripts/check-native-deps.cjs
RUN node scripts/check-native-deps.cjs && npm ci --include=optional
# Verify native modules on the actual container OS before compiling the app.
RUN node --input-type=module -e "await import('rolldown'); await import('@tailwindcss/oxide'); await import('lightningcss'); await import('sharp')" \
    && ./node_modules/.bin/tsx --version
COPY backend/prisma backend/prisma
COPY backend/prisma.config.ts backend/prisma.config.ts
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/src backend/src
COPY frontend frontend
# Prisma requires a syntactically valid URL during generation; no connection is made.
RUN DATABASE_URL=postgresql://build:build@localhost/build npm run build

FROM base AS api
WORKDIR /app
ENV NODE_ENV=production
# Retain pinned Prisma/tsx tooling for controlled migrations and operator recovery.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/backend ./backend
USER node
WORKDIR /app/backend
EXPOSE 3000
CMD ["node", "dist/server.js"]

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY deploy/docker/nginx.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 8080
