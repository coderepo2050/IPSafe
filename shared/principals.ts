/**
 * Security-group principals, as matched against each chunk's `acl_allow`.
 *
 * Verified live (CHAT_V1_REQUIREMENTS.md §5): matching is exact and
 * case-sensitive, and a typo fails silently — the user just sees fewer
 * documents. So the Admin screen and the server both validate the format.
 */

/** Reserved principal: documents open to everyone. */
export const PUBLIC_PRINCIPAL = "public:all";

/** `namespace:group:name`, e.g. `claims:group:finance`. */
const PRINCIPAL_PATTERN = /^[A-Za-z0-9._-]+:group:[A-Za-z0-9._@-]+$/;

export interface PrincipalCheck {
  valid: boolean;
  /** Blocking problem (valid = false). */
  error?: string;
  /** Non-blocking hint, e.g. upper-case letters. */
  warning?: string;
}

export function checkPrincipal(raw: string): PrincipalCheck {
  const p = raw.trim();
  if (!p) return { valid: false, error: "Empty principal" };
  if (p === PUBLIC_PRINCIPAL) return { valid: true };
  if (!PRINCIPAL_PATTERN.test(p)) {
    return {
      valid: false,
      error: `"${p}" is not in the form namespace:group:name (e.g. claims:group:finance)`,
    };
  }
  if (p !== p.toLowerCase()) {
    return {
      valid: true,
      warning: `"${p}" has upper-case letters — matching is case-sensitive, so it must match the document groups exactly`,
    };
  }
  return { valid: true };
}

/** Trims, drops empties and duplicates (order kept). Does not validate. */
export function normalizePrincipals(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const p = String(raw ?? "").trim();
    if (p && !seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

/** First blocking error in the list, if any. */
export function firstPrincipalError(list: readonly string[]): string | undefined {
  for (const p of list) {
    const check = checkPrincipal(p);
    if (!check.valid) return check.error;
  }
  return undefined;
}
