import ScrollBend from './effects/ScrollBend';

export default function AppShell({
  children,
  skipLabel = 'Lewati ke konten utama',
}) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-ink text-card rounded-[10px] px-3 py-2 font-button text-[14px] font-semibold"
      >
        {skipLabel}
      </a>

      <div className="w-full max-w-[390px] mx-auto min-h-[844px] min-h-dvh flex flex-col bg-paper relative overflow-x-clip min-[391px]:border-x min-[391px]:border-line">
        <ScrollBend bend={0.3} lensRadius={1.15} response={0.26} wobble={0.08} wheelImpulse={0.14}>
          {children}
        </ScrollBend>
      </div>
    </>
  );
}
