# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci
COPY backend/prisma backend/prisma
COPY backend/prisma.config.ts backend/prisma.config.ts
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/src backend/src
COPY frontend frontend
# Prisma requires a syntactically valid URL during generation; no connection is made.
RUN DATABASE_URL=postgresql://build:build@localhost/build npm run build

FROM node:24-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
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
EXPOSE 8443
