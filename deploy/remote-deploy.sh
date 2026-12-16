#!/usr/bin/env bash
# Runs ON THE VPS, from /opt/newsbit, on every deploy (ADR-0011).
# Copied there by .github/workflows/deploy.yml together with compose.yml and Caddyfile.
#
# Usage:   bash remote-deploy.sh <image_repository> <image_tag> [registry_user] < token
#   image_repository  e.g. ghcr.io/<owner>/<repo> (lowercase); compose appends /backend, /frontend
#   image_tag         commit SHA to run
#   registry_user     GHCR login name; only used when a token is piped on stdin
# stdin: GHCR token. If empty (e.g. manual run, public packages) the login is skipped.
# env:   SKIP_MIGRATIONS=true for a rollback: the database is left as it is.
#
# Safe to re-run. Nothing here builds images: they are pulled, and the build:
# contexts in compose.yml do not exist on the server.
set -euo pipefail

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  echo "Usage: bash remote-deploy.sh <image_repository> <image_tag> [registry_user] < token" >&2
  exit 2
fi

IMAGE_REPOSITORY="$1"
IMAGE_TAG="$2"
REGISTRY_USER="${3:-}"
REGISTRY="${IMAGE_REPOSITORY%%/*}"

cd "$(dirname "${BASH_SOURCE[0]}")"

# Shell variables override .env for Compose interpolation.
export IMAGE_REPOSITORY IMAGE_TAG

# 1. Registry login (short-lived token from stdin), always logged out on exit.
token=""
if [ ! -t 0 ]; then
  token="$(cat)"
fi
if [ -n "${token}" ]; then
  if [ -z "${REGISTRY_USER}" ]; then
    echo "A registry token was given on stdin but no registry_user argument." >&2
    exit 2
  fi
  trap 'docker logout "${REGISTRY}" >/dev/null 2>&1 || true' EXIT
  printf '%s' "${token}" | docker login "${REGISTRY}" -u "${REGISTRY_USER}" --password-stdin
else
  echo "No registry token on stdin; skipping docker login."
fi
unset token

# 2. Pull the images for this tag before touching anything that is running.
echo "Pulling ${IMAGE_REPOSITORY}/{backend,frontend}:${IMAGE_TAG}..."
docker compose pull backend frontend caddy

# 3. Migrations, with the direct/session connection (not the PgBouncer URL).
#    Skipped on rollback: an older image does not know the newer migrations,
#    and they are never reversed.
if [ "${SKIP_MIGRATIONS:-false}" = "true" ]; then
  echo "Rollback: skipping migrations."
else
  #    Read without sourcing so special characters in the URL are safe.
  DIRECT_DATABASE_URL="$(grep -E '^DIRECT_DATABASE_URL=' backend.env | cut -d= -f2- || true)"
  if [ -z "${DIRECT_DATABASE_URL}" ]; then
    echo "DIRECT_DATABASE_URL is missing or empty in $(pwd)/backend.env; refusing to deploy without migrating." >&2
    exit 1
  fi
  echo "Applying migrations..."
  # --pull never: use the image pulled above, never fall back to a build.
  # --no-deps: do not start or restart any other service.
  # If this fails, set -e exits here and the running version keeps serving.
  docker compose run --rm --no-deps --pull never \
    -e DATABASE_URL="${DIRECT_DATABASE_URL}" \
    backend npx prisma migrate deploy
  unset DIRECT_DATABASE_URL
fi

# 4. Persist the version only after migrations succeeded, so manual
#    `docker compose` commands in this folder use the same release.
touch .env
# prune-images.sh tracks the last good release. Before its first run, that is
# whatever .env points at now.
if [ ! -f .release-current ]; then
  old_tag="$(grep -E '^IMAGE_TAG=' .env | cut -d= -f2- || true)"
  if [ -n "${old_tag}" ]; then
    echo "${old_tag}" > .release-current
  fi
fi
tmp_env="$(mktemp .env.XXXXXX)"
grep -vE '^(IMAGE_TAG|IMAGE_REPOSITORY)=' .env > "${tmp_env}" || true
{
  echo "IMAGE_REPOSITORY=${IMAGE_REPOSITORY}"
  echo "IMAGE_TAG=${IMAGE_TAG}"
} >> "${tmp_env}"
chmod 600 "${tmp_env}"
mv "${tmp_env}" .env

# 5. Start the new version.
echo "Starting stack on ${IMAGE_TAG}..."
docker compose up -d --no-build --remove-orphans

# 6. Show the result.
docker compose ps
