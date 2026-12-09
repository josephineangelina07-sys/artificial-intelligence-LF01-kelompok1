# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Indonesian news readers on mobile and desktop who want to catch up on daily events quickly without reading multiple repetitive articles, as well as signed-in readers who want personalized topic filtering, saved reading lists, and source-grounded Q&A on specific stories.

## Product Purpose

NewsBit aggregates multi-source Indonesian news into one daily **Digest** (by WIB calendar date) so readers can understand key events in under 15 seconds. Each **Story** synthesizes related **SourceArticle** records into a concise summary, key points, cross-source perspective comparison, and multi-day **Storyline** context, paired with a grounded AI agent for follow-up questions.

## Positioning

Unlike raw RSS aggregators or ungrounded general chatbots, NewsBit clusters multi-**Publisher** coverage into single-event **Story** units, surfaces how different **Publisher**s frame the same event, links ongoing developments across days via **Storyline**, and restricts AI Q&A strictly to linked **SourceArticle** evidence with citations and a transparent **DailyQuota**.

## Operating Context

- **Daily cadence**: Automated ingest runs on WIB (`Asia/Jakarta`) schedule (`07:00`, `12:00`, `18:00` WIB) producing a daily **Digest** with archive access across prior dates.
- **Sources**: 24 allowlisted HTTPS RSS feeds from `CNN Indonesia`, `Detik`, and `ANTARA`.
- **Guest-first access**: **Guest**s can browse **Digest**, **Story** details, **Storyline**, and search without signing in; Supabase Auth (Google OAuth or email/password, including password reset) unlocks **Topic** preferences, **Bookmark**, **ReadingHistory**, and **ChatThread**.
- **Language**: All user-facing UI copy, dates, and times (`Asia/Jakarta` WIB) are in Bahasa Indonesia.

## Capabilities and Constraints

- **8 canonical `Topic` categories**: `nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif` (no custom topics in MVP).
- **Read & discovery**: Daily and archived **Digest** browsing, `Untuk Kamu` personalized filtering, cross-day `Story` search (`q` 2–100 chars), and `Storyline` timeline (up to 14 entries).
- **Reader state**: Idempotent **Bookmark** toggle and automatic **ReadingHistory** tracking for signed-in **User**s.
- **Grounded AI `ChatThread`**: SSE streaming Q&A per **Story** with source citations, abort support, automatic **DailyQuota** refund on failure or abort before the first streamed token, and daily reset at `00:00 WIB`.
- **Technical constraints**: Next.js 16 App Router (`cacheComponents: true`) proxying `/api/*` to Express 5 + Prisma 7 backend; client-driven fetching via Supabase browser session (`ADR-0009`).

## Brand Commitments

- **Name & Voice**: NewsBit — calm, trustworthy, editorial Indonesian journalism.
- **No fabricated claims**: AI answers, summaries, and perspective comparisons must remain grounded in ingested **SourceArticle** records; excerpt-only sources are labeled `Cuplikan`.

## Evidence on Hand

- Canonical domain vocabulary: `GLOSSARY.md`
- As-built backend & API architecture: `docs/architecture.md`
- Frontend blueprint & wireframe map: `docs/frontend-blueprint.md`
- Visual design system: `DESIGN.md`
- Typed API client & Supabase helper: `frontend/src/lib/api/` and `frontend/src/lib/supabase.ts`

## Product Principles

1. **Comprehension under 15 seconds**: Lead with concise **Story** summaries and structured key points rather than walls of text.
2. **Multi-source transparency**: Always attribute **Publisher**s and highlight differing angles across sources.
3. **Guest-first, zero sudden walls**: Let any **Guest** read news immediately; prompt for sign-in (Google OAuth or email/password) only when invoking personal or AI actions.
4. **Honest system feedback**: Clearly communicate loading, empty states, quota limits, and aborted or refunded AI responses.

## Accessibility & Inclusion

- WCAG AA text contrast (`>= 4.5:1` for body text, `>= 3:1` for large text).
- Responsive across mobile-first (`390px` viewport) and desktop (`>= 1024px`) with minimum `40–44px` interactive touch targets and full keyboard focus visibility.
- Color is never the sole indicator of status or source attribution; labels and icons accompany state changes.
