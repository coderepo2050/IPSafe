/**
 * Who is calling the chat routes.
 *
 * Two layers (CHAT_V1_REQUIREMENTS.md §8):
 *   1. The CB operator — the browser's CB session cookie, checked with GET /rbac/me.
 *      Required on every chat route (D7); admin role required on /api/chat-admin/* (SR-8).
 *   2. The demo user — our own chat cookie (SR-7), random 32 bytes, stored hashed
 *      in chat_logins. The server takes the demo user ONLY from this cookie (SR-1).
 */
import type { NextFunction, Request, Response } from "express";
import { eq, lt } from "drizzle-orm";
import { chatLogins, chatUsers, type ChatLogin, type ChatUser } from "@shared/chatSchema";
import { chatDb, ChatNotConfiguredError } from "./db";
import { sha256 } from "./crypto";
import { getMe, KbError, type CbMe } from "./kbClient";
import { parseChatAccessMode, type ChatAccessMode } from "./chatRules";

// NOTE: chat-level refusals use 403 + `code`, never 401. The browser's global
// fetch interceptor treats ANY /api 401 as "CB session expired" and logs the
// operator out (client/src/lib/authFetchInterceptor.ts).

export const CHAT_COOKIE = "cc_chat_session";
/** KA-14: sign-in ends after 8 hours without activity. */
export const CHAT_IDLE_MS = 8 * 60 * 60_000;

export interface ChatContext {
  cb: CbMe;
  user: ChatUser;
  login: ChatLogin;
  tokenHash: string;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

export function setChatCookie(req: Request, res: Response, token: string): void {
  res.cookie(CHAT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // SAST-FE-16 (CWE-614): Secure whenever the request arrived over TLS (directly,
    // or via a trusted proxy's X-Forwarded-Proto), and always when COOKIE_SECURE=true.
    // Deployed environments behind HTTPS set COOKIE_SECURE=true.
    secure: req.secure || process.env.COOKIE_SECURE === "true",
    path: "/api/chat",
    maxAge: CHAT_IDLE_MS,
  });
}

export function clearChatCookie(res: Response): void {
  res.clearCookie(CHAT_COOKIE, { path: "/api/chat" });
}

/** Maps our errors to an HTTP answer. */
export function sendChatError(res: Response, err: unknown): void {
  if (err instanceof ChatNotConfiguredError) {
    res.status(503).json({ message: err.message });
    return;
  }
  if (err instanceof KbError) {
    res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({ message: err.message });
    return;
  }
  const status = (err as any)?.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    res.status(status).json({ message: (err as Error).message });
    return;
  }
  console.error("[chat] unexpected error:", err);
  res.status(500).json({ message: err instanceof Error ? err.message : "Unexpected chat error" });
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// ─── CB operator identity (cached briefly per cookie) ───────────────────────

const meCache = new Map<string, { at: number; me: CbMe }>();
const ME_TTL_MS = 30_000;

export async function cbIdentity(req: Request): Promise<CbMe> {
  const cookie = req.headers.cookie;
  if (!cookie) throw new HttpError(401, "Sign in to Context Builder first");
  const key = sha256(cookie);
  const hit = meCache.get(key);
  if (hit && Date.now() - hit.at < ME_TTL_MS) return hit.me;
  const me = await getMe();
  meCache.set(key, { at: Date.now(), me });
  if (meCache.size > 500) {
    meCache.forEach((v, k) => {
      if (Date.now() - v.at >= ME_TTL_MS) meCache.delete(k);
    });
  }
  return me;
}

// ─── Middleware ─────────────────────────────────────────────────────────────

/** SR-8: CB admin only. Sets res.locals.cb. */
export async function requireCbAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const me = await cbIdentity(req);
    if (me.role !== "admin") {
      return res.status(403).json({ message: "Access denied — Chat Admin needs a CB admin login" });
    }
    res.locals.cb = me;
    next();
  } catch (err) {
    sendChatError(res, err);
  }
}

/** Any signed-in CB operator. Sets res.locals.cb. */
export async function requireCbLogin(req: Request, res: Response, next: NextFunction) {
  try {
    res.locals.cb = await cbIdentity(req);
    next();
  } catch (err) {
    sendChatError(res, err);
  }
}

/** A signed-in demo user on top of a CB login. Sets res.locals.chat. */
export async function requireChatUser(req: Request, res: Response, next: NextFunction) {
  try {
    const cb = await cbIdentity(req);
    const token = readCookie(req, CHAT_COOKIE);
    if (!token) return res.status(403).json({ message: "No demo user signed in", code: "CHAT_SIGNED_OUT" });

    const db = chatDb();
    const tokenHash = sha256(token);
    const [row] = await db
      .select({ login: chatLogins, user: chatUsers })
      .from(chatLogins)
      .innerJoin(chatUsers, eq(chatUsers.id, chatLogins.chatUserId))
      .where(eq(chatLogins.tokenHash, tokenHash));

    const now = Date.now();
    const valid =
      row &&
      row.login.expiresAt.getTime() > now &&
      row.user.isActive &&
      // KA-14: the chat sign-in belongs to the CB login that created it.
      row.login.cbUsername === cb.username;
    if (!valid) {
      if (row) await db.delete(chatLogins).where(eq(chatLogins.tokenHash, tokenHash));
      clearChatCookie(res);
      return res.status(403).json({ message: "Demo user sign-in has ended", code: "CHAT_SIGNED_OUT" });
    }

    // Slide the idle window, at most once a minute.
    if (now - row.login.lastSeenAt.getTime() > 60_000) {
      const expiresAt = new Date(now + CHAT_IDLE_MS);
      await db
        .update(chatLogins)
        .set({ lastSeenAt: new Date(now), expiresAt })
        .where(eq(chatLogins.tokenHash, tokenHash));
      setChatCookie(req, res, token);
    }

    const ctx: ChatContext = { cb, user: row.user, login: row.login, tokenHash };
    res.locals.chat = ctx;
    next();
  } catch (err) {
    sendChatError(res, err);
  }
}

export function chatContext(res: Response): ChatContext {
  return res.locals.chat as ChatContext;
}

// ─── Access mode ────────────────────────────────────────────────────────────

/** Read on every request so a restart with a new CHAT_ACCESS_MODE is all it takes. */
export function chatAccessMode(): ChatAccessMode {
  return parseChatAccessMode(process.env.CHAT_ACCESS_MODE);
}

/**
 * The Knowledge Assistant routes (search APIs, search, retrievefile, history,
 * settings). Basic mode: a CB login is enough (sets res.locals.cb and
 * res.locals.chatBasic). Secured mode: exactly requireChatUser.
 */
export async function requireChatAccess(req: Request, res: Response, next: NextFunction) {
  if (chatAccessMode() === "secured") return requireChatUser(req, res, next);
  try {
    res.locals.cb = await cbIdentity(req);
    res.locals.chatBasic = true;
    next();
  } catch (err) {
    sendChatError(res, err);
  }
}

/** True when requireChatAccess let this request through in basic mode. */
export function isBasicAccess(res: Response): boolean {
  return res.locals.chatBasic === true;
}

/** Housekeeping: drop expired sign-ins. */
export async function purgeExpiredLogins(): Promise<void> {
  await chatDb().delete(chatLogins).where(lt(chatLogins.expiresAt, new Date()));
}

