"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  ApiError,
  getChatThread,
  streamChatMessage,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  chatReducer,
  createInitialChatState,
  extractRateLimitQuota,
} from "@/lib/chatHelpers";
import { QUOTA_SYNC_EVENT } from "@/lib/quotaSync";
import type { Quota } from "@/lib/api";

interface UseStoryChatOptions {
  storyId: string;
  enabled: boolean;
}

export function useStoryChat({ storyId, enabled }: UseStoryChatOptions) {
  const { status, accessToken, runWithAuth } = useAuth();
  const [state, dispatch] = useReducer(
    chatReducer,
    undefined,
    createInitialChatState,
  );
  const [reloadTick, setReloadTick] = useState(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!enabled || status !== "authenticated" || !accessToken) {
      return;
    }

    let cancelled = false;

    getChatThread(storyId, accessToken)
      .then((thread) => {
        if (cancelled) return;
        dispatch({
          type: "LOAD_SUCCESS",
          storyId,
          threadId: thread.threadId,
          messages: thread.messages,
          quota: thread.quota,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Gagal memuat riwayat percakapan.";
        dispatch({ type: "LOAD_ERROR", storyId, message: msg });
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, enabled, reloadTick, status, storyId]);

  useEffect(() => {
    const onSync = (event: Event) => {
      dispatch({
        type: "SYNC_QUOTA",
        quota: (event as CustomEvent<Quota>).detail,
      });
    };
    window.addEventListener(QUOTA_SYNC_EVENT, onSync);
    return () => window.removeEventListener(QUOTA_SYNC_EVENT, onSync);
  }, []);

  const reloadThread = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  const stopStreaming = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const sendMessage = useCallback(
    async (rawContent: string) => {
      const trimmed = rawContent.trim();
      if (!trimmed || trimmed.length > 2000 || state.isStreaming) {
        return false;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const nowIso = new Date().toISOString();
      const tempSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      dispatch({
        type: "SEND_START",
        tempUserId: `temp-u-${tempSuffix}`,
        tempAssistantId: `temp-a-${tempSuffix}`,
        content: trimmed,
        createdAt: nowIso,
      });

      try {
        const result = await runWithAuth(
          async (token) => {
            for await (const evt of streamChatMessage(
              storyId,
              trimmed,
              token,
              controller.signal,
            )) {
              if (controller.signal.aborted) {
                break;
              }
              if (evt.event === "message_start") {
                dispatch({
                  type: "STREAM_START",
                  userMessageId: evt.data.userMessageId,
                  assistantMessageId: evt.data.assistantMessageId,
                });
              } else if (evt.event === "searching") {
                dispatch({ type: "STREAM_SEARCHING", query: evt.data.query });
              } else if (evt.event === "delta") {
                dispatch({ type: "STREAM_DELTA", text: evt.data.text });
              } else if (evt.event === "sources") {
                dispatch({
                  type: "STREAM_SOURCES",
                  citations: evt.data.citations,
                });
              } else if (evt.event === "message_end") {
                dispatch({
                  type: "STREAM_END",
                  messageId: evt.data.messageId,
                  createdAt: evt.data.createdAt,
                  quota: evt.data.quota,
                });
              } else if (evt.event === "error") {
                dispatch({
                  type: "STREAM_ERROR",
                  message:
                    "Gagal menghasilkan jawaban. Kuota pertanyaanmu telah dikembalikan.",
                  retryContent: trimmed,
                });
              }
            }
            return token;
          },
          {
            promptReason:
              "Sesi masukmu berakhir. Masuk kembali untuk bertanya ke AI agent.",
          },
        );

        if (result === null) {
          dispatch({ type: "STREAM_ABORTED" });
          return false;
        }

        if (controller.signal.aborted) {
          dispatch({ type: "STREAM_ABORTED" });
          getChatThread(storyId, result)
            .then((thread) => {
              dispatch({ type: "SYNC_QUOTA", quota: thread.quota });
            })
            .catch(() => {});
          return false;
        }

        return true;
      } catch (err: unknown) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          dispatch({ type: "STREAM_ABORTED" });
          if (accessToken) {
            getChatThread(storyId, accessToken)
              .then((thread) => {
                dispatch({ type: "SYNC_QUOTA", quota: thread.quota });
              })
              .catch(() => {});
          }
          return false;
        }

        if (err instanceof ApiError && err.code === "RATE_LIMITED") {
          const parsedQuota = extractRateLimitQuota(err.details);
          dispatch({
            type: "RATE_LIMITED",
            quota: parsedQuota,
            resetsAt: parsedQuota?.resetsAt ?? null,
          });
          return false;
        }

        dispatch({
          type: "STREAM_ERROR",
          message:
            "Gagal menghasilkan jawaban. Kuota pertanyaanmu telah dikembalikan.",
          retryContent: trimmed,
        });
        return false;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [accessToken, runWithAuth, state.isStreaming, storyId],
  );

  const isLoading =
    enabled &&
    status === "authenticated" &&
    state.loadedStoryId !== storyId;

  return {
    state,
    isLoading,
    isSearching: state.searchingQuery !== null,
    reloadThread,
    sendMessage,
    stopStreaming,
  };
}
