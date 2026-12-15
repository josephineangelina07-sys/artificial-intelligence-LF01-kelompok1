import { describe, expect, it, vi } from "vitest";
import {
  parseStandaloneFactCheckMaxTextChars,
  parseStandaloneFactCheckQuotaCost,
  parseStandaloneFactCheckRetentionDays,
  STANDALONE_FACT_CHECK_MIN_TEXT_CHARS,
} from "../src/lib/factCheck/config.js";
import {
  buildFactCheckInput,
  cleanText,
  deriveTitle,
  parseCheckText,
  parseCheckUrl,
  prepareExtractedText,
  STANDALONE_FALLBACK_TITLE,
} from "../src/lib/factCheck/standaloneInput.js";
import {
  createTavilyPageExtractor,
  PageUnreadableError,
  TAVILY_EXTRACT_URL,
} from "../src/lib/factCheck/tavilyExtract.js";

const LONG = "Pemerintah mengumumkan kebijakan baru tentang subsidi. ".repeat(
  8,
);

describe("parseCheckUrl", () => {
  it("accepts a public http(s) URL and normalises it for comparison", () => {
    const result = parseCheckUrl(
      "  https://www.example.com/berita/1/?utm_source=x&b=2&a=1#frag ",
    );
    expect(result).toEqual({
      ok: true,
      value: {
        url: "https://www.example.com/berita/1/?utm_source=x&b=2&a=1#frag",
        normalizedUrl: "example.com/berita/1?a=1&b=2",
      },
    });
  });

  it.each([
    ["", "Tempel tautan"],
    ["not a url", "tidak valid"],
    ["ftp://example.com/file", "http://"],
    ["file:///etc/passwd", "http://"],
    ["javascript:alert(1)", "http://"],
    ["https://user:pass@example.com/", "nama pengguna"],
    ["http://127.0.0.1/admin", "situs publik"],
    ["http://2130706433/", "situs publik"],
    ["http://[::1]/", "situs publik"],
    ["http://169.254.169.254/latest/meta-data", "situs publik"],
    ["http://localhost:3000/", "situs publik"],
    ["http://intranet/", "situs publik"],
    ["http://printer.local/", "situs publik"],
    [`https://example.com/${"a".repeat(2_100)}`, "terlalu panjang"],
  ])("rejects %s", (input, message) => {
    const result = parseCheckUrl(input);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain(message);
  });
});

describe("parseCheckText", () => {
  it("accepts and cleans text in range", () => {
    const result = parseCheckText(`\r\n  ${LONG}  \r\n\r\n\r\n\r\nPenutup.`);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value).not.toContain("\r");
    expect(result.ok && result.value).not.toMatch(/\n{3}/);
  });

  it("rejects text shorter than the minimum, counted after cleaning", () => {
    const padded = `${" ".repeat(500)}pendek${" ".repeat(500)}`;
    const result = parseCheckText(padded);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain(
      String(STANDALONE_FACT_CHECK_MIN_TEXT_CHARS),
    );
  });

  it("rejects text longer than the limit", () => {
    const result = parseCheckText(LONG, 100);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain("terlalu panjang");
  });
});

describe("cleanText", () => {
  it("drops control characters and collapses whitespace", () => {
    expect(cleanText("a\u0000b\u0007  c\t\td\n \n\n\n e")).toBe("ab c d\n\ne");
  });
});

describe("prepareExtractedText", () => {
  it("cuts long page text at the limit", () => {
    expect(prepareExtractedText(LONG, 300)).toHaveLength(300);
  });

  it("returns null for a page with too little text", () => {
    expect(prepareExtractedText("Please log in to continue")).toBeNull();
  });
});

describe("buildFactCheckInput", () => {
  it("uses the first line as the title and the text as the summary", () => {
    const text = `Judul klaim\n${LONG}`;
    expect(buildFactCheckInput(text)).toEqual({
      title: "Judul klaim",
      summary: text,
      keyPoints: [],
      brief: null,
    });
  });

  it("clips a very long first line", () => {
    expect(deriveTitle("x".repeat(500))?.length).toBeLessThanOrEqual(160);
  });

  it("falls back to a fixed title when there is no first line", () => {
    expect(buildFactCheckInput("").title).toBe(STANDALONE_FALLBACK_TITLE);
  });
});

describe("standalone config parsers", () => {
  it("defaults and validates like the other fact-check settings", () => {
    expect(parseStandaloneFactCheckQuotaCost(undefined)).toBe(4);
    expect(parseStandaloneFactCheckQuotaCost("6")).toBe(6);
    expect(parseStandaloneFactCheckMaxTextChars(undefined)).toBe(15_000);
    expect(parseStandaloneFactCheckRetentionDays(undefined)).toBe(30);
    expect(() => parseStandaloneFactCheckQuotaCost("0")).toThrow();
    expect(() => parseStandaloneFactCheckRetentionDays("x")).toThrow();
  });
});

describe("createTavilyPageExtractor", () => {
  const ok = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200 });

  it("posts the URL with the bearer key and returns the page text", async () => {
    const fetchImpl = vi.fn(async () =>
      ok({
        results: [
          { url: "https://example.com/a", raw_content: "  Isi halaman " },
        ],
        failed_results: [],
      }),
    );
    const extractor = createTavilyPageExtractor("key", fetchImpl);
    const page = await extractor.extract("https://example.com/a", {});
    expect(page).toEqual({ text: "Isi halaman" });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(TAVILY_EXTRACT_URL);
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer key",
    );
    expect(JSON.parse(init.body as string)).toMatchObject({
      urls: "https://example.com/a",
      format: "text",
    });
  });

  it("reports a page the provider could not read as unreadable", async () => {
    const fetchImpl = vi.fn(async () =>
      ok({
        results: [],
        failed_results: [{ url: "https://example.com/a", error: "blocked" }],
      }),
    );
    const extractor = createTavilyPageExtractor("key", fetchImpl);
    await expect(
      extractor.extract("https://example.com/a", {}),
    ).rejects.toBeInstanceOf(PageUnreadableError);
  });

  it("reports empty content as unreadable", async () => {
    const fetchImpl = vi.fn(async () =>
      ok({ results: [{ url: "https://example.com/a", raw_content: "  " }] }),
    );
    const extractor = createTavilyPageExtractor("key", fetchImpl);
    await expect(
      extractor.extract("https://example.com/a", {}),
    ).rejects.toBeInstanceOf(PageUnreadableError);
  });

  it("treats a provider error status as a provider failure, not an unreadable page", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 432 }));
    const extractor = createTavilyPageExtractor("key", fetchImpl);
    const error = await extractor
      .extract("https://example.com/a", {})
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PageUnreadableError);
  });
});
