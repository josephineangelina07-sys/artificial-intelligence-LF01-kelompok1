import { formatErrorReason } from "./ingest/collector.js";
import type { Logger } from "./logger.js";

export const SHUTDOWN_FORCE_EXIT_TIMEOUT_MS = 10_000;

export interface GracefulShutdownDeps {
  server: { close(callback: (err?: Error) => void): unknown };
  disconnect: () => Promise<void>;
  stopScheduler?: () => void;
  logger: Logger;
  exit?: (code: number) => void;
}

/**
 * Builds a signal handler that stops background work, closes the HTTP server,
 * disconnects Prisma, and enforces an `unref()`'d 10s force-exit timeout so
 * open SSE connections cannot hang process termination.
 */
export function createGracefulShutdown(
  deps: GracefulShutdownDeps,
): (signal: string) => void {
  let shuttingDown = false;
  let forced = false;
  const exit = deps.exit ?? ((code: number) => process.exit(code));

  return (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    deps.logger.info("Shutting down server", { signal });
    deps.stopScheduler?.();

    const forceExitTimer = setTimeout(() => {
      forced = true;
      deps.logger.error("Forced server shutdown after timeout", {
        signal,
        timeoutMs: SHUTDOWN_FORCE_EXIT_TIMEOUT_MS,
      });
      exit(1);
    }, SHUTDOWN_FORCE_EXIT_TIMEOUT_MS);
    forceExitTimer.unref();

    deps.server.close((closeErr?: Error) => {
      if (forced) {
        return;
      }

      if (closeErr) {
        deps.logger.error("Failed to close HTTP server cleanly", {
          error: formatErrorReason(closeErr),
        });
      }

      void deps
        .disconnect()
        .then(() => {
          clearTimeout(forceExitTimer);
          if (!forced) {
            exit(closeErr ? 1 : 0);
          }
        })
        .catch((err: unknown) => {
          clearTimeout(forceExitTimer);
          deps.logger.error("Failed to disconnect Prisma cleanly", {
            error: formatErrorReason(err),
          });
          if (!forced) {
            exit(1);
          }
        });
    });
  };
}
