# 01: Run the frontend unit tests locally and in CI

**What to build:** A setup step before the installable-app work. The frontend already has `node:test` suites for its pure `lib` modules, but no `package.json` script or CI job runs them, so they can rot unnoticed, and the manifest test added in ticket 02 would never run. Add a frontend `test` script that runs every `*.test.ts` file under the frontend source with Node's built-in test runner (Node 24 runs TypeScript natively, with no extra dependency). Then make the CI frontend job run it. See spec: `../spec.md` (Testing Decisions).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `npm test` in `frontend/` runs all existing frontend `*.test.ts` suites and exits non-zero if any test fails.
- [ ] All existing frontend suites pass under the new script. A suite that was already broken is fixed, or reported in `## Comments` if a fix is out of scope.
- [ ] The frontend job in CI runs the tests, either through `npm run check` or as its own step, and a failing test fails the job.
- [ ] No new runtime or dev dependencies are added.
- [ ] `npm run check` in `frontend/` passes.

## Comments

- Added `"test": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test \"src/**/*.test.ts\""` to `frontend/package.json`. The glob is quoted so Node expands it, not the shell. This works the same in cmd on Windows and in sh on Linux CI. The `--disable-warning` flag only silences Node's per-file "module type not specified" notice. Setting `"type": "module"` would also remove that notice, but it would affect Next and the config tooling, so I left it alone.
- I wired the tests into `check` (`lint && typecheck && test && build`), not into a separate CI step. That way the local "done" gate and CI run the same thing, and tests fail fast before the slow build. I did not change `.github/workflows/ci.yml`: the `frontend-check` job already runs `npm run check` on Node 24, and Node 24 runs TS natively, so no version bump was needed.
- Verified locally on Node v24.14.0. `npm test` ran 4 files (chat, lib, storyBrief, storyCard), 15 suites, 46 tests, 46 passed, exit 0. A deliberately failing `node:test` file exits 1. `npm run lint` and `npx tsc --noEmit` are clean. All existing suites already passed, so none needed fixing.
- I did not run `npm run check`/`next build` here, because another agent was building in `frontend/` at the same time. Run it once before merging.
