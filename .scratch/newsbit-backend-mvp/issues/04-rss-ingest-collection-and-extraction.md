# 04: RSS Ingest Collection, Zombie-RSS Guard & SourceArticle Extraction

**What to build:** Authenticated `POST /api/v1/internal/ingest` collection stage that fetches verified RSS feeds from CNN Indonesia, Detik, and ANTARA in parallel, defends against failed/timeout/zombie feeds, deduplicates by `canonicalUrl`, extracts article bodies via Mozilla Readability with excerpt fallback, persists `Digest` and `SourceArticle` records, and reports per-source partial-success metrics.

**Blocked by:** 03: Daily Digest & Story Read API

**Status:** ready-for-agent

- [ ] `POST /api/v1/internal/ingest` requires `X-Ingest-Secret` verified with constant-time comparison and returns `403 FORBIDDEN` when missing or mismatched.
- [ ] Config-driven feed registry maps verified active RSS sections for CNN Indonesia (all 8 canonical topics), Detik (all 8 canonical topics: berita, finance, inet, internasional, sport, hot, health/food, oto), and ANTARA (`top-news.xml`, `terkini.xml`, `politik.xml`, `ekonomi-finansial.xml`, `hiburan.xml`, `lifestyle.xml`, `otomotif.xml`), explicitly excluding Kompas.com and stale/404 ANTARA feeds (`dunia.xml`, `olahraga.xml`, `tekno.xml`, `hukum.xml`, `nasional.xml`).
- [ ] Fetches RSS feeds in parallel with per-source timeout, up to 2 retries with backoff, HTTPS-only domain allowlist, and a 24-hour WIB `pubDate` freshness guard that skips zombie/stale feeds without failing the run.
- [ ] Normalizes and deduplicates articles by `canonicalUrl`; skips URLs already stored in `SourceArticle`.
- [ ] Extracts full article text via Mozilla Readability + `jsdom` capped at 15,000 characters; when extraction fails or text is below threshold, falls back to feed `title` + `description` with `isExcerptOnly: true`.
- [ ] Persists or reuses the target WIB `Digest` and saves new `SourceArticle` records, returning `{ succeededSources, failedSources, articleCount, storyCount, durationMs }` (partial success when one publisher fails).
- [ ] HTTP integration tests via `createApp(deps)` with fake RSS fetcher and extractor adapters verify secret guard, partial-source failure reporting, zombie-RSS skipping, canonical URL dedup, and excerpt fallback.
