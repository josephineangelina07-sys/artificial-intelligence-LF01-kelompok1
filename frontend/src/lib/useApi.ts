"use client";

import { useEffect, useRef, useState } from "react";

interface Result<T> {
  key: string;
  data?: T;
  error?: unknown;
}

/**
 * Loads data in the browser. `key` identifies the request: a new key starts a
 * new load, `null` waits (for example until login state is known).
 */
export function useApi<T>(key: string | null, fetcher: () => Promise<T>) {
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const fullKey = key === null ? null : `${key}#${nonce}`;

  useEffect(() => {
    if (fullKey === null) {
      return;
    }
    let cancelled = false;
    fetcherRef.current().then(
      (data) => {
        if (!cancelled) setResult({ key: fullKey, data });
      },
      (error: unknown) => {
        if (!cancelled) setResult({ key: fullKey, error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fullKey]);

  const current = result?.key === fullKey ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: fullKey !== null && current === null,
    reload: () => setNonce((n) => n + 1),
  };
}
