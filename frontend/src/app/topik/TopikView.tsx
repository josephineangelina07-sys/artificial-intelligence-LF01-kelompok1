"use client";

import Link from "next/link";
import { use, useState } from "react";
import { browser } from "react-dom";
import { primaryButton, StateCard } from "@/components/AppShell";
import { DatePicker } from "@/components/DatePicker";
import { CloseIcon, HashIcon, PlusIcon } from "@/components/icons";
import { StoryFeed } from "@/components/StoryFeed";
import {
  getDigest,
  getMe,
  getTopics,
  type Topic,
  type TopicSlug,
  updateMyTopics,
} from "@/lib/api";
import { authKey, tokenOf, useAuth } from "@/lib/auth";
import { describeError } from "@/lib/errors";
import { wibToday } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export function TopikView() {
  use(browser("Topik depends on today's date in WIB and the login session."));

  const auth = useAuth();
  const token = tokenOf(auth);
  const who = authKey(auth);
  const [date, setDate] = useState(wibToday);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<TopicSlug | null>(null);
  const [page, setPage] = useState(1);

  const topics = useApi("topics", getTopics);
  const me = useApi(token ? `me:${who}` : null, () => getMe(token));
  // Saved Topics after an edit, tagged with the user so it resets on logout.
  const [override, setOverride] = useState<{
    who: string | null;
    slugs: TopicSlug[];
  } | null>(null);
  const setSavedOverride = (slugs: TopicSlug[]) => setOverride({ who, slugs });
  const savedOverride = override?.who === who ? override.slugs : null;
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saved = savedOverride ?? me.data?.topics.map((t) => t.slug) ?? [];

  const allTopics = topics.data ?? [];
  const active = selected ?? allTopics[0]?.slug ?? null;
  const q = query.trim().replace(/^#/, "").toLowerCase();
  const visible = allTopics.filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.slug.includes(q),
  );
  const activeTopic = allTopics.find((t) => t.slug === active);

  const isToday = date === wibToday();
  const digest = useApi(
    who === null || active === null
      ? null
      : `topic-digest:${who}:${date}:${active}:${page}`,
    () =>
      getDigest(
        { date: isToday ? undefined : date, topic: active!, page, limit: 20 },
        token,
      ),
  );

  async function toggleSaved(topic: Topic) {
    if (!token) return;
    const next = saved.includes(topic.slug)
      ? saved.filter((s) => s !== topic.slug)
      : [...saved, topic.slug];
    const previous = saved;
    setSavedOverride(next);
    setSaving(true);
    setSaveError(null);
    try {
      const res = await updateMyTopics(next, token);
      setSavedOverride(res.topics.map((t) => t.slug));
    } catch (err) {
      setSavedOverride(previous);
      setSaveError(describeError(err));
    } finally {
      setSaving(false);
    }
  }

  function choose(slug: TopicSlug) {
    setSelected(slug);
    setPage(1);
  }

  return (
    <>
      <header className="px-[20px] pt-5 pb-2 flex flex-col gap-2 text-left relative z-40">
        <h1 className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink">
          Topik
        </h1>
        <div className="self-start">
          <DatePicker
            value={date}
            onChange={(d) => {
              setDate(d);
              setPage(1);
            }}
          />
        </div>
      </header>

      <section
        aria-label="Cari atau filter topik"
        className="px-[20px] pt-1 pb-5 border-b border-line flex flex-col gap-3"
      >
        <label
          htmlFor="topic-search"
          className="font-button text-[14px] font-semibold text-ink"
        >
          Cari topik
        </label>
        <div className="h-[48px] w-full rounded-full border border-line-strong bg-card shadow-card flex items-center pl-2 pr-2.5 gap-1.5 focus-within:ring-2 focus-within:ring-accent focus-within:border-accent">
          <span className="size-9 shrink-0 rounded-full border border-line bg-paper text-ink-soft inline-flex items-center justify-center">
            <HashIcon size={16} />
          </span>
          <input
            id="topic-search"
            type="text"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="mis. ekonomi"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 min-w-0 bg-transparent font-body text-[15px] text-ink placeholder:text-ink-soft focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Hapus teks topik"
              onClick={() => setQuery("")}
              className="size-8 shrink-0 rounded-full text-ink-soft hover:text-ink hover:bg-paper inline-flex items-center justify-center press-btn"
            >
              <CloseIcon size={16} />
            </button>
          )}
        </div>

        {topics.error !== undefined ? (
          <p
            role="alert"
            className="font-body text-[14px] text-accent font-semibold"
          >
            Daftar topik gagal dimuat. {describeError(topics.error)}
          </p>
        ) : (
          <ul aria-label="Daftar topik" className="flex flex-wrap gap-2">
            {visible.map((t) => (
              <li key={t.slug}>
                <button
                  type="button"
                  aria-pressed={t.slug === active}
                  onClick={() => choose(t.slug)}
                  className="h-[40px] px-4 rounded-full border border-line-strong bg-card text-ink font-button text-[14px] font-semibold whitespace-nowrap press-btn hover:border-ink aria-pressed:bg-ink aria-pressed:text-card aria-pressed:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {saved.includes(t.slug) && (
                    <span aria-label="Topik saya" className="mr-1.5">
                      ★
                    </span>
                  )}
                  {t.name}
                </button>
              </li>
            ))}
            {!topics.loading && visible.length === 0 && (
              <li className="font-body text-[14px] text-ink-soft">
                Tidak ada topik yang cocok dengan “{query}”.
              </li>
            )}
          </ul>
        )}

        {activeTopic &&
          (token ? (
            !activeTopic.isCustom && (
              <button
                type="button"
                disabled={saving || me.loading}
                onClick={() => void toggleSaved(activeTopic)}
                className="self-start h-10 px-4 rounded-full border border-line-strong bg-paper text-ink font-button text-[13px] font-semibold inline-flex items-center gap-1.5 press-btn hover:border-ink disabled:opacity-60"
              >
                {saved.includes(activeTopic.slug) ? (
                  <>
                    <CloseIcon size={14} />
                    Hapus {activeTopic.name} dari topik saya
                  </>
                ) : (
                  <>
                    <PlusIcon size={14} />
                    Tambah {activeTopic.name} ke topik saya
                  </>
                )}
              </button>
            )
          ) : (
            <p className="font-body text-[13px] leading-[20px] text-ink-soft">
              <Link
                href="/masuk"
                className="font-semibold text-accent underline"
              >
                Masuk
              </Link>{" "}
              untuk menyimpan topik pilihan dan memakai filter “Topik saya” di
              Beranda.
            </p>
          ))}
        {saveError && (
          <p
            role="alert"
            className="font-body text-[13px] text-accent font-semibold"
          >
            Topik gagal disimpan. {saveError}
          </p>
        )}
      </section>

      <main
        id="main-content"
        className="flex-1 px-[20px] pt-4 pb-24 flex flex-col gap-4"
      >
        {activeTopic && (
          <div className="flex items-center justify-between gap-2">
            <span className="font-button text-[13px] leading-[18px] font-semibold text-ink-soft truncate">
              Topik: {activeTopic.name}
            </span>
            {digest.data && (
              <span className="font-meta text-[12px] leading-[16px] text-source-text tabular-nums shrink-0">
                {digest.data.pagination.total} rangkuman
              </span>
            )}
          </div>
        )}
        <StoryFeed
          digest={digest.data}
          loading={digest.loading || topics.loading}
          error={digest.error}
          onRetry={digest.reload}
          requestedDate={date}
          page={page}
          onPageChange={setPage}
          empty={
            <StateCard
              label="Belum ada rangkuman"
              action={
                !isToday && (
                  <button
                    type="button"
                    onClick={() => setDate(wibToday())}
                    className={primaryButton}
                  >
                    Lihat edisi hari ini
                  </button>
                )
              }
            >
              Belum ada berita yang terverifikasi untuk topik ini pada edisi
              ini.
            </StateCard>
          }
        />
      </main>
    </>
  );
}
