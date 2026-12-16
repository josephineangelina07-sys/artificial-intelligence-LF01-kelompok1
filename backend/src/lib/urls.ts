import { getDomain } from "tldts";

const IGNORED_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "igshid",
]);

/**
 * Comparison key for "is this the same page": scheme, `www.`, fragment,
 * tracking parameters, parameter order and trailing slashes are ignored.
 */
export function normalizeUrlForComparison(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const params = [...parsed.searchParams.entries()]
    .filter(
      ([key]) =>
        !key.toLowerCase().startsWith("utm_") &&
        !IGNORED_QUERY_PARAMS.has(key.toLowerCase()),
    )
    .sort(([aKey, aVal], [bKey, bVal]) =>
      aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const path = parsed.pathname.replace(/\/+$/, "") || "/";

  return `${host}${parsed.port ? `:${parsed.port}` : ""}${path}${params ? `?${params}` : ""}`;
}

/**
 * The site a URL belongs to, by public-suffix-aware registrable domain:
 * `news.detik.com` and `finance.detik.com` are both `detik.com`, and
 * `ekonomi.republika.co.id` is `republika.co.id`. IP or otherwise
 * undomained hosts fall back to the lower-cased hostname.
 */
export function registrableDomainOfUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase();
  return getDomain(hostname) ?? hostname;
}
