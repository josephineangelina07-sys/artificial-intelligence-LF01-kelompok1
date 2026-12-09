import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import RssParser from "rss-parser";
import { assertAllowedHttpsUrl, normalizeAllowedImageUrl } from "./feeds.js";

export interface RawRssItem {
  title: string;
  link: string;
  description?: string;
  pubDate?: string;
  imageUrl?: string | null;
}

export interface RssFetcher {
  fetchFeed(
    url: string,
    options?: { signal?: AbortSignal },
  ): Promise<RawRssItem[]>;
}

export interface ExtractedArticle {
  text: string;
  imageUrl?: string | null;
}

export interface ArticleExtractor {
  extract(
    url: string,
    options?: { signal?: AbortSignal },
  ): Promise<ExtractedArticle | null>;
}

const DEFAULT_MAX_BYTES = 5_000_000;
const DEFAULT_MAX_REDIRECTS = 5;
const USER_AGENT = "NewsBitBot/1.0 (+https://newsbit.app)";

async function readTextWithLimit(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error(`Response exceeded max size of ${maxBytes} bytes`);
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error(`Response exceeded max size of ${maxBytes} bytes`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error(`Response exceeded max size of ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString("utf8");
}

export async function fetchAllowedHttpsText(
  rawUrl: string,
  options?: {
    signal?: AbortSignal;
    accept?: string;
    maxBytes?: number;
    maxRedirects?: number;
  },
): Promise<string> {
  let currentUrl = assertAllowedHttpsUrl(rawUrl).toString();
  const maxRedirects = options?.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: options?.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: options?.accept ?? "*/*",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(
          `Redirect response (${response.status}) missing Location header`,
        );
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = assertAllowedHttpsUrl(nextUrl).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${currentUrl}`);
    }

    return readTextWithLimit(response, maxBytes);
  }

  throw new Error(`Exceeded maximum redirects (${maxRedirects})`);
}

const IMAGE_META_SELECTORS = [
  'meta[property="og:image"]',
  'meta[name="og:image"]',
  'meta[property="og:image:secure_url"]',
  'meta[name="twitter:image"]',
  'meta[name="twitter:image:src"]',
] as const;

export function extractImageUrlFromDocument(
  doc: Document,
  baseUrl: string,
): string | null {
  for (const selector of IMAGE_META_SELECTORS) {
    const raw = doc.querySelector(selector)?.getAttribute("content");
    const normalized = normalizeAllowedImageUrl(raw, baseUrl);
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

export function extractImageUrlFromHtml(
  html: string,
  baseUrl: string,
): string | null {
  if (!html || html.trim() === "") {
    return null;
  }

  const dom = new JSDOM(html, { url: baseUrl });
  try {
    return extractImageUrlFromDocument(dom.window.document, baseUrl);
  } finally {
    dom.window.close();
  }
}

interface CustomRssItemFields {
  mediaContent?: { $?: { url?: string } } | Array<{ $?: { url?: string } }>;
  mediaThumbnail?: { $?: { url?: string } } | Array<{ $?: { url?: string } }>;
}

function readMediaUrl(
  field: CustomRssItemFields["mediaContent"],
): string | undefined {
  if (Array.isArray(field)) {
    return field[0]?.$?.url;
  }
  return field?.$?.url;
}

function extractFirstImgSrc(rawHtml: string | undefined): string | undefined {
  if (!rawHtml) {
    return undefined;
  }
  const match = rawHtml.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1];
}

function isImageEnclosure(
  enclosure: { url?: string; type?: string } | undefined,
): boolean {
  if (!enclosure?.url) {
    return false;
  }
  if (enclosure.type?.toLowerCase().startsWith("image/")) {
    return true;
  }
  return /\.(jpe?g|png|webp|avif)(\?|$)/i.test(enclosure.url);
}

export function createDefaultRssFetcher(): RssFetcher {
  const parser = new RssParser<Record<string, unknown>, CustomRssItemFields>({
    customFields: {
      item: [
        ["media:content", "mediaContent"],
        ["media:thumbnail", "mediaThumbnail"],
      ],
    },
  });

  return {
    async fetchFeed(
      url: string,
      options?: { signal?: AbortSignal },
    ): Promise<RawRssItem[]> {
      const xml = await fetchAllowedHttpsText(url, {
        signal: options?.signal,
        accept:
          "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      });
      const feed = await parser.parseString(xml);
      return feed.items.map((item) => {
        const link = typeof item.link === "string" ? item.link : "";
        const rawImageCandidate =
          readMediaUrl(item.mediaContent) ??
          (isImageEnclosure(item.enclosure)
            ? item.enclosure?.url
            : undefined) ??
          readMediaUrl(item.mediaThumbnail) ??
          extractFirstImgSrc(
            typeof item.content === "string"
              ? item.content
              : typeof item.summary === "string"
                ? item.summary
                : undefined,
          );

        return {
          title: typeof item.title === "string" ? item.title : "",
          link,
          description:
            typeof item.contentSnippet === "string"
              ? item.contentSnippet
              : typeof item.content === "string"
                ? item.content
                : typeof item.summary === "string"
                  ? item.summary
                  : undefined,
          pubDate:
            typeof item.isoDate === "string"
              ? item.isoDate
              : typeof item.pubDate === "string"
                ? item.pubDate
                : undefined,
          imageUrl: normalizeAllowedImageUrl(
            rawImageCandidate,
            link || undefined,
          ),
        };
      });
    },
  };
}

export function normalizeExtractedText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function createReadabilityArticleExtractor(options?: {
  fetchHtml?: (url: string, opts?: { signal?: AbortSignal }) => Promise<string>;
}): ArticleExtractor {
  const fetchHtml =
    options?.fetchHtml ??
    ((url: string, opts?: { signal?: AbortSignal }) =>
      fetchAllowedHttpsText(url, {
        signal: opts?.signal,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      }));

  return {
    async extract(
      url: string,
      extractOptions?: { signal?: AbortSignal },
    ): Promise<ExtractedArticle | null> {
      const validatedUrl = assertAllowedHttpsUrl(url).toString();
      const html = await fetchHtml(validatedUrl, extractOptions);
      if (!html || html.trim() === "") {
        return null;
      }

      const dom = new JSDOM(html, { url: validatedUrl });
      try {
        const imageUrl = extractImageUrlFromDocument(
          dom.window.document,
          validatedUrl,
        );
        const reader = new Readability(dom.window.document);
        const parsed = reader.parse();
        const textContent = parsed?.textContent
          ? normalizeExtractedText(parsed.textContent)
          : "";
        if (!textContent) {
          return null;
        }
        return { text: textContent, imageUrl };
      } finally {
        dom.window.close();
      }
    },
  };
}
