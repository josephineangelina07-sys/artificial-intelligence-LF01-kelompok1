# 01: Prefactor: Ingest Settings resolver

**What to build:** Ingest knobs get a single source of truth. A backend resolver holds the registry of **Ingest Settings** knobs. For each knob the registry records its key, type, description, min, max, env var name and code default. Given the environment, the resolver produces the effective settings and the source of each value (`env` | `default`). Server startup and the ingest pipeline both read their knobs through it, and each **IngestRun** resolves its settings once, at start. This ticket changes no behaviour. It makes tickets 02–05 easy. See spec: `../spec.md`.

v1 registry: max articles per **Topic** and max general articles. These are the two knobs that are env-configurable today.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The resolver exposes the knob registry and returns effective values with their sources.
- [ ] Server startup no longer parses `INGEST_MAX_ARTICLES_PER_TOPIC` or `INGEST_MAX_GENERAL_ARTICLES` directly. It goes through the resolver, and an invalid env value still fails startup with a message naming the variable.
- [ ] Each **IngestRun** resolves its settings once at start and passes them through the existing ingest config to collection and synthesis.
- [ ] Adding a knob means adding one registry entry, with no other wiring for simple integer knobs.
- [ ] Unit tests: env set → `env` source, unset or blank → `default` source, invalid → throws, out-of-range → throws.
- [ ] The existing ingest pipeline and synthesis tests pass unchanged.
- [ ] `npm run check` passes in `backend/`.
