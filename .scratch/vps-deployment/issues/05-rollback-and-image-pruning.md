# 05: Rollback to a Previous Commit and Image Pruning

**What to build:** A developer can roll production back to any earlier commit by running the deploy workflow manually from the Actions UI with that commit's SHA. The workflow reuses the images already in GHCR, without rebuilding, and runs the same pull/up/smoke-check path. After each successful deploy, old images on the VPS are pruned while the previous one is kept, so the disk stays bounded and rollback stays fast (parent spec: `vps-deployment`).

**Blocked by:** 04

**Status:** resolved

- [x] The deploy workflow accepts `workflow_dispatch` with an optional `sha` input. When given, it skips the build and the migrations and deploys that SHA's images. When omitted, it deploys the current `main` HEAD the normal way.
- [x] A dispatch with a SHA that has no image in GHCR fails early with a clear message, before touching the VPS.
- [x] Manual and automatic deploys share the same concurrency group.
- [x] After a successful smoke check, images on the VPS are pruned, keeping the currently running tag and the previous one.
- [x] The deployment guide gains a "Rollback" section. It says rollback does not reverse migrations.
- [x] Demo: roll back to the previous SHA from the Actions UI, see the site serve the older version, then roll forward again.

## Comments

- `deploy.yml` gained `workflow_dispatch` and a `resolve` job that picks the SHA, expands short SHAs, and on rollback checks both images in GHCR before the VPS is contacted. `build` is skipped on rollback; `remote-deploy.sh` gets `SKIP_MIGRATIONS=true`.
- A rollback runs the old images with the deploy files from current `main`, because older scripts do not support skipping migrations.
- `deploy/prune-images.sh` runs after the smoke check and keeps the running tag and the previous good one (tracked in `/opt/newsbit/.release-current` and `.release-previous`).
- Dispatch without a SHA does not run the CI checks; the guide says so.
- Verified locally: actionlint and shellcheck clean, pruning exercised with throwaway image tags, `remote-deploy.sh` run in both modes against a stub `docker`.
- Demo on production (2026-12-11 WIB): run 48613619410 rolled back to `d955ec3` (build skipped, migrations skipped, health check passed, `c310f4b` kept as previous); run 48614920791 rolled forward to `c310f4b`. Checked from the run logs; the two versions look the same in the browser.
