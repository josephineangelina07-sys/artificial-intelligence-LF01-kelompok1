"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { updateMyTopics, type Topic, type TopicSlug } from "@/lib/api";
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
      className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]"
    >
      <p
        id="topics-pref-heading"
        className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft"
      >
        PREFERENSI TOPIK
      </p>
      <p className="mt-1.5 text-[15px] leading-[23px] text-ink">
        Pilih topik untuk mempersonalisasi filter &ldquo;Untuk Kamu&rdquo; di
        Beranda.
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4">
        <div className="grid grid-cols-2 gap-2.5">
          {allTopics.map((topic) => {
            const isChecked = selected.includes(topic.slug);
            return (
              <button
                key={topic.id}
                type="button"
                aria-pressed={isChecked}
                onClick={() => toggleSlug(topic.slug)}
                className={`flex min-h-11 items-center gap-2.5 rounded-card border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                  isChecked
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-line-strong bg-paper text-ink-soft hover:border-ink hover:text-ink"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${
                    isChecked
                      ? "border-accent bg-accent text-white"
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
            className={`mt-3 text-sm font-medium ${
              feedback.type === "error" ? "text-accent" : "text-source-text"
            }`}
          >
            {feedback.message}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-card bg-accent px-5 text-[15px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {saving ? "Menyimpan..." : "Simpan Preferensi"}
        </button>
      </form>
    </section>
  );
}
