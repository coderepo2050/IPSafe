/**
 * Small HTTP hardening helpers for the Express BFF.
 *
 *   attachmentDisposition  Content-Disposition built from a sanitised filename
 *                          (SAST-FE-15, CWE-113)
 *   createAppServer        HTTPS when TLS_CERT_PATH + TLS_KEY_PATH are set,
 *                          plain HTTP otherwise (SAST-FE-06, CWE-319)
 *
 * Tracker: SAST_CVE_Mitigation_Tracker.xlsx (frontend root).
 */
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { Express } from "express";

const UNSAFE_FILENAME_CHARS = /[^A-Za-z0-9._-]/g;
const MAX_FILENAME_LENGTH = 200;

/** Reads the filename (RFC 5987 `filename*=` first, then plain `filename=`) from a header value. */
function filenameFrom(contentDisposition: string | null | undefined): string {
  if (!contentDisposition) return "";
  const encoded = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(contentDisposition);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      return encoded[1].trim();
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(contentDisposition);
  return plain ? plain[1].trim() : "";
}

/** Keeps [A-Za-z0-9._-], drops path tricks and leading dots, caps the length. */
export function safeFilename(name: string, fallback = "download"): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(UNSAFE_FILENAME_CHARS, "_").replace(/^\.+/, "").slice(0, MAX_FILENAME_LENGTH);
  return cleaned || fallback;
}

/**
 * `attachment; filename="<safe>"`, using the upstream filename when it sent one
 * and `<fallbackStem>.zip` otherwise. The upstream header itself is never reused.
 */
export function attachmentDisposition(upstream: string | null | undefined, fallbackStem: string): string {
  const fromUpstream = filenameFrom(upstream);
  const name = safeFilename(fromUpstream || `${fallbackStem}.zip`, "export.zip");
  return `attachment; filename="${name}"`;
}

export interface TlsFiles {
  certPath?: string;
  keyPath?: string;
}

function tlsFilesFromEnv(): TlsFiles {
  return { certPath: process.env.TLS_CERT_PATH, keyPath: process.env.TLS_KEY_PATH };
}

/**
 * The HTTP(S) server for the app.
 *
 * In deployed environments TLS is expected to terminate at the ingress / load
 * balancer (with HTTP->HTTPS redirect); helmet sends HSTS on every response.
 * Setting TLS_CERT_PATH and TLS_KEY_PATH (PEM files) makes the BFF itself speak
 * HTTPS, for hosts with no TLS-terminating proxy in front.
 */
export function createAppServer(app: Express, tls: TlsFiles = tlsFilesFromEnv()): http.Server {
  const { certPath, keyPath } = tls;
  if (certPath || keyPath) {
    if (!certPath || !keyPath) {
      throw new Error("Set both TLS_CERT_PATH and TLS_KEY_PATH to serve HTTPS, or neither for plain HTTP.");
    }
    return https.createServer({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) }, app);
  }
  return http.createServer(app);
}

/** "https" when the server was created with TLS, else "http" (for log lines). */
export function serverProtocol(server: http.Server): "http" | "https" {
  return server instanceof https.Server ? "https" : "http";
}
