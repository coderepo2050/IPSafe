/**
 * Knowledge Assistant v1 — the pure rules behind the chat routes.
 * No database, network or Express here, so each rule can be unit-tested
 * (server/chat/chatRules.test.ts). Spec: FixSummary/ChatApplication/CHAT_V1_REQUIREMENTS.md.
 */
import { createHash } from "node:crypto";
import { PUBLIC_PRINCIPAL, normalizePrincipals } from "@shared/principals";
import type { ApiSnapshotItem } from "@shared/chatSchema";

// ─── Constants ──────────────────────────────────────────────────────────────

/** AU-2: demo-user password minimum. */
export const MIN_PASSWORD = 12;
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,99}$/;
export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** SR-11: 5 wrong passwords in 15 minutes → locked for 15 minutes. */
export const MAX_FAILED = 5;
export const FAIL_WINDOW_MS = 15 * 60_000;
export const LOCK_MS = 15 * 60_000;
/** SR-10 memory: identifiers of documents this sign-in has received (id:/path:/name:). */
export const MAX_ALLOWED_ENTRIES = 600;
/** Backend test accounts hidden from the role picker by default (AR-3). */
export const TEST_ACCOUNT_PATTERN = /^(vf_|cc_chat_acl_probe_)/i;
/** Screen-only message flags dropped before saving (§9.4). */
export const SCREEN_ONLY_FLAGS = ["isSearching", "isRefining", "isStreaming"] as const;

// ─── Accounts and passwords ─────────────────────────────────────────────────

/** AR-3: backend test accounts are hidden unless "show all". */
export const isTestAccount = (username: string): boolean => TEST_ACCOUNT_PATTERN.test(username);

/** AU-2: the problem with a new password, or null when it is acceptable. */
export function passwordProblem(password: unknown): string | null {
  return typeof password !== "string" || password.length < MIN_PASSWORD
    ? `Password must be at least ${MIN_PASSWORD} characters`
    : null;
}

export interface FailedLoginState {
  failedLogins: number;
  lastFailedAt: Date | null;
}

/**
 * SR-11: the user's counters after one more wrong password at `now`.
 * Failures older than the 15-minute window start the count again; the 5th
 * failure inside the window locks the user for 15 minutes and resets the count.
 */
export function registerFailedLogin(
  prev: FailedLoginState,
  now: number,
): { failedLogins: number; lastFailedAt: Date; lockedUntil: Date | null; locked: boolean } {
  const recent = prev.lastFailedAt !== null && now - prev.lastFailedAt.getTime() < FAIL_WINDOW_MS;
  const failed = (recent ? prev.failedLogins : 0) + 1;
  const locked = failed >= MAX_FAILED;
  return {
    failedLogins: locked ? 0 : failed,
    lastFailedAt: new Date(now),
    lockedUntil: locked ? new Date(now + LOCK_MS) : null,
    locked,
  };
}

/** SR-11: whole minutes left on a lock, or null when the user is not locked. */
export function lockMinutesLeft(lockedUntil: Date | null | undefined, now: number): number | null {
  if (!lockedUntil || lockedUntil.getTime() <= now) return null;
  return Math.ceil((lockedUntil.getTime() - now) / 60_000);
}

// ─── Secured search ─────────────────────────────────────────────────────────

/**
 * SR-2 / KA-9: `user_context` for a search, built only from the user's stored
 * security groups. A user with no groups sees public documents only.
 */
export function buildUserContext(securityGroups: readonly string[] | null | undefined): {
  userContext: string[];
  publicOnly: boolean;
} {
  const principals = normalizePrincipals(securityGroups ?? []);
  const publicOnly = principals.length === 0;
  return { userContext: publicOnly ? [PUBLIC_PRINCIPAL] : principals, publicOnly };
}

/**
 * KA-6: the Knowledge Base list = union of the user's roles' snapshots ∩ active
 * APIs. The first role (in the user's order) that grants an API serves it.
 */
export function allowedApisFromRoles<R extends { apiSnapshot?: ApiSnapshotItem[] | null }>(
  roles: readonly R[],
  activeNames: { has(name: string): boolean },
): Map<string, { name: string; secured: boolean; role: R }> {
  const out = new Map<string, { name: string; secured: boolean; role: R }>();
  for (const role of roles) {
    for (const api of role.apiSnapshot ?? []) {
      if (!activeNames.has(api.name) || out.has(api.name)) continue;
      out.set(api.name, { name: api.name, secured: api.secured, role });
    }
  }
  return out;
}

// ─── SR-10: documents a sign-in may open ────────────────────────────────────

export function flatMeta(r: any): Record<string, any> {
  const meta: Record<string, any> = { ...(r?.metadata || {}), ...(r?.document_metadata || {}), ...(r?.payload?.metadata || {}) };
  if (typeof meta.metadata_json === "string") {
    try {
      const parsed = JSON.parse(meta.metadata_json);
      if (parsed?.stored_path) meta.stored_path = parsed.stored_path;
      if (parsed?.original_filename) meta.original_filename = parsed.original_filename;
    } catch {
      /* not JSON */
    }
  }
  return meta;
}

export const baseName = (p: string): string => p.replace(/\\/g, "/").split("/").pop() || p;

/**
 * Every identifier the browser may later send to retrievefile for these results
 * (mirrors parseSearchResults / useDocumentFile in ChatWithCKPage.tsx).
 */
export function documentIdentifiers(results: any[]): string[] {
  const out = new Set<string>();
  const add = (kind: "id" | "path" | "name", v: unknown) => {
    if (typeof v === "number") v = String(v);
    if (typeof v !== "string" || !v.trim()) return;
    out.add(`${kind}:${v.trim()}`);
    if (kind === "name") out.add(`name:${baseName(v.trim())}`);
  };
  for (const r of results) {
    if (!r || typeof r !== "object") continue;
    const m = flatMeta(r);
    for (const v of [m.doc_id, m.file_id, m.document_id, m.id, r.doc_id, r.file_id, r.document_id, r.id, r.chunk_id]) add("id", v);
    for (const v of [m.stored_path, m.file_path, m.filepath, m.source_path, m.path, m.document_path, m.full_path, r.file_path, r.filepath, r.source_path]) add("path", v);
    for (const v of [m.filename, m.file_name, m.document_name, m.original_filename, m.source_file, m.name, r.source_file, r.filename]) add("name", v);
  }
  return Array.from(out);
}

/** Newest identifiers last, capped at MAX_ALLOWED_ENTRIES. */
export function mergeAllowedPaths(previous: readonly string[], fresh: readonly string[]): string[] {
  return [...previous.filter((p) => !fresh.includes(p)), ...fresh].slice(-MAX_ALLOWED_ENTRIES);
}

/**
 * SR-10: may this sign-in open the requested document? Only when it came back
 * in one of this sign-in's search results.
 */
export function canOpenDocument(
  allowedPaths: readonly string[] | null | undefined,
  req: { folderId?: string; fileName?: string; filePath?: string },
): boolean {
  const allowed = new Set(allowedPaths ?? []);
  const folderId = (req.folderId ?? "").trim();
  const fileName = (req.fileName ?? "").trim();
  const filePath = (req.filePath ?? "").trim();
  return folderId
    ? allowed.has(`id:${folderId}`)
    : Boolean(fileName) &&
        (allowed.has(`name:${fileName}`) || allowed.has(`name:${baseName(fileName)}`)) &&
        (!filePath || allowed.has(`path:${filePath}`));
}

// ─── History ────────────────────────────────────────────────────────────────

/**
 * §9.4: drop screen-only flags before a session is saved, and never keep the
 * user's principals (`user_context`) inside history.
 */
export function stripScreenFlags(messages: unknown[]): unknown[] {
  return messages.map((m) => {
    if (!m || typeof m !== "object") return m;
    const copy: Record<string, any> = { ...(m as Record<string, any>) };
    for (const f of SCREEN_ONLY_FLAGS) delete copy[f];
    if (copy.rawResponse?.requestBody && typeof copy.rawResponse.requestBody === "object") {
      const { user_context: _drop, ...rest } = copy.rawResponse.requestBody;
      copy.rawResponse = { ...copy.rawResponse, requestBody: rest };
    }
    return copy;
  });
}

// ─── Access mode (basic Knowledge Assistant vs. demo-user access) ───────────

/**
 * `basic`   — the Knowledge Assistant as it was before Chat V1: any signed-in CB
 *             operator chats with every active knowledge base under their own CB
 *             login; no demo users, access profiles or security groups.
 * `secured` — Chat V1: a demo user signs in and is limited by access profiles
 *             and security groups (CHAT_V1_REQUIREMENTS.md).
 */
export type ChatAccessMode = "basic" | "secured";

/**
 * CHAT_ACCESS_MODE: unset/empty or "basic" → basic. Any other value → secured,
 * so a mistyped setting fails closed rather than opening the chat.
 */
export function parseChatAccessMode(raw: string | undefined): ChatAccessMode {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "" || v === "basic" ? "basic" : "secured";
}

/**
 * Basic-mode history lives in chat_settings (no demo user to own a chat_sessions
 * row, and the chat migrations stay frozen). Key: `ka:<owner>:<sessionId>` where
 * owner = first 32 hex chars of sha256(CB username) — fits varchar(100) with a
 * 64-char session id, and never collides with the `model_config` /
 * `security_groups` keys.
 */
export const BASIC_SESSION_PREFIX = "ka:";

export function basicOwnerPrefix(cbUsername: string): string {
  return `${BASIC_SESSION_PREFIX}${createHash("sha256").update(cbUsername).digest("hex").slice(0, 32)}:`;
}

export function basicSessionKey(cbUsername: string, sessionId: string): string {
  return basicOwnerPrefix(cbUsername) + sessionId;
}
