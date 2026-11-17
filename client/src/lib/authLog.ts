/**
 * Console logging for the login module — login, identity, consent, password
 * change/reset, session expiry and the first-login gates.
 *
 * Why this exists: the login flow spans several endpoints and two server-driven
 * gates, so when a user "cannot get in" the useful question is *which* step
 * refused them. These logs answer that from the browser console without needing
 * a backend trace.
 *
 * ── Never logs credentials ──────────────────────────────────────────────────
 * Every payload is passed through `redact()`, which replaces the value of any
 * key that looks like a secret (password, token, cookie, secret, credential,
 * authorization, security-question answer) with `"***"`, at any depth. Call
 * sites are also written to pass only what is needed. A console log is readable
 * by anyone with the machine, gets pasted into tickets, and is captured by
 * screen recordings, so a password must never reach it — the redaction is the safety net, not the plan.
 *
 * ── Turning it off ──────────────────────────────────────────────────────────
 * On by default, including in production builds, because that is where these
 * issues get reported. To silence it in a browser:
 *
 *     localStorage.setItem("cc:auth-debug", "0")   // then reload
 *     localStorage.removeItem("cc:auth-debug")     // back on
 */

const PREFIX = "[auth]";
const DEBUG_KEY = "cc:auth-debug";

/** Key names whose values must never be printed. */
const SENSITIVE_KEY = /pass|token|secret|cookie|authorization|credential|session|answer/i;

const REDACTED = "***";

type Scope =
  | "login"
  | "logout"
  | "identity"
  | "gate"
  | "consent"
  | "password"
  | "reset"
  | "security"
  | "session";

function enabled(): boolean {
  try {
    return localStorage.getItem(DEBUG_KEY) !== "0";
  } catch {
    // Private mode / storage blocked — default to logging.
    return true;
  }
}

/**
 * Deep-copy `value`, replacing anything under a sensitive key with `"***"`.
 * Returns a plain structure safe to hand to `console`.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[deep]";
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(val, depth + 1);
  }
  return out;
}

/** `14:22:07.913` — pasted logs stay readable without devtools timestamps. */
function stamp(): string {
  const d = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(
    d.getMilliseconds(),
    3,
  )}`;
}

function emit(
  level: "log" | "warn" | "error",
  scope: Scope,
  message: string,
  data?: unknown,
): void {
  if (!enabled()) return;
  const line = `${PREFIX} ${stamp()} ${scope} · ${message}`;
  if (data === undefined) {
    console[level](line);
  } else {
    console[level](line, redact(data));
  }
}

export const authLog = {
  /** Normal progress through a flow. */
  info(scope: Scope, message: string, data?: unknown) {
    emit("log", scope, message, data);
  },
  /** Expected refusals: bad credentials, throttling, a closed gate. */
  warn(scope: Scope, message: string, data?: unknown) {
    emit("warn", scope, message, data);
  },
  /** Unexpected failures: network errors, 5xx, anything unhandled. */
  error(scope: Scope, message: string, data?: unknown) {
    emit("error", scope, message, data);
  },
};

/**
 * Summarise a thrown value for logging.
 *
 * `ApiError` is not imported here — that would make this module depend on the
 * API client it is used to instrument — so the shape is read structurally.
 */
export function describeError(err: unknown): Record<string, unknown> {
  if (err && typeof err === "object") {
    const e = err as {
      name?: string;
      status?: number;
      detail?: string;
      consentRequired?: boolean;
      message?: string;
    };
    if (typeof e.status === "number") {
      return {
        status: e.status,
        detail: e.detail,
        consentRequired: e.consentRequired === true,
      };
    }
    return { name: e.name, message: e.message };
  }
  return { value: String(err) };
}
