import { ChevronDownIcon } from './Icons';
import RubberSegment from './effects/RubberSegment';

export function FeedSkeleton({ count = 2 }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">Memuat rangkuman berita…</span>
      <div className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-3 motion-safe:animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-3.5 w-20 bg-line rounded" />
          <div className="h-3.5 w-16 bg-line rounded" />
        </div>
        <div className="h-6 w-full bg-line rounded" />
        <div className="h-6 w-3/4 bg-line rounded" />
        <div className="flex flex-col gap-2">
          <div className="h-4 w-full bg-line rounded" />
          <div className="h-4 w-11/12 bg-line rounded" />
        </div>
        <div className="flex items-center justify-between pt-1">
          <div className="flex gap-1.5">
            <div className="h-6 w-24 bg-line rounded-full" />
            <div className="h-6 w-14 bg-line rounded-full" />
          </div>
          <div className="h-3.5 w-12 bg-line rounded" />
        </div>
      </div>

      {count > 1 && (
        <div className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-3 motion-safe:animate-pulse">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-20 bg-line rounded" />
            <div className="h-3.5 w-12 bg-line rounded" />
          </div>
          <div className="h-5 w-full bg-line rounded" />
          <div className="h-4 w-5/6 bg-line rounded" />
        </div>
      )}
    </div>
  );
}

export function EmptyStateCard({
  label = 'Topik kosong',
  message = 'Belum ada berita baru untuk topik ini pada edisi hari ini.',
  actionLabel = 'Lihat semua berita',
  onAction,
}) {
  return (
    <div className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col items-start gap-3 text-left">
      <span className="font-button text-[12px] leading-[16px] font-semibold text-ink-soft">
        {label}
      </span>
      <p className="font-body text-[15px] leading-[23px] text-ink text-pretty">
        {message}
      </p>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="h-11 px-4 rounded-full border border-line-strong bg-paper text-ink font-button text-[14px] font-semibold press-btn hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorStateCard({
  label = 'Galat koneksi',
  message = 'Rangkuman harian gagal dimuat. Periksa koneksi Anda lalu coba lagi.',
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col items-start gap-3 text-left"
    >
      <span className="font-button text-[12px] leading-[16px] font-semibold text-accent">
        {label}
      </span>
      <p className="font-body text-[15px] leading-[23px] text-ink text-pretty">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="h-11 px-5 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
          Coba lagi
        </button>
      )}
    </div>
  );
}

const PREVIEW_OPTIONS = [
  { value: 'normal', label: 'Normal' },
  { value: 'loading', label: 'Memuat' },
  { value: 'empty', label: 'Kosong' },
  { value: 'error', label: 'Galat' },
];

export function StatePreviewPanel({ state, onChange }) {
  return (
    <details className="group mt-2 rounded-[16px] border border-dashed border-line-strong bg-paper/60">
      <summary className="min-h-11 px-4 py-2 flex items-center justify-between gap-2 cursor-pointer list-none font-button text-[12px] font-medium text-ink-soft select-none rounded-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <span>Pratinjau state</span>
        <ChevronDownIcon
          size={18}
          className="transition-transform duration-150 group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-3 pt-1">
        <RubberSegment
          options={PREVIEW_OPTIONS}
          value={state}
          onChange={onChange}
          equalWidth
          squash={3}
          ariaLabel="Pratinjau state"
          className="w-full rounded-[12px] border border-line-strong bg-card p-1"
          thumbClassName={(val) =>
            val === 'error' ? 'rounded-[8px] bg-accent' : 'rounded-[8px] bg-ink'
          }
          itemClassName="min-h-10 px-1.5 rounded-[8px] font-button text-[13px] font-medium"
          activeItemClassName="text-white"
          inactiveItemClassName="text-ink-soft hover:text-ink"
        />
      </div>
    </details>
  );
}
