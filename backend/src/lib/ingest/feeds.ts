import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  CANONICAL_TOPIC_SLUGS,
  type CanonicalTopicSlug,
} from "../../db/seedTopics.js";

export const ALLOWED_PUBLISHER_DOMAINS = [
  "cnnindonesia.com",
  "detik.com",
  "antaranews.com",
] as const;

export const ALLOWED_IMAGE_DOMAINS = [
  "cnnindonesia.com",
  "detik.com",
  "detik.net.id",
  "antaranews.com",
] as const;

export const PUBLISHER_NAMES = ["CNN Indonesia", "Detik", "ANTARA"] as const;
export type PublisherName = (typeof PUBLISHER_NAMES)[number];

export const EXCLUDED_ANTARA_FEED_PATHS = new Set([
  "/rss/dunia.xml",
  "/rss/olahraga.xml",
  "/rss/tekno.xml",
  "/rss/hukum.xml",
  "/rss/nasional.xml",
]);

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "igshid",
]);

export class PolicyUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PolicyUrlError";
  }
}

export interface FeedConfig {
  id: string;
  sourceName: PublisherName;
  topicSlug: CanonicalTopicSlug | null;
  url: string;
}

function isAllowedDomainHostname(
  hostname: string,
  domains: readonly string[],
): boolean {
  const normalized = hostname.toLowerCase();
  return domains.some(
    (domain) => normalized === domain || normalized.endsWith(`.${domain}`),
  );
}

function isAllowedPublisherHostname(hostname: string): boolean {
  return isAllowedDomainHostname(hostname, ALLOWED_PUBLISHER_DOMAINS);
}

const MAX_IMAGE_URL_LENGTH = 2048;

export function normalizeAllowedImageUrl(
  rawUrl: string | undefined | null,
  baseUrl?: string,
): string | null {
  if (!rawUrl) {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol === "http:") {
    parsed.protocol = "https:";
  } else if (parsed.protocol !== "https:") {
    return null;
  }

  if (parsed.username !== "" || parsed.password !== "" || parsed.port !== "") {
    return null;
  }

  parsed.hostname = parsed.hostname.toLowerCase();
  if (!isAllowedDomainHostname(parsed.hostname, ALLOWED_IMAGE_DOMAINS)) {
    return null;
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (
    lowerPath.includes("/favicon") ||
    lowerPath.endsWith(".ico") ||
    lowerPath.includes("/logo-")
  ) {
    return null;
  }

  parsed.hash = "";
  return parsed.toString();
}

export function assertAllowedHttpsUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new PolicyUrlError(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "https:") {
    throw new PolicyUrlError(`Disallowed non-HTTPS URL: ${rawUrl}`);
  }

  if (parsed.username !== "" || parsed.password !== "") {
    throw new PolicyUrlError(`Disallowed URL credentials: ${rawUrl}`);
  }

  if (parsed.port !== "") {
    throw new PolicyUrlError(`Disallowed non-default port in URL: ${rawUrl}`);
  }

  if (!isAllowedPublisherHostname(parsed.hostname)) {
    throw new PolicyUrlError(`Disallowed domain in URL: ${parsed.hostname}`);
  }

  return parsed;
}

export function isAllowedHttpsUrl(rawUrl: string): boolean {
  try {
    assertAllowedHttpsUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

export function normalizeCanonicalUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = assertAllowedHttpsUrl(rawUrl.trim());
  } catch {
    return null;
  }

  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase();

  const keptParams: Array<[string, string]> = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lowerKey)) {
      continue;
    }
    keptParams.push([key, value]);
  }
  keptParams.sort(([aKey, aVal], [bKey, bVal]) =>
    aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
  );

  parsed.search = "";
  for (const [key, value] of keptParams) {
    parsed.searchParams.append(key, value);
  }

  if (parsed.pathname.length > 1) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  }

  return parsed.toString();
}

const feedConfigItemSchema = z
  .object({
    id: z.string().min(1),
    sourceName: z.enum(PUBLISHER_NAMES),
    topicSlug: z.enum(CANONICAL_TOPIC_SLUGS).nullable(),
    url: z.string().url(),
  })
  .superRefine((item, ctx) => {
    if (!isAllowedHttpsUrl(item.url)) {
      ctx.addIssue({
        code: "custom",
        path: ["url"],
        message: `Feed URL is not an allowed HTTPS publisher URL: ${item.url}`,
      });
      return;
    }

    const parsed = new URL(item.url);
    if (
      item.sourceName === "ANTARA" &&
      EXCLUDED_ANTARA_FEED_PATHS.has(parsed.pathname.toLowerCase())
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["url"],
        message: `Excluded stale/404 ANTARA feed path: ${parsed.pathname}`,
      });
    }
  });

const feedRegistrySchema = z
  .array(feedConfigItemSchema)
  .superRefine((items, ctx) => {
    const seenIds = new Set<string>();
    items.forEach((item, index) => {
      if (seenIds.has(item.id)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: `Duplicate feed id: ${item.id}`,
        });
      }
      seenIds.add(item.id);
    });
  });

export function getDefaultFeedRegistryPath(): string {
  return fileURLToPath(new URL("../../../config/feeds.json", import.meta.url));
}

export function loadFeedRegistry(configPath?: string): FeedConfig[] {
  const resolvedPath =
    configPath ??
    process.env["FEED_REGISTRY_PATH"] ??
    getDefaultFeedRegistryPath();
  const raw = fs.readFileSync(resolvedPath, "utf8");
  const parsedJson: unknown = JSON.parse(raw);
  return feedRegistrySchema.parse(parsedJson);
}
