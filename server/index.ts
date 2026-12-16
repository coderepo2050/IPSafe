// Must stay the first import: modules below read process.env while loading.
import "./loadEnv";
import express, { type Request, Response, NextFunction } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import { registerRoutes } from "./routes";
import { chatSessionsBodyParser } from "./chatRoutes";
import { setupVite, serveStatic, log } from "./vite";
import { EXTERNAL_API_BASE_URL } from "./config";
import { backendPool, isConnectFailure } from "./backendPool";
import { buildInfo } from "./buildInfo";
import { runWithRequestContext, wasBackendUnauthorized } from "./requestContext";
import {
  TRUST_PROXY,
  apiRateLimit,
  authRateLimit,
  llmRateLimit,
  requireCsrfHeader,
  requireSession,
  sameOriginOnly,
  securityHeaders,
} from "./security";
import { serverProtocol } from "./httpSafety";
import { enforceNodeRuntime } from "./nodeRuntime";
import { createServer } from "http";

// Refuse to start on an unsupported / end-of-life Node.js release (FE-04).
enforceNodeRuntime();

const app = express();
// Honour X-Forwarded-For only from trusted (private-network) proxies so req.ip
// reflects the real client and cannot be spoofed by the client itself.
app.set("trust proxy", TRUST_PROXY);

// Security headers, CSRF origin check and rate limits run before everything,
// including the backend proxy (see server/security.ts).
app.use(securityHeaders);
app.use(sameOriginOnly);
app.use(requireCsrfHeader);
app.use(["/backend/rbac/login", "/backend/rbac/reset-password"], authRateLimit);
app.use("/api/chat-with-ck", llmRateLimit);
app.use("/api", apiRateLimit);

// ─── Same-origin backend proxy ───────────────────────────────────────────────
// All authenticated browser calls go through /backend/* and are forwarded to the
// FastAPI backend with the /backend prefix stripped. This keeps the session
// HttpOnly cookie same-origin (set/read on the Express host) so the browser
// attaches it automatically and the UI never has to touch tokens directly.
//
// IMPORTANT: this is mounted BEFORE express.json()/urlencoded() so the raw
// request body streams straight through to the backend untouched (the login
// endpoint is form-encoded, everything else JSON).
const BACKEND_TARGET = process.env.BACKEND_URL || EXTERNAL_API_BASE_URL;

// ─── Login-module tracing ────────────────────────────────────────────────────
// The browser-side `[auth]` logs (client/src/lib/authLog.ts) never reach this
// terminal, so the login flow is traced here too: same requests, seen from the
// server. Method, path, status and duration only — request bodies are NEVER
// logged, because the login, change-password and reset payloads carry
// credentials, and the session cookie is never printed either.
//
// Set AUTH_TRACE="false" to silence it.
const AUTH_TRACE = process.env.AUTH_TRACE !== "false";

/** Paths that make up the login module, matched after the /backend prefix. */
const AUTH_PATHS =
  /^\/rbac\/(login|logout|me|me\/password|me\/consent|me\/security-questions|security-questions|reset-password|users\/[^/]+\/reset-password|token)\b/;

/** Human label so the terminal reads as a flow, not a list of URLs. */
function authStepLabel(method: string, path: string): string {
  if (path.startsWith("/rbac/login")) return "sign in";
  if (path.startsWith("/rbac/logout")) return "sign out";
  if (path.startsWith("/rbac/me/password")) return "change own password";
  if (path.startsWith("/rbac/me/consent")) {
    return method === "GET" ? "read consent status" : "record consent decision";
  }
  if (path.startsWith("/rbac/me/security-questions")) return "save security questions";
  if (path.startsWith("/rbac/me")) return "read identity (gate flags)";
  if (path.startsWith("/rbac/security-questions")) return "read security-question options";
  if (path.startsWith("/rbac/reset-password/question")) return "forgot-password: read question";
  if (path.startsWith("/rbac/reset-password")) return "forgot-password: answer + reset";
  if (/^\/rbac\/users\/[^/]+\/reset-password/.test(path)) return "admin password reset";
  if (path.startsWith("/rbac/token")) return "service-account token";
  return path;
}

/** What a status code means at this step — the useful half of the line. */
function explainStatus(status: number, path: string): string {
  if (status === 401) return "not authenticated / bad credentials";
  if (status === 403) {
    return path.startsWith("/rbac/me/password")
      ? "consent gate is closed — accept consent first"
      : "forbidden (consent gate or role)";
  }
  if (status === 400) return "rejected (the browser shows the reason)";
  if (status === 404) return "not found";
  if (status === 422) return "validation failed (missing field, or password below 12 characters)";
  if (status === 429) return "throttled — too many attempts";
  if (status >= 500) return "backend error";
  return "ok";
}

app.use(
  "/backend",
  createProxyMiddleware({
    target: BACKEND_TARGET,
    // Follow failover between the hosts in EXTERNAL_API_BASE_URL.
    router: () => backendPool.resolve(BACKEND_TARGET),
    changeOrigin: true,
    pathRewrite: { "^/backend": "" },
    // Rewrite the Set-Cookie domain so the session cookie is scoped to the
    // Express host the browser actually talks to, not the backend VM.
    cookieDomainRewrite: "",
    xfwd: true,
    on: {
      // The body has been streamed, so this request cannot be replayed; the next one
      // goes to the other host.
      error: (err, _req, res, target) => {
        if (target && isConnectFailure(err)) {
          const url = typeof target === "string" ? target : (target as { href?: string }).href;
          if (url) backendPool.switchFrom(new URL(url).origin, "connection failed");
        }
        // Setting this handler replaces the library's own error reply, so send one.
        if (!("writeHead" in res)) return void res.destroy();
        if (res.headersSent) return void res.destroy();
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ detail: "Backend is unavailable. Please try again." }));
      },
      proxyReq: (_proxyReq, req) => {
        if (!AUTH_TRACE) return;
        const path = (req as Request).originalUrl.replace(/^\/backend/, "");
        if (!AUTH_PATHS.test(path)) return;
        (req as Request & { _authStart?: number })._authStart = Date.now();
        log(`[auth] → ${authStepLabel(req.method!, path)}  ${req.method} ${path}`);
      },
      proxyRes: (proxyRes, req) => {
        if (!AUTH_TRACE) return;
        const path = (req as Request).originalUrl.replace(/^\/backend/, "");
        if (!AUTH_PATHS.test(path)) return;
        const started = (req as Request & { _authStart?: number })._authStart;
        const ms = started ? Date.now() - started : 0;
        const status = proxyRes.statusCode ?? 0;
        const mark = status < 400 ? "✓" : "✗";
        log(
          `[auth] ${mark} ${authStepLabel(req.method!, path)}  ${status} ` +
            `${explainStatus(status, path)}  ${ms}ms`,
        );
      },
    },
  }),
);

// Saved chat conversations carry full search results and outgrow the 100 KB
// default; this parser runs first so the global one below skips these requests.
app.use("/api/chat/sessions", chatSessionsBodyParser);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Bind the browser's session cookie to an AsyncLocalStorage context for the
// lifetime of the request so the BFF's server-side backend calls (backendFetch)
// can forward it. The backend enforces a session on every route, so without
// this the BFF's own fetches would 401.
app.use((req, _res, next) => {
  runWithRequestContext({ cookie: req.headers.cookie }, () => next());
});

// If a backend call returned 401 during this request, surface a real 401 to the
// browser — even for routes that would otherwise return a 200 "fallback" body.
// This is what lets the client's global handler force a redirect to /login on
// session expiry, from any page (not just the RBAC/user-management screens).
app.use((_req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = function (body?: any) {
    // A backend 401 unambiguously means the session is invalid (the backend's
    // middleware returns 403 for wrong-role), so override regardless of whatever
    // status the route handler chose (200 fallback, 500 wrap, etc.).
    if (wasBackendUnauthorized()) {
      res.status(401);
      return originalJson({ error: "Unauthorized", status: 401 });
    }
    return originalJson(body);
  };
  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;
  let authFailed = false;

  // Identify the client. With `trust proxy`, req.ip honours X-Forwarded-For
  // from trusted proxies only; for direct browser access it is the caller's IP.
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    // Read inside the request's async context so the flag is reliable.
    if (wasBackendUnauthorized()) authFailed = true;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      const authTag = authFailed ? " [AUTH-FAIL: no/invalid session]" : "";
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms from ${clientIp}${authTag}`;
      // Response bodies can carry personal data — only echo them on a dev machine.
      if (capturedJsonResponse && !buildInfo.isDeployed) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 160) {
        logLine = logLine.slice(0, 159) + "…";
      }

      log(logLine);
    }
  });

  next();
});

// Deny-by-default session check for the BFF's own routes. Runs after the request
// context (it asks the backend's /rbac/me with the cookie) and after the request
// logger, so refused calls are logged too.
app.use(requireSession);

// Function to find an available port
async function findAvailablePort(startPort: number, maxAttempts: number = 10): Promise<number> {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    
    function tryPort(port: number) {
      if (attempts >= maxAttempts) {
        reject(new Error(`Could not find an available port after ${maxAttempts} attempts`));
        return;
      }
      
      const testServer = createServer();
      
      testServer.listen(port, () => {
        testServer.close(() => {
          resolve(port);
        });
      });
      
      testServer.on('error', (err: any) => {
        attempts++;
        if (err.code === 'EADDRINUSE' || err.code === 'EACCES') {
          log(`Port ${port} is not available (${err.code}), trying port ${port + 1}`);
          tryPort(port + 1);
        } else {
          reject(err);
        }
      });
    }
    
    tryPort(startPort);
  });
}

(async () => {
  const server = await registerRoutes(app);
  backendPool.startMonitoring();

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    // Client errors (4xx) carry a message meant for the caller; server errors
    // stay generic so internals never reach the browser.
    const message = status < 500 ? err.message || "Bad Request" : "Internal Server Error";

    log(`Unhandled error on ${req.method} ${req.path}: ${err?.stack || err}`);
    if (res.headersSent) return;
    res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Serve the app on the port given by the PORT environment variable.
  // Each deployed environment owns exactly one port (see server/buildInfo.ts):
  //   development 5000 | qa 5001 | uat 5002 | production 5005 | local dev 6001
  const preferredPort = parseInt(
    process.env.PORT || String(buildInfo.expectedPort),
    10,
  );

  function announce(port: number) {
    const url = `${serverProtocol(server)}://localhost:${port}`;
    const label = buildInfo.isDeployed
      ? `${buildInfo.environment} v${buildInfo.version}` +
        (buildInfo.shortCommit ? ` (${buildInfo.shortCommit})` : "")
      : `local v${buildInfo.version}`;
    log(`serving on port ${port}`);
    log(`\n🚀 [${label}] Server ready at: ${url}`);
    log(`📱 Network: http://0.0.0.0:${port}`);
    console.log(`\n🌐 Click here to open: \x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\\n`);
  }

  // A DEPLOYED environment must bind its own port or die. Silently drifting to a
  // free port used to mean a "successful" deploy could land on top of a different
  // environment's port, or leave a stray process on a port nobody is watching.
  // On a developer machine, drifting to the next free port is a convenience.
  if (buildInfo.isDeployed) {
    server.once("error", (err: any) => {
      if (err.code === "EADDRINUSE") {
        log(
          `FATAL: port ${preferredPort} is already in use. The ${buildInfo.environment} ` +
            `environment owns this port - refusing to start on a different one. ` +
            `Stop whatever is holding it and redeploy.`,
        );
      } else {
        log(`FATAL: server error on startup: ${err}`);
      }
      process.exit(1);
    });
    server.listen(preferredPort, () => announce(preferredPort));
    return;
  }

  try {
    const availablePort = await findAvailablePort(preferredPort);

    server.listen(availablePort, () => {
      announce(availablePort);
      if (availablePort !== preferredPort) {
        log(`Note: started on ${availablePort} instead of preferred ${preferredPort}`);
      }
    });

    server.on('error', (err: any) => {
      if (err.code === 'EADDRINUSE') {
        log(`Port ${availablePort} became unavailable, attempting to find another port`);
        // Try to find another port
        findAvailablePort(availablePort + 1).then(newPort => {
          server.listen(newPort, () => announce(newPort));
        }).catch(error => {
          log(`Failed to find alternative port: ${error}`);
          process.exit(1);
        });
      } else {
        log(`Server error: ${err}`);
        process.exit(1);
      }
    });
  } catch (error) {
    log(`Failed to start server: ${error}`);
    process.exit(1);
  }
})();
