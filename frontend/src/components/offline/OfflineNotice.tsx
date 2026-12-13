import Image from "next/image";
import { OFFLINE_LOGO_DATA_URI } from "./offlineLogo";

// When the service worker serves this page offline, the /_next/ CSS, JS and
// font files it links to may not load (the worker never caches them). So the
// page is self-contained: styles are inlined here (token values as var()
// fallbacks), the logo is a data URI, and "Coba lagi" is wired up by a plain
// inline script instead of a React handler that needs hydration.
const OFFLINE_STYLES = `
html, body { margin: 0; background-color: var(--paper, #f5f0e6); color: var(--ink, #2a2420); }
.nb-offline {
  box-sizing: border-box;
  display: flex;
  min-height: 100vh;
  min-height: 100dvh;
  align-items: center;
  justify-content: center;
  padding: 32px var(--space-screen, 20px);
  background-color: var(--paper, #f5f0e6);
  color: var(--ink, #2a2420);
  font-family: var(--font-ibm-plex-sans, system-ui), system-ui, sans-serif;
}
.nb-offline__panel { width: 100%; max-width: 360px; text-align: left; }
.nb-offline__logo { display: block; width: 80px; height: 80px; margin: 0 0 20px -6px; }
.nb-offline__brand {
  margin: 0 0 6px;
  font-family: var(--font-ibm-plex-mono, ui-monospace), ui-monospace, monospace;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-soft, #6b6055);
}
.nb-offline__title {
  margin: 0;
  font-family: var(--font-fraunces, Georgia), Georgia, serif;
  font-size: 28px;
  line-height: 36px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.nb-offline__text { margin: 10px 0 28px; font-size: 16px; line-height: 1.55; color: var(--ink-soft, #6b6055); }
.nb-offline__retry {
  display: inline-flex;
  width: 100%;
  min-height: 52px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 0;
  border-radius: var(--radius-card, 14px);
  background-color: var(--accent, #a8452b);
  color: #ffffff;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-cta, 0 6px 16px rgba(120, 50, 25, 0.25));
}
.nb-offline__retry:hover { filter: brightness(0.94); }
.nb-offline__retry:focus-visible { outline: 2px solid var(--ink, #2a2420); outline-offset: 3px; }
`;

// Event delegation on document, so the handler survives React hydration if
// the JS does load. Guarded so it is attached only once.
const RETRY_SCRIPT = `(function(){if(window.__nbOfflineRetry)return;window.__nbOfflineRetry=true;document.addEventListener("click",function(e){var t=e.target;if(t&&t.closest&&t.closest("[data-offline-retry]")){window.location.reload();}});})();`;

export function OfflineNotice() {
  return (
    <main className="nb-offline">
      <style>{OFFLINE_STYLES}</style>
      <div className="nb-offline__panel">
        <Image
          src={OFFLINE_LOGO_DATA_URI}
          alt=""
          width={80}
          height={80}
          unoptimized
          className="nb-offline__logo"
        />
        <p className="nb-offline__brand">NewsBit</p>
        <h1 className="nb-offline__title">Kamu sedang offline</h1>
        <p className="nb-offline__text">
          Periksa koneksi internet, lalu coba lagi.
        </p>
        <button type="button" className="nb-offline__retry" data-offline-retry>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
          Coba lagi
        </button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: RETRY_SCRIPT }} />
    </main>
  );
}
