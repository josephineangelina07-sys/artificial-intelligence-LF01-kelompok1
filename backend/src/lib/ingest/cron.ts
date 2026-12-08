import type { Logger } from "../logger.js";
import { formatErrorReason } from "./collector.js";
import { IngestAlreadyRunningError } from "./pipeline.js";

// 07:00, 12:00, and 18:00 WIB (UTC+7, no DST)
export const INGEST_UTC_HOURS = [0, 5, 11] as const;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function parseEnableInProcessCron(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === "") {
    return false;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") {
    return true;
  }
  if (normalized === "false") {
    return false;
  }

  throw new Error(
    `Invalid ENABLE_IN_PROCESS_CRON value "${raw}"; expected "true" or "false"`,
  );
}

export function getNextIngestSlotUtc(now: Date): Date {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();

  for (const hour of INGEST_UTC_HOURS) {
    const candidate = new Date(Date.UTC(year, month, day, hour, 0, 0, 0));
    if (candidate.getTime() > now.getTime()) {
      return candidate;
    }
  }

  return new Date(
    Date.UTC(year, month, day, INGEST_UTC_HOURS[0], 0, 0, 0) + ONE_DAY_MS,
  );
}

export interface InProcessIngestSchedulerOptions {
  runIngest: () => Promise<unknown>;
  logger: Logger;
  now?: () => Date;
}

export interface InProcessIngestScheduler {
  stop(): void;
}

export function startInProcessIngestScheduler(
  options: InProcessIngestSchedulerOptions,
): InProcessIngestScheduler {
  const now = options.now ?? (() => new Date());
  let stopped = false;
  let isRunning = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleNext = (): void => {
    if (stopped) {
      return;
    }

    const current = now();
    const nextSlot = getNextIngestSlotUtc(current);
    const delayMs = Math.max(1, nextSlot.getTime() - current.getTime());

    options.logger.info("Scheduled next in-process ingest run", {
      nextRunAtUtc: nextSlot.toISOString(),
    });

    timer = setTimeout(() => {
      void executeSlot();
    }, delayMs);
    timer.unref();
  };

  const executeSlot = async (): Promise<void> => {
    if (stopped) {
      return;
    }

    if (isRunning) {
      options.logger.warn(
        "Skipping scheduled ingest run because previous run is still active",
      );
      scheduleNext();
      return;
    }

    isRunning = true;
    try {
      await options.runIngest();
    } catch (err: unknown) {
      if (err instanceof IngestAlreadyRunningError) {
        options.logger.warn(
          "Skipping scheduled ingest run because another ingest holds the IngestRun lease",
        );
        return;
      }
      options.logger.error("In-process scheduled ingest run failed", {
        error: formatErrorReason(err),
      });
    } finally {
      isRunning = false;
      scheduleNext();
    }
  };

  scheduleNext();

  return {
    stop(): void {
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
