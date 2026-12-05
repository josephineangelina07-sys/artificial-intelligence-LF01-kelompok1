import { ApiError, buildApiUrl, buildHeaders } from "./client";
import type { ApiEnvelope, ChatStreamEvent } from "./types";

/**
 * Sends a question about a Story and yields the streamed answer events.
 *
 * The endpoint is a POST, so `EventSource` cannot be used; this reads the SSE
 * stream from `fetch` instead. Errors before the stream opens (401, 404, 429
 * RATE_LIMITED with `details.resetsAt`, ...) throw `ApiError`. A failure after
 * it opens arrives as an `error` event, and the user's quota is refunded.
 *
 * @example
 * for await (const evt of streamChatMessage(storyId, "Apa dampaknya?", token)) {
 *   if (evt.event === "delta") answer += evt.data.text;
 * }
 */
export async function* streamChatMessage(
  storyId: string,
  content: string,
  accessToken: string,
  signal?: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const options = { accessToken, body: { content } };
  const response = await fetch(
    buildApiUrl(`/stories/${encodeURIComponent(storyId)}/chat/messages`),
    {
      method: "POST",
      headers: {
        ...buildHeaders(options),
        Accept: "text/event-stream",
      },
      body: JSON.stringify(options.body),
      signal,
    },
  );

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    let envelope: ApiEnvelope<unknown> | null = null;
    try {
      envelope = (await response.json()) as ApiEnvelope<unknown>;
    } catch {
      // fall through
    }
    if (envelope && !envelope.success) {
      throw new ApiError(
        response.status,
        envelope.error.code,
        envelope.error.message,
        envelope.error.details,
      );
    }
    throw new ApiError(
      response.status,
      "INTERNAL_ERROR",
      `Unexpected chat response (HTTP ${response.status})`,
    );
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += value.replace(/\r\n/g, "\n");

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const parsed = parseSseBlock(block);
        if (parsed) {
          yield parsed;
        }
        boundary = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseSseBlock(block: string): ChatStreamEvent | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trim());
    }
  }
  if (dataLines.length === 0) {
    return null;
  }
  return {
    event,
    data: JSON.parse(dataLines.join("\n")),
  } as ChatStreamEvent;
}
