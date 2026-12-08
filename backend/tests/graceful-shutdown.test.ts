import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "../src/lib/logger.js";
import {
  createGracefulShutdown,
  SHUTDOWN_FORCE_EXIT_TIMEOUT_MS,
} from "../src/lib/shutdown.js";

function createTestLogger() {
  const info = vi.fn<Logger["info"]>();
  const warn = vi.fn<Logger["warn"]>();
  const error = vi.fn<Logger["error"]>();
  return { info, warn, error };
}

describe("Graceful shutdown seam", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("forces exit after 10 seconds with an unref()'d timer when open connections hold server.close()", async () => {
    const logger = createTestLogger();
    let heldCloseCallback: ((err?: Error) => void) | undefined;
    const close = vi.fn((callback: (err?: Error) => void) => {
      heldCloseCallback = callback;
    });
    const disconnect = vi.fn(async () => {});
    const stopScheduler = vi.fn();
    const exit = vi.fn();

    const originalSetTimeout = globalThis.setTimeout;
    const unrefSpy = vi.fn();
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      fn: (...args: unknown[]) => void,
      delay?: number,
      ...args: unknown[]
    ) => {
      const handle = originalSetTimeout(fn, delay, ...args);
      const originalUnref = handle.unref.bind(handle);
      handle.unref = () => {
        unrefSpy();
        return originalUnref();
      };
      return handle;
    }) as typeof setTimeout);

    const shutdown = createGracefulShutdown({
      server: { close },
      disconnect,
      stopScheduler,
      logger,
      exit,
    });

    shutdown("SIGTERM");

    expect(SHUTDOWN_FORCE_EXIT_TIMEOUT_MS).toBe(10_000);
    expect(stopScheduler).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
    expect(unrefSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(logger.error).toHaveBeenCalledWith(
      "Forced server shutdown after timeout",
      {
        signal: "SIGTERM",
        timeoutMs: 10_000,
      },
    );

    heldCloseCallback?.();
    await Promise.resolve();
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("clears the force-exit timer and exits with code 0 when server closes and Prisma disconnects cleanly", async () => {
    const logger = createTestLogger();
    const close = vi.fn((callback: (err?: Error) => void) => {
      callback();
    });
    const disconnect = vi.fn(async () => {});
    const exit = vi.fn();

    const shutdown = createGracefulShutdown({
      server: { close },
      disconnect,
      logger,
      exit,
    });

    shutdown("SIGINT");

    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledTimes(1);
    });
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);

    await vi.advanceTimersByTimeAsync(SHUTDOWN_FORCE_EXIT_TIMEOUT_MS);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("logs disconnect errors and exits with code 1 when disconnect() rejects", async () => {
    const logger = createTestLogger();
    const close = vi.fn((callback: (err?: Error) => void) => {
      callback();
    });
    const disconnect = vi.fn(async () => {
      throw new Error("pool closed");
    });
    const exit = vi.fn();

    const shutdown = createGracefulShutdown({
      server: { close },
      disconnect,
      logger,
      exit,
    });

    shutdown("SIGTERM");

    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledTimes(1);
    });
    expect(exit).toHaveBeenCalledWith(1);
    expect(logger.error).toHaveBeenCalledWith(
      "Failed to disconnect Prisma cleanly",
      {
        error: "pool closed",
      },
    );

    await vi.advanceTimersByTimeAsync(SHUTDOWN_FORCE_EXIT_TIMEOUT_MS);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("ignores duplicate shutdown signals once shutdown is already in progress", () => {
    const logger = createTestLogger();
    const close = vi.fn();
    const disconnect = vi.fn(async () => {});
    const exit = vi.fn();

    const shutdown = createGracefulShutdown({
      server: { close },
      disconnect,
      logger,
      exit,
    });

    shutdown("SIGTERM");
    shutdown("SIGINT");

    expect(close).toHaveBeenCalledTimes(1);
  });
});
