# 03: Optional cheaper model for topic classification

**What to build:** The maintainer can point `classifyTopics` at a separate, cheaper model by setting `OPENROUTER_CLASSIFY_MODEL`. When it is unset or blank, classification keeps using `OPENROUTER_MODEL` (default `openai/gpt-oss-120b`), so nothing changes unless the maintainer opts in. `synthesizeTopic` always uses the main model. ADR 0007 still holds for synthesis and chat. See spec: `../spec.md`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] When `OPENROUTER_CLASSIFY_MODEL` is set, `classifyTopics` requests go out with that model.
- [ ] When it is unset or blank, `classifyTopics` uses the main model.
- [ ] `synthesizeTopic` and Story chat always use the main model, whatever this variable says.
- [ ] The per-call usage log line for `classifyTopics` reports the model that was actually used. If 01 has landed, the usage summary does too.
- [ ] The env var is documented next to `OPENROUTER_MODEL`.
- [ ] Adapter tests with mocked `openai` cover both the set and unset cases.
- [ ] `npm run check` passes in `backend/`.
