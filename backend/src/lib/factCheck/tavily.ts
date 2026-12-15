import { z } from "zod";

export const TAVILY_SEARCH_URL = "https://api.tavily.com/search";
export const TAVILY_REQUEST_TIMEOUT_MS = 10_000;
// Fetched wider than the evidence cap so dropping the Story's own
// SourceArticles still leaves candidates.
export const TAVILY_MAX_RESULTS = 10;

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  siteName: string;
}

export interface WebSearchOptions {
  signal?: AbortSignal;
  /** Registrable domains the results must come from. */
  includeDomains?: readonly string[];
  /** Registrable domains the results must not come from. */
  excludeDomains?: readonly string[];
}

export interface WebSearcher {
  search(query: string, options: WebSearchOptions): Promise<WebSearchResult[]>;
}

const tavilyResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().nullish(),
      url: z.string(),
      content: z.string().nullish(),
    }),
  ),
});

function deriveSiteName(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

export function createTavilyWebSearcher(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): WebSearcher {
  return {
    async search(query, options) {
      const timeoutSignal = AbortSignal.timeout(TAVILY_REQUEST_TIMEOUT_MS);
      const signal = options.signal
        ? AbortSignal.any([options.signal, timeoutSignal])
        : timeoutSignal;

      const response = await fetchImpl(TAVILY_SEARCH_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query,
          search_depth: "basic",
          // `country` is only honoured with the `general` topic.
          topic: "general",
          country: "indonesia",
          max_results: TAVILY_MAX_RESULTS,
          include_answer: false,
          include_raw_content: false,
          ...(options.includeDomains?.length
            ? { include_domains: options.includeDomains }
            : {}),
          ...(options.excludeDomains?.length
            ? { exclude_domains: options.excludeDomains }
            : {}),
        }),
        signal,
      });

      // Covers invalid key (401), rate limit (429) and exhausted plan or
      // pay-as-you-go credits (432, 433).
      if (!response.ok) {
        throw new Error(`Tavily search failed with status ${response.status}`);
      }

      const parsed = tavilyResponseSchema.parse(await response.json());

      const results: WebSearchResult[] = [];
      for (const item of parsed.results) {
        let url: URL;
        try {
          url = new URL(item.url);
        } catch {
          continue;
        }
        if (url.protocol !== "https:" && url.protocol !== "http:") {
          continue;
        }
        results.push({
          title: item.title?.trim() || item.url,
          url: item.url,
          snippet: item.content?.trim() ?? "",
          siteName: deriveSiteName(url),
        });
      }
      return results;
    },
  };
}
