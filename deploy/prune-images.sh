#!/usr/bin/env bash
# Runs ON THE VPS, from /opt/newsbit, after a deploy passed its smoke check.
# Keeps the images of the running release and of the previous good one (so a
# rollback needs no download) and removes every other NewsBit image.
#
# Usage: bash prune-images.sh
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

repository="$(grep -E '^IMAGE_REPOSITORY=' .env | cut -d= -f2- || true)"
current="$(grep -E '^IMAGE_TAG=' .env | cut -d= -f2- || true)"
if [ -z "${repository}" ] || [ -z "${current}" ]; then
  echo "IMAGE_REPOSITORY or IMAGE_TAG is missing in $(pwd)/.env; not pruning." >&2
  exit 1
fi

# Remember the two releases. Redeploying the same tag keeps the old "previous".
last="$(cat .release-current 2>/dev/null || true)"
if [ -n "${last}" ] && [ "${last}" != "${current}" ]; then
  echo "${last}" > .release-previous
fi
echo "${current}" > .release-current
previous="$(cat .release-previous 2>/dev/null || true)"

echo "Keeping ${current} (running) and ${previous:-nothing else} (previous)."

for service in backend frontend; do
  image="${repository}/${service}"
  tags="$(docker image ls "${image}" --format '{{.Tag}}')"
  while read -r tag; do
    if [ -z "${tag}" ] || [ "${tag}" = "<none>" ] ||
      [ "${tag}" = "${current}" ] || [ "${tag}" = "${previous}" ]; then
      continue
    fi
    # An image still in use cannot be removed; that must not fail the deploy.
    docker image rm "${image}:${tag}" || echo "Could not remove ${image}:${tag}; skipping." >&2
  done <<< "${tags}"
done
