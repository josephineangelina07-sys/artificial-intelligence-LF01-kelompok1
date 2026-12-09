# 05: Rollback to a Previous Commit and Image Pruning

**What to build:** A developer can roll production back to any earlier commit by running the deploy workflow manually from the Actions UI with that commit's SHA. The workflow reuses the images already in GHCR, without rebuilding, and runs the same pull/up/smoke-check path. After each successful deploy, old images on the VPS are pruned while the previous one is kept, so the disk stays bounded and rollback stays fast (parent spec: `vps-deployment`).

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] The deploy workflow accepts `workflow_dispatch` with an optional `sha` input. When given, it skips the build and the migrations and deploys that SHA's images. When omitted, it deploys the current `main` HEAD the normal way.
- [ ] A dispatch with a SHA that has no image in GHCR fails early with a clear message, before touching the VPS.
- [ ] Manual and automatic deploys share the same concurrency group.
- [ ] After a successful smoke check, images on the VPS are pruned, keeping the currently running tag and the previous one.
- [ ] The deployment guide gains a "Rollback" section. It says rollback does not reverse migrations.
- [ ] Demo: roll back to the previous SHA from the Actions UI, see the site serve the older version, then roll forward again.
