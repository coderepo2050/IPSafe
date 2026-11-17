/**
 * CSRF: custom request header check (SAST-FE-18, CWE-352).
 *
 * The second layer behind sameOriginOnly (server/security.ts):
 *   1. sameOriginOnly  refuses state-changing requests whose Origin is foreign.
 *   2. requireCsrfHeader  refuses cookie-authenticated state-changing requests
 *      without the X-Requested-With header that only our own SPA adds. This also
 *      covers clients that send no Origin header at all.
 * Session cookies stay HttpOnly + SameSite=Lax.
 *
 * Requests without a Cookie header carry no ambient credentials (server-to-server,
 * service tokens), so CSRF does not apply to them and they go on to the session check.
 *
 * CSRF_HEADER_CHECK: "enforce" (default) | "report" (log only, for a staged
 * rollout) | "off".
 */
import type { NextFunction, Request, Response } from "express";
import { CSRF_HEADER, CSRF_HEADER_VALUE, CSRF_SAFE_METHODS, isCsrfProtectedPath } from "@shared/csrf";

export type CsrfMode = "enforce" | "report" | "off";

function modeFromEnv(): CsrfMode {
  const raw = (process.env.CSRF_HEADER_CHECK ?? "enforce").trim().toLowerCase();
  return raw === "report" || raw === "off" ? raw : "enforce";
}

export function createCsrfHeaderCheck(mode: CsrfMode = modeFromEnv()) {
  return function requireCsrfHeader(req: Request, res: Response, next: NextFunction) {
    if (mode === "off" || CSRF_SAFE_METHODS.has(req.method)) return next();
    if (!isCsrfProtectedPath(req.path)) return next();
    if (!req.headers.cookie) return next();

    const value = req.headers[CSRF_HEADER.toLowerCase()];
    if ((Array.isArray(value) ? value[0] : value) === CSRF_HEADER_VALUE) return next();

    if (mode === "report") {
      console.warn(`[csrf] would block ${req.method} ${req.path}: missing ${CSRF_HEADER} header`);
      return next();
    }
    res.status(403).json({ message: "Request blocked: missing anti-forgery header" });
  };
}

export const requireCsrfHeader = createCsrfHeaderCheck();
