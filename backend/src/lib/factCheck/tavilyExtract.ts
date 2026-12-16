import { z } from "zod";

export const TAVILY_EXTRACT_URL = "https://api.tavily.com/extract";
export const TAVILY_EXTRACT_TIMEOUT_MS = 30_000;

export interface ExtractedPage {
  /** The page text, as Tavily returned it. Untrusted content. */
  text: string;
}

export interface PageExtractor {
  /**
   * Reads one page's text through the provider, so this server never connects
   * to a host a User typed (ADR-0016). Throws `PageUnreadableError` when the
   * provider could not read that page, and any other error when the provider
   * itself failed.
   */
  extract(
    url: string,
    options: { signal?: AbortSignal },
  ): Promise<ExtractedPage>;
}

/** The provider answered, but it could not read this page. */
export class PageUnreadableError extends Error {
  constructor(message = "The page could not be read") {
    super(message);
    this.name = "PageUnreadableError";
  }
}

const tavilyExtractResponseSchema = z.object({
  results: z
    .array(z.object({ url: z.string(), raw_content: z.string().nullish() }))
    .default([]),
  failed_results: z
    .array(z.object({ url: z.string().nullish() }).passthrough())
    .default([]),
});

export function createTavilyPageExtractor(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): PageExtractor {
  return {
    async extract(url, options) {
      const timeoutSignal = AbortSignal.timeout(TAVILY_EXTRACT_TIMEOUT_MS);
      const signal = options.signal
        ? AbortSignal.any([options.signal, timeoutSignal])
        : timeoutSignal;

      const response = await fetchImpl(TAVILY_EXTRACT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          urls: url,
          extract_depth: "basic",
          format: "text",
          include_images: false,
        }),
        signal,
      });

      // Covers invalid key (401), rate limit (429) and exhausted credits
      // (432, 433): the provider failed, not the page.
      if (!response.ok) {
        throw new Error(`Tavily extract failed with status ${response.status}`);
      }

      const parsed = tavilyExtractResponseSchema.parse(await response.json());
      const text = parsed.results
        .map((result) => result.raw_content?.trim() ?? "")
        .find((content) => content.length > 0);
      if (text === undefined) {
        throw new PageUnreadableError();
      }
      return { text };
    },
  };
}
