# syntax=docker/dockerfile:1
# Production image for the NewsBit backend (ADR-0011).
# The same image serves the API (`node dist/server.js`) and runs one-off
# `npx prisma migrate deploy` before a deploy, so it ships the Prisma CLI,
# schema and migrations.

FROM node:24-bookworm-slim AS base
# Prisma's schema engine (used by `migrate deploy`) needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV PRISMA_HIDE_UPDATE_MESSAGE=1

# The `prepare` script installs husky git hooks from the repo root, which does
# not exist inside the image. Install scripts must still run: Prisma's
# postinstall downloads the schema engine for this platform.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm pkg delete scripts.prepare && npm ci

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm pkg delete scripts.prepare && npm ci --omit=dev && npm cache clean --force

FROM base AS runtime
ENV NODE_ENV=production \
  PORT=3006
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json prisma.config.ts ./
COPY --chown=node:node config ./config
COPY --chown=node:node prisma ./prisma
USER node
EXPOSE 3006
CMD ["node", "dist/server.js"]
