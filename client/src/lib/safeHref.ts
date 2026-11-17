/**
 * Guards hrefs built from API data: only http(s) and same-origin relative URLs
 * pass, so a `javascript:` or `data:` value can never become a clickable link.
 */
const SAFE_PROTOCOLS = new Set(["http:", "https:"]);

export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return SAFE_PROTOCOLS.has(parsed.protocol) ? trimmed : undefined;
  } catch {
    return undefined;
  }
}
