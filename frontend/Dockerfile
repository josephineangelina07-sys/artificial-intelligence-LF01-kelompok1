# syntax=docker/dockerfile:1
# Production image for the NewsBit frontend (ADR-0011), using Next.js
# `output: "standalone"`.
#
# Next.js fixes these values at build time, so they are build arguments:
# - BACKEND_URL: target of the `/api/*` rewrite. It is also read at runtime by
#   server-side API calls, so set the same value in the container environment.
# - NEXT_PUBLIC_SUPABASE_*: inlined into the browser bundle (public values only).
# - NEXT_PUBLIC_SITE_URL: public origin, used for absolute og:image URLs.

FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS build
ARG BACKEND_URL=http://backend:3006
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL
ENV BACKEND_URL=$BACKEND_URL \
  NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
  NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
  NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx next build

FROM base AS runtime
ENV NODE_ENV=production \
  HOSTNAME=0.0.0.0 \
  PORT=3005
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# Standalone output leaves out `public/`. Without this copy, the PWA icons,
# the service worker (sw.js) and logo.png all 404 in production.
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3005
CMD ["node", "server.js"]
