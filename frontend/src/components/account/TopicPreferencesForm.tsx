"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { updateMyTopics, type Topic, type TopicSlug } from "@/lib/api";
import { getTopicTheme } from "@/lib/topicTheme";
import { useAuth } from "@/components/auth/AuthProvider";

interface TopicPreferencesFormProps {
  allTopics: Topic[];
  initialSelectedSlugs: TopicSlug[];
  onSaved: () => Promise<void>;
}

export function TopicPreferencesForm({
  allTopics,
  initialSelectedSlugs,
  onSaved,
}: TopicPreferencesFormProps) {
  const { runWithAuth } = useAuth();
  const [selected, setSelected] = useState<TopicSlug[]>(initialSelectedSlugs);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  function toggleSlug(slug: TopicSlug) {
    setFeedback(null);
    setSelected((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const result = await runWithAuth(
        (token) => updateMyTopics(selected, token),
        {
          promptReason:
            "Sesi masukmu berakhir. Masuk kembali untuk menyimpan preferensi topik.",
        },
      );
      if (result === null) {
        setSaving(false);
        return;
      }
      await onSaved();
      setFeedback({
        type: "success",
        message: "Preferensi topik berhasil disimpan.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menyimpan preferensi topik. Silakan coba lagi.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="topics-pref-heading"
      className="rounded-hero border border-line bg-card p-6 lg:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="topics-pref-heading"
          className="font-display text-[21px] font-extrabold leading-[1.2] tracking-[-0.02em] text-ink"
        >
          Preferensi Topik
        </h2>
        <span className="rounded-full bg-paper px-3 py-1 font-mono text-xs font-medium text-ink-soft">
          {selected.length} dipilih
        </span>
      </div>
      <p className="mt-1.5 text-[15px] leading-[1.55] text-ink-soft">
        Pilih topik untuk mempersonalisasi filter &ldquo;Untuk Kamu&rdquo; di
        Beranda.
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {allTopics.map((topic) => {
            const isChecked = selected.includes(topic.slug);
            const theme = getTopicTheme(topic.slug);
            return (
              <button
                key={topic.id}
                type="button"
                aria-pressed={isChecked}
                onClick={() => toggleSlug(topic.slug)}
                style={
                  isChecked
                    ? {
                        backgroundColor: theme.surface,
                        borderColor: theme.borderStrong,
                        color: theme.badgeText,
                      }
                    : undefined
                }
                className={`flex min-h-13 items-center gap-2.5 rounded-[18px] border px-3.5 py-3 text-left text-sm font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] ${
                  isChecked
                    ? ""
                    : "border-line-strong bg-paper text-ink hover:border-obsidian hover:bg-white"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isChecked
                      ? "border-obsidian bg-obsidian text-white"
                      : "border-line-strong bg-card"
                  }`}
                >
                  {isChecked ? <Check size={12} strokeWidth={2.5} /> : null}
                </span>
                <span className="truncate">{topic.name}</span>
              </button>
            );
          })}
        </div>

        {feedback ? (
          <p
            role={feedback.type === "error" ? "alert" : "status"}
            className={`mt-4 text-sm font-semibold ${
              feedback.type === "error" ? "text-accent" : "text-source-text"
            }`}
          >
            {feedback.message}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-full bg-obsidian px-6 text-[15px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.985] disabled:opacity-60 sm:w-auto sm:min-w-[220px]"
        >
          {saving ? "Menyimpan..." : "Simpan Preferensi"}
        </button>
      </form>
    </section>
  );
}
