/**
 * Failover between several backend hosts that serve the same API.
 *
 * EXTERNAL_API_BASE_URL may list hosts separated by commas. All traffic goes to one
 * active host and moves to another only when that host stops answering. It does not
 * alternate between hosts and does not move back by itself, so sessions and background
 * tasks stay on one host for as long as possible.
 */
import { fetch as undiciFetch, type RequestInfo, type RequestInit, type Response } from "undici";
import { EXTERNAL_API_BASE_URLS } from "./config";

const PROBE_INTERVAL_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;
const PROBE_FAILURES_BEFORE_SWITCH = 2;

/** Errors raised before a connection exists, so the request was never sent. */
const NOT_CONNECTED = new Set([
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "EHOSTDOWN",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
]);

export function isConnectFailure(error: unknown): boolean {
  for (let e = error as any, depth = 0; e && depth < 5; e = e.cause, depth++) {
    if (NOT_CONNECTED.has(e.code)) return true;
    if (e.code === "ETIMEDOUT" && e.syscall === "connect") return true;
  }
  return false;
}

/** Streams can be read only once, so only these bodies are safe to send again. */
function isReplayable(body: unknown): boolean {
  return (
    body == null || typeof body === "string" || body instanceof URLSearchParams || body instanceof Uint8Array
  );
}

export class BackendPool {
  private readonly origins: string[];
  private readonly failures = new Map<string, number>();
  private active: string;

  constructor(urls: string[]) {
    this.origins = Array.from(new Set(urls.map((u) => new URL(u).origin)));
    this.active = this.origins[0];
  }

  get activeOrigin(): string {
    return this.active;
  }

  get size(): number {
    return this.origins.length;
  }

  /** Points a URL on any pooled host at the active one. Other URLs are unchanged. */
  resolve(url: string): string {
    let origin: string;
    try {
      origin = new URL(url).origin;
    } catch {
      return url;
    }
    if (origin === this.active || !this.origins.includes(origin) || !url.startsWith(origin)) return url;
    return this.active + url.slice(origin.length);
  }

  /** Leaves `origin` if it is still the active host. Prefers hosts that passed their last check. */
  switchFrom(origin: string, reason: string): void {
    if (origin !== this.active || this.size < 2) return;
    const start = this.origins.indexOf(origin);
    const others = this.origins.slice(start + 1).concat(this.origins.slice(0, start));
    this.active = others.find((o) => !this.failures.get(o)) ?? others[0];
    console.warn(`[backend] ${origin} unavailable (${reason}); now using ${this.active}`);
  }

  /** undici fetch against the active host, trying each other host if one cannot be connected to. */
  async fetch(input: RequestInfo, init: RequestInit = {}): Promise<Response> {
    if (typeof input !== "string" && !(input instanceof URL)) return undiciFetch(input, init);
    const url = String(input);
    for (let attempt = 1; ; attempt++) {
      const target = this.resolve(url);
      try {
        return await undiciFetch(target, init);
      } catch (error) {
        const origin = new URL(target).origin;
        if (!this.origins.includes(origin) || !isConnectFailure(error)) throw error;
        this.switchFrom(origin, "connection failed");
        if (attempt >= this.size || !isReplayable(init.body) || init.signal?.aborted) throw error;
      }
    }
  }

  /** Checks every host. Any answer below 500 counts as up (/health answers 401 without a session). */
  async probe(): Promise<void> {
    await Promise.all(
      this.origins.map(async (origin) => {
        let up = false;
        try {
          const res = await undiciFetch(`${origin}/health`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
          up = res.status < 500;
          await res.body?.cancel();
        } catch {
          // No answer: counted as a failure below.
        }
        this.failures.set(origin, up ? 0 : (this.failures.get(origin) ?? 0) + 1);
      }),
    );
    const activeFailures = this.failures.get(this.active) ?? 0;
    const anotherIsUp = this.origins.some((o) => o !== this.active && this.failures.get(o) === 0);
    if (activeFailures >= PROBE_FAILURES_BEFORE_SWITCH && anotherIsUp) {
      this.switchFrom(this.active, "health check failed");
    }
  }

  /** Starts background checks. Does nothing when only one host is configured. */
  startMonitoring(): void {
    if (this.size < 2) return;
    console.log(`[backend] failover enabled: ${this.origins.join(", ")}`);
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        await this.probe();
      } finally {
        running = false;
      }
    };
    void run();
    setInterval(run, PROBE_INTERVAL_MS).unref();
  }
}

export const backendPool = new BackendPool(EXTERNAL_API_BASE_URLS);
