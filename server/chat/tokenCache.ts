/**
 * Consumer tokens per role, held in server memory only (SR-6): never written
 * to the database, sent to the browser, or logged.
 *
 * Tokens last 1 hour (F8); we renew 5 minutes before expiry.
 */
import { decryptSecret } from "./crypto";
import { exchangeToken } from "./kbClient";

const RENEW_BEFORE_MS = 5 * 60_000;

const cache = new Map<string, { token: string; expiresAt: number }>();
/** De-duplicates concurrent renewals for the same role. */
const inFlight = new Map<string, Promise<string>>();

export interface TokenRole {
  id: string;
  cbUsername: string;
  passwordEnc: string;
}

export async function getRoleToken(role: TokenRole, forceRenew = false): Promise<string> {
  const hit = cache.get(role.id);
  if (!forceRenew && hit && hit.expiresAt - RENEW_BEFORE_MS > Date.now()) return hit.token;

  const pending = inFlight.get(role.id);
  if (pending) return pending;

  const p = (async () => {
    try {
      const { accessToken, expiresInSec } = await exchangeToken(
        role.cbUsername,
        decryptSecret(role.passwordEnc),
      );
      cache.set(role.id, { token: accessToken, expiresAt: Date.now() + expiresInSec * 1000 });
      return accessToken;
    } finally {
      inFlight.delete(role.id);
    }
  })();
  inFlight.set(role.id, p);
  return p;
}

export function forgetRoleToken(roleId: string): void {
  cache.delete(roleId);
}
