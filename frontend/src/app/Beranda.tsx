"use client";

import { use, useState } from "react";
import { browser } from "react-dom";
import { secondaryButton, StateCard } from "@/components/AppShell";
import { DatePicker } from "@/components/DatePicker";
import { StoryFeed } from "@/components/StoryFeed";
import { type TopicFilter, TopicMenu } from "@/components/TopicMenu";
import { getDigest, getTopics } from "@/lib/api";
import { authKey, tokenOf, useAuth } from "@/lib/auth";
import { wibToday } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export function Beranda() {
  use(browser("Beranda depends on today's date in WIB and the login session."));

  const auth = useAuth();
  const signedIn = auth.status === "signed-in";
  const [date, setDate] = useState(wibToday);
  const [topic, setTopic] = useState<TopicFilter>("semua");
  const [page, setPage] = useState(1);

  const topics = useApi("topics", getTopics);

  const who = authKey(auth);
  const isToday = date === wibToday();
  const digest = useApi(
    who === null ? null : `digest:${who}:${date}:${topic}:${page}`,
    () =>
      getDigest(
        {
          // Omit today's date so the API falls back to the latest Digest.
          date: isToday ? undefined : date,
          topic: topic === "semua" || topic === "saya" ? undefined : topic,
          personalized: topic === "saya" || undefined,
          page,
          limit: 20,
        },
        tokenOf(auth),
      ),
  );

  return (
    <>
      <div className="px-[20px] pb-4 relative z-40">
        <DatePicker
          value={date}
          onChange={(d) => {
            setDate(d);
            setPage(1);
          }}
        />
      </div>

      <section
        aria-label="Filter topik berita"
        className="px-[20px] pb-4 relative z-30"
      >
        <TopicMenu
          topics={topics.data ?? []}
          value={topic}
          showMine={signedIn}
          onChange={(t) => {
            setTopic(t);
            setPage(1);
          }}
        />
      </section>

      <main
        id="main-content"
        className="flex-1 px-[20px] pb-24 flex flex-col gap-4"
      >
        <StoryFeed
          digest={digest.data}
          loading={digest.loading}
          error={digest.error}
          onRetry={digest.reload}
          requestedDate={date}
          page={page}
          onPageChange={setPage}
          empty={
            <StateCard
              label={topic === "semua" ? "Belum ada edisi" : "Topik kosong"}
              action={
                topic !== "semua" && (
                  <button
                    type="button"
                    onClick={() => setTopic("semua")}
                    className={secondaryButton}
                  >
                    Lihat semua berita
                  </button>
                )
              }
            >
              {topic === "semua"
                ? "Belum ada rangkuman berita untuk tanggal ini."
                : topic === "saya"
                  ? "Belum ada berita untuk topik pilihan Anda pada edisi ini."
                  : "Belum ada berita baru untuk topik ini pada edisi ini."}
            </StateCard>
          }
        />
      </main>
    </>
  );
}
