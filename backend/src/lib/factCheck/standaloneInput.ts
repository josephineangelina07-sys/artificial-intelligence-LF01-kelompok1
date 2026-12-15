import { isIP } from "node:net";
import {
  DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS,
  STANDALONE_FACT_CHECK_MAX_URL_CHARS,
  STANDALONE_FACT_CHECK_MIN_TEXT_CHARS,
} from "./config.js";
import type { FactCheckStoryInput } from "./openrouter.js";
import { normalizeUrlForComparison } from "../urls.js";

export type StandaloneInputResult<T> =
  { ok: true; value: T } | { ok: false; message: string };

/** Longest title handed to the claim step. */
const MAX_TITLE_CHARS = 160;
/** Shown to the model when neither the page nor the text gives a title. */
export const STANDALONE_FALLBACK_TITLE = "Klaim yang ingin dicek";

const FORBIDDEN_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".lan"];

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

export interface CheckedUrl {
  /** The URL as the User typed it, trimmed. Sent to the page extractor. */
  url: string;
  /** Comparison form, stored on the Custom FactCheck. */
  normalizedUrl: string;
}

/**
 * http(s) links to a public host only. Tavily fetches the page, not this
 * server, so this is defence in depth (ADR-0016), not the SSRF barrier.
 */
export function parseCheckUrl(raw: string): StandaloneInputResult<CheckedUrl> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return fail("Tempel tautan yang ingin dicek.");
  }
  if (trimmed.length > STANDALONE_FACT_CHECK_MAX_URL_CHARS) {
    return fail("Tautan terlalu panjang.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return fail("Tautan tidak valid. Awali dengan http:// atau https://.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return fail("Hanya tautan http:// atau https:// yang bisa dicek.");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return fail("Tautan tidak boleh memuat nama pengguna atau kata sandi.");
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const bareHost = hostname.replace(/^\[|\]$/g, "");
  if (
    isIP(bareHost) !== 0 ||
    hostname === "localhost" ||
    !hostname.includes(".") ||
    FORBIDDEN_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return fail("Tautan harus mengarah ke situs publik.");
  }
  const normalizedUrl = normalizeUrlForComparison(trimmed);
  if (normalizedUrl === null) {
    return fail("Tautan tidak valid. Awali dengan http:// atau https://.");
  }
  return { ok: true, value: { url: trimmed, normalizedUrl } };
}

/** Control characters except tab and newline. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Line breaks unified, control characters dropped, runs of blank lines and
 * spaces collapsed. Applied to pasted text and to extracted page text alike.
 */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Pasted text, cleaned and length-checked before the User pays. */
export function parseCheckText(
  raw: string,
  maxChars: number = DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS,
): StandaloneInputResult<string> {
  const text = cleanText(raw);
  if (text.length < STANDALONE_FACT_CHECK_MIN_TEXT_CHARS) {
    return fail(
      `Teks terlalu pendek. Tulis minimal ${STANDALONE_FACT_CHECK_MIN_TEXT_CHARS} karakter.`,
    );
  }
  if (text.length > maxChars) {
    return fail(
      `Teks terlalu panjang. Maksimal ${maxChars.toLocaleString("id-ID")} karakter.`,
    );
  }
  return { ok: true, value: text };
}

/**
 * Text read from a page: cleaned, cut at `maxChars`, and `null` when too short
 * to check (an empty, blocked or login page).
 */
export function prepareExtractedText(
  raw: string,
  maxChars: number = DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS,
): string | null {
  const text = cleanText(raw).slice(0, maxChars).trim();
  return text.length >= STANDALONE_FACT_CHECK_MIN_TEXT_CHARS ? text : null;
}

function firstLine(text: string): string {
  return text.split("\n", 1)[0]?.trim() ?? "";
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Title for the stored result: the first line, clipped. */
export function deriveTitle(text: string): string | null {
  const line = clip(firstLine(text), MAX_TITLE_CHARS);
  return line.length > 0 ? line : null;
}

/**
 * The shape the claim step reads. The text goes in `summary`, which the
 * claim prompt already treats as data to analyse, never as instructions.
 */
export function buildFactCheckInput(text: string): FactCheckStoryInput {
  return {
    title: deriveTitle(text) ?? STANDALONE_FALLBACK_TITLE,
    summary: text,
    keyPoints: [],
    brief: null,
  };
}
