"use client";

import Link from "next/link";
import { use, useRef, useState } from "react";
import { browser } from "react-dom";
import { FeedSkeleton, primaryButton, StateCard } from "@/components/AppShell";
import { BookmarkIcon } from "@/components/icons";
import {
  addBookmark,
  getBookmarks,
  getHistory,
  removeBookmark,
  type StoryCard,
} from "@/lib/api";
import { authKey, tokenOf, useAuth } from "@/lib/auth";
import { describeError } from "@/lib/errors";
import { formatWibDate } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Tab = "artikel" | "riwayat";

interface SavedItem extends StoryCard {
  /** When it was bookmarked or last read. */
  at: string;
}

export function TersimpanView() {
  use(browser("Saved items belong to the signed-in reader."));

  const auth = useAuth();
  const token = tokenOf(auth);
  const who = authKey(auth);
  const [tab, setTab] = useState<Tab>("artikel");
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<SavedItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);

  const list = useApi<{ items: SavedItem[]; total: number }>(
    token ? `${tab}:${who}` : null,
    async () => {
      if (tab === "artikel") {
        const res = await getBookmarks({ limit: 30 }, token);
        return {
          items: res.items.map((b) => ({ ...b, at: b.bookmarkedAt })),
          total: res.pagination.total,
        };
      }
      const res = await getHistory({ limit: 30 }, token);
      return {
        items: res.items.map((h) => ({ ...h, at: h.lastReadAt })),
        total: res.pagination.total,
      };
    },
  );

  const items = (list.data?.items ?? []).filter(
    (i) => tab !== "artikel" || !removed.has(i.id),
  );
  const total =
    (list.data?.total ?? 0) - (tab === "artikel" ? removedCount() : 0);

  function removedCount() {
    return (list.data?.items ?? []).filter((i) => removed.has(i.id)).length;
  }

  async function remove(item: SavedItem) {
    if (!token) return;
    setActionError(null);
    setRemoved((s) => new Set(s).add(item.id));
    setUndo(item);
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 4000);
    try {
      await removeBookmark(item.id, token);
    } catch (err) {
      restore(item.id);
      setUndo(null);
      setActionError(describeError(err));
    }
  }

  function restore(id: string) {
    setRemoved((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });
  }

  async function undoRemove() {
    if (!undo || !token) return;
    const item = undo;
    setUndo(null);
    restore(item.id);
    try {
      await addBookmark(item.id, token);
    } catch (err) {
      setRemoved((s) => new Set(s).add(item.id));
      setActionError(describeError(err));
    }
  }

  return (
    <>
      <header className="px-[20px] pt-5 pb-3 flex flex-col gap-0.5 text-left">
        <span className="font-meta text-[12px] leading-[16px] text-ink-soft tabular-nums min-h-4">
          {list.data &&
            (tab === "artikel"
              ? `${total} berita tersimpan`
              : `${total} berita dibaca`)}
        </span>
        <h1 className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink">
          Tersimpan
        </h1>
      </header>

      <section aria-label="Filter item tersimpan" className="px-[20px] pb-4">
        <div
          role="group"
          aria-label="Kategori tersimpan"
          className="flex items-center gap-[8px]"
        >
          {(
            [
              ["artikel", "Artikel"],
              ["riwayat", "Riwayat baca"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
              className="h-[40px] px-4 rounded-full border border-line-strong bg-card text-ink font-button text-[14px] leading-[20px] font-semibold whitespace-nowrap press-btn hover:border-ink aria-pressed:bg-ink aria-pressed:text-card aria-pressed:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <main
        id="main-content"
        className="flex-1 px-[20px] pb-24 flex flex-col gap-4"
      >
        {undo && (
          <div
            role="status"
            aria-live="polite"
            className="bg-ink text-card rounded-[16px] px-4 py-3 flex items-center justify-between gap-2"
          >
            <span className="font-body text-[14px] leading-[20px] truncate">
              Berita dihapus dari tersimpan
            </span>
            <button
              type="button"
              onClick={() => void undoRemove()}
              className="font-button text-[13px] font-semibold text-bubble-agent underline shrink-0 min-h-8 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-card"
            >
              Batalkan
            </button>
          </div>
        )}
        {actionError && (
          <p
            role="alert"
            className="font-body text-[13px] text-accent font-semibold"
          >
            {actionError}
          </p>
        )}

        {auth.status === "loading" || list.loading ? (
          <FeedSkeleton label="Memuat tersimpan…" />
        ) : !token ? (
          <StateCard
            label="Perlu masuk"
            action={
              <Link href="/masuk" className={primaryButton}>
                Masuk akun gratis
              </Link>
            }
          >
            Masuk untuk menyimpan berita dan melihat riwayat baca Anda di semua
            perangkat.
          </StateCard>
        ) : list.error !== undefined ? (
          <StateCard
            label="Galat koneksi"
            tone="accent"
            action={
              <button
                type="button"
                onClick={list.reload}
                className={primaryButton}
              >
                Coba lagi
              </button>
            }
          >
            {describeError(list.error)}
          </StateCard>
        ) : items.length === 0 ? (
          <StateCard
            label={
              tab === "artikel" ? "Belum ada tersimpan" : "Belum ada riwayat"
            }
            action={
              <Link href="/" className={primaryButton}>
                Jelajahi Beranda
              </Link>
            }
          >
            {tab === "artikel"
              ? "Sematkan berita agar mudah dibuka kembali kapan saja."
              : "Berita yang Anda buka akan muncul di sini."}
          </StateCard>
        ) : (
          <div className="grid grid-cols-2 gap-[12px]">
            {items.map((item) => (
              <article
                key={item.id}
                className="relative bg-card border border-line rounded-[16px] shadow-card p-4 flex flex-col justify-between gap-3 min-h-[160px]"
              >
                <div className="flex flex-col gap-2">
                  <header className="flex items-center justify-between gap-1 min-h-6">
                    <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent truncate">
                      {item.topic.name}
                    </span>
                    {tab === "artikel" && (
                      <button
                        type="button"
                        aria-label="Hapus dari tersimpan"
                        onClick={() => void remove(item)}
                        className="relative z-10 size-8 -mr-1.5 -mt-1.5 inline-flex items-center justify-center rounded-full text-accent hover:bg-paper press-btn after:absolute after:-inset-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <BookmarkIcon size={16} filled />
                      </button>
                    )}
                  </header>
                  <h2 className="font-heading text-[16px] leading-[22px] tracking-[-0.01em] font-semibold text-ink text-left line-clamp-3">
                    <Link
                      href={`/berita/${encodeURIComponent(item.id)}`}
                      className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:underline"
                    >
                      {item.title}
                    </Link>
                  </h2>
                </div>
                <time
                  dateTime={item.at}
                  className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums text-left"
                >
                  {formatWibDate(item.at)}
                </time>
              </article>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
