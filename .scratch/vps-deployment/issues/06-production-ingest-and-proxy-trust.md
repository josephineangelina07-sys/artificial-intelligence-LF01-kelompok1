# 06: Scheduled Ingest Against Production and Real Client IPs

**What to build:** The existing scheduled ingest workflow builds each day's **Digest** on production by triggering an **IngestRun** through the public domain. Behind Caddy and the Next.js proxy, the backend's per-IP rate limits see each reader's real IP. The behaviour of a deploy that lands during a RUNNING **IngestRun** is known and documented (parent spec: `vps-deployment`).

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] The `INGEST_API_URL` secret points at the production origin. A manual `workflow_dispatch` of the daily ingest workflow ends with the **IngestRun** COMPLETED, and today's **Digest** is visible on the site.
- [ ] `ENABLE_IN_PROCESS_CRON` is `false` in production, so an **IngestRun** is never triggered both by GitHub Actions and by the server.
- [ ] `TRUST_PROXY` is set to the hop count that makes the backend resolve the reader's real IP (expected 2: Caddy + Next.js). Verify this by checking what the backend sees in `X-Forwarded-For` / `req.ip`. Record the final value in the deployment guide.
- [ ] Check that a backend restart during a RUNNING **IngestRun** leaves the run to expire through its lease and be marked FAILED by the next run, so that no run stays blocked forever. Document the outcome, and the fact that deploys near the 07:00 / 12:00 / 18:00 WIB slots can drop that slot's run, in the deployment guide. Making the deploy wait for an active run is optional and only needed if the check finds a real blocking problem.
