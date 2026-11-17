/**
 * HTTP security middleware for the Express BFF.
 *
 *   - securityHeaders   helmet defaults + a CSP limited to directives that cannot
 *                       break the SPA (framing, plugins, <base>)
 *   - sameOriginOnly    rejects cross-site state-changing requests (CSRF)
 *   - rate limiters     login/reset, LLM routes, and a generous global ceiling
 *   - requireSession    deny-by-default session check for the BFF's own routes
 *
 * Spec: FixSummary/requirements/SAST_REMEDIATION_REQUIREMENTS.md (M1, M6, m1–m3).
 */
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { cbIdentity, HttpError } from "./chat/chatAuth";
import { KbError } from "./chat/kbClient";

// ─── Proxy trust ────────────────────────────────────────────────────────────

/**
 * Which upstream proxies may set X-Forwarded-*. Only private-network hops are
 * trusted by default, so a client cannot spoof its IP or `req.secure` by
 * sending the header itself. Override with TRUST_PROXY (Express syntax).
 */
export const TRUST_PROXY = process.env.TRUST_PROXY || "loopback, linklocal, uniquelocal";

// ─── Security headers ───────────────────────────────────────────────────────

export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      // A full script/style policy needs a tuning pass against Vite, fonts and
      // the document viewers; until then only the non-breaking directives.
      defaultSrc: helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
      frameAncestors: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
});

// ─── CSRF: same-origin check on state-changing requests ─────────────────────

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Extra trusted origins for cross-origin callers, from CORS_ORIGINS (comma-separated). */
const TRUSTED_ORIGINS = new Set(
  (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean),
);

function requestHost(req: Request): string | undefined {
  const forwarded = req.headers["x-forwarded-host"];
  const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return host || req.headers.host;
}

/**
 * Browsers always send `Origin` on cross-site POST/PUT/PATCH/DELETE. When it is
 * present it must match the host the browser addressed (or a CORS_ORIGINS
 * entry). Requests without an Origin (curl, server-to-server) are left to the
 * session check.
 */
export function sameOriginOnly(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();

  if (origin !== "null") {
    if (TRUSTED_ORIGINS.has(origin)) return next();
    try {
      if (new URL(origin).host === requestHost(req)) return next();
    } catch {
      // Malformed Origin — fall through to the refusal.
    }
  }
  res.status(403).json({ message: "Cross-origin request blocked" });
}

/** Second CSRF layer: custom request header on cookie-authenticated writes (SAST-FE-18). */
export { requireCsrfHeader } from "./csrf";

// ─── Rate limits ────────────────────────────────────────────────────────────

const limiterDefaults = {
  standardHeaders: "draft-7" as const,
  legacyHeaders: false,
};

/** Sign-in and password reset: brute-force ceiling per client IP. */
export const authRateLimit = rateLimit({
  ...limiterDefaults,
  windowMs: 15 * 60_000,
  limit: 50,
  skip: (req) => req.method !== "POST",
  message: { message: "Too many sign-in attempts — try again in a few minutes" },
});

/** LLM refinement calls (Bedrock / Ollama): cost and capacity ceiling. */
export const llmRateLimit = rateLimit({
  ...limiterDefaults,
  windowMs: 60_000,
  limit: 60,
  message: { message: "Too many assistant requests — slow down and retry shortly" },
});

/** Every BFF route: a generous ceiling that only stops runaway or abusive clients. */
export const apiRateLimit = rateLimit({
  ...limiterDefaults,
  windowMs: 60_000,
  limit: 1000,
  message: { message: "Too many requests — retry shortly" },
});

// ─── Session check ──────────────────────────────────────────────────────────

/** BFF route families served by routes.ts / chatRoutes.ts outside /api. */
const GUARDED_PREFIXES = ["/evaluation/", "/test-files/", "/profiles/", "/rbac/authorize/"];

/** Reachable without a session (exact paths). */
const PUBLIC_PATHS = new Set([
  // Build identity for the EnvironmentBadge and the status dashboard (dashboard/server.js).
  "/api/version",
  // Consent text may be shown before the gate is passed.
  "/api/rbac/consent-notice",
]);

/**
 * Client-side (wouter) pages that live under /api. A browser reload on them is
 * a document navigation that must reach the SPA, which then sends a signed-out
 * user to /login itself.
 */
const SPA_PAGES_UNDER_API = new Set(["/api", "/api/manage-new", "/api/manage-new/create"]);

function isGuarded(path: string): boolean {
  if (path === "/api" || path.startsWith("/api/")) return true;
  return GUARDED_PREFIXES.some((p) => path.startsWith(p));
}

function isSpaNavigation(req: Request): boolean {
  return (
    req.method === "GET" &&
    SPA_PAGES_UNDER_API.has(req.path.replace(/\/$/, "") || "/") &&
    (req.headers.accept ?? "").includes("text/html")
  );
}

/**
 * Deny-by-default: every BFF route needs a valid Context Builder session,
 * confirmed with the backend's GET /rbac/me (cached 30 s per cookie, shared
 * with the chat module). Sets res.locals.cb = { username, role }.
 *
 * A 401 here is what the browser's global handler turns into a redirect to
 * /login, exactly as a backend 401 did before.
 */
export async function requireSession(req: Request, res: Response, next: NextFunction) {
  if (!isGuarded(req.path) || PUBLIC_PATHS.has(req.path) || isSpaNavigation(req)) {
    return next();
  }
  try {
    res.locals.cb = await cbIdentity(req);
    next();
  } catch (err) {
    if (err instanceof HttpError || err instanceof KbError) {
      const status = err.status === 401 || err.status === 403 ? err.status : 502;
      return res.status(status).json(
        status === 401 ? { error: "Unauthorized", status: 401 } : { message: err.message },
      );
    }
    console.error("[auth] session check failed:", err);
    res.status(503).json({ message: "Authentication service unavailable" });
  }
}

/** For destructive admin-only routes; use after requireSession. */
export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.cb?.role !== "admin") {
    return res.status(403).json({ message: "Access denied — admin role required" });
  }
  next();
}
