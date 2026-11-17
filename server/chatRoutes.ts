/**
 * Knowledge Assistant v1 — chat users, Consumer Access Roles, secured search, history.
 * Spec: FixSummary/ChatApplication/CHAT_V1_REQUIREMENTS.md (§7, §8, §10).
 *
 *   /api/chat-admin/*  CB admin only (SR-8)
 *   /api/chat/*        CB login + (mostly) a signed-in demo user
 *
 * Must be registered BEFORE the generic routes: /api/chat/retrievefile runs the
 * SR-10 check here and then falls through (next()) to the existing retrievefile
 * proxy in routes.ts.
 */
import express, { type Express, type Request, type Response } from "express";
import { and, asc, desc, eq, inArray, like, sql } from "drizzle-orm";
import {
  chatConsumerRoles,
  chatLogins,
  chatSessions,
  chatSettings,
  chatUserRoles,
  chatUsers,
  type ApiSnapshotItem,
  type ChatConsumerRole,
  type ChatMeDto,
  type ChatRoleDto,
  type ChatSearchApiDto,
  type ChatUser,
  type ChatUserDto,
  type ConsumerAccountDto,
  type SecurityGroupDto,
  type SecurityGroupEntry,
} from "@shared/chatSchema";
import { firstPrincipalError, normalizePrincipals } from "@shared/principals";
import { BUSINESS_AREA_MAX } from "@shared/businessAreas";
import { chatDb } from "./chat/db";
import { randomUUID } from "node:crypto";
import { encryptSecret, hashPassword, newSessionToken, sha256, verifyPassword } from "./chat/crypto";
import {
  CHAT_COOKIE,
  CHAT_IDLE_MS,
  HttpError,
  chatAccessMode,
  chatContext,
  clearChatCookie,
  purgeExpiredLogins,
  isBasicAccess,
  readCookie,
  requireCbAdmin,
  requireCbLogin,
  requireChatAccess,
  requireChatUser,
  sendChatError,
  setChatCookie,
} from "./chat/chatAuth";
import {
  activeApis,
  exchangeToken,
  grantedApis,
  isApiSecured,
  kbErrorMessage,
  listCbUsers,
  searchWithCookie,
  searchWithToken,
  type CbUser,
} from "./chat/kbClient";
import { forgetRoleToken, getRoleToken } from "./chat/tokenCache";
import {
  SESSION_ID_PATTERN,
  USERNAME_PATTERN,
  allowedApisFromRoles,
  basicOwnerPrefix,
  basicSessionKey,
  buildUserContext,
  canOpenDocument,
  documentIdentifiers,
  isTestAccount,
  lockMinutesLeft,
  mergeAllowedPaths,
  passwordProblem,
  registerFailedLogin,
  stripScreenFlags,
} from "./chat/chatRules";

// ─── Constants ──────────────────────────────────────────────────────────────
// Validation / lockout / SR-10 limits: see ./chat/chatRules.ts.

const DEFAULT_MODEL_CONFIG = {
  model: "amazon.nova-pro-v1:0",
  temperature: 0.1,
  top_p: 0.9,
  top_k: 40,
  max_tokens: 2048,
  system_prompt: "",
  max_chunks: 8,
  max_chunk_length: 1500,
  num_gpu: 0,
  stream: true,
};

type Handler = (req: Request, res: Response) => Promise<unknown>;

/** Wraps an async handler so every error goes through sendChatError. */
const h =
  (fn: Handler) =>
  (req: Request, res: Response) =>
    fn(req, res).catch((err) => sendChatError(res, err));

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

// ─── Role helpers ───────────────────────────────────────────────────────────

/** Reads the account's grants and each API's secured flag (AR-6). */
async function buildSnapshot(cbUserId: string): Promise<ApiSnapshotItem[]> {
  const names = await grantedApis(cbUserId);
  const items = await Promise.all(
    names.map(async (name) => ({
      name,
      // A config we cannot read only loses the badge; search still sends user_context.
      secured: await isApiSecured(name).catch(() => false),
    })),
  );
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

async function refreshRoleSnapshot(role: ChatConsumerRole): Promise<void> {
  const db = chatDb();
  try {
    const snapshot = await buildSnapshot(role.cbUserId);
    await db
      .update(chatConsumerRoles)
      .set({
        apiSnapshot: snapshot,
        apisRefreshedAt: new Date(),
        lastError: snapshot.length === 0 ? "This account has no search API grants" : null,
        updatedAt: new Date(),
      })
      .where(eq(chatConsumerRoles.id, role.id));
  } catch (err) {
    await db
      .update(chatConsumerRoles)
      .set({ lastError: `Refresh failed: ${(err as Error).message}`, updatedAt: new Date() })
      .where(eq(chatConsumerRoles.id, role.id));
    throw err;
  }
}

/** Business name of an access profile; the account name until one is set. */
function profileName(role: Pick<ChatConsumerRole, "displayName" | "cbUsername">): string {
  return (role.displayName ?? "").trim() || role.cbUsername;
}

async function roleDtos(roles: ChatConsumerRole[]): Promise<ChatRoleDto[]> {
  const db = chatDb();
  const [active, cbUsers, counts] = await Promise.all([
    activeApis().catch(() => null),
    listCbUsers().catch(() => null as CbUser[] | null),
    db
      .select({ roleId: chatUserRoles.roleId, n: sql<number>`count(*)::int` })
      .from(chatUserRoles)
      .groupBy(chatUserRoles.roleId),
  ]);
  const countBy = new Map(counts.map((c) => [c.roleId, c.n]));
  const cbById = new Map((cbUsers ?? []).map((u) => [u.user_id, u]));
  return roles.map((r) => ({
    id: r.id,
    cbUserId: r.cbUserId,
    cbUsername: r.cbUsername,
    displayName: profileName(r),
    description: r.description,
    industry: r.industry,
    businessFunction: r.businessFunction,
    apis: (r.apiSnapshot ?? []).map((a) => ({ ...a, active: active ? active.has(a.name) : false })),
    apisRefreshedAt: iso(r.apisRefreshedAt),
    lastTokenOkAt: iso(r.lastTokenOkAt),
    lastError: r.lastError,
    cbIsActive: cbUsers ? (cbById.get(r.cbUserId)?.is_active ?? false) : null,
    userCount: countBy.get(r.id) ?? 0,
    createdAt: r.createdAt.toISOString(),
  }));
}

async function getRole(id: string): Promise<ChatConsumerRole> {
  const [role] = await chatDb().select().from(chatConsumerRoles).where(eq(chatConsumerRoles.id, id));
  if (!role) throw new HttpError(404, "Role not found");
  return role;
}

// ─── User helpers ───────────────────────────────────────────────────────────

/** The user's roles in assigned order (decides which role serves an API, §7.3 step 3). */
async function rolesOfUser(userId: string): Promise<ChatConsumerRole[]> {
  const rows = await chatDb()
    .select({ role: chatConsumerRoles })
    .from(chatUserRoles)
    .innerJoin(chatConsumerRoles, eq(chatConsumerRoles.id, chatUserRoles.roleId))
    .where(eq(chatUserRoles.userId, userId))
    .orderBy(asc(chatUserRoles.position));
  return rows.map((r) => r.role);
}

async function userDtos(users: ChatUser[]): Promise<ChatUserDto[]> {
  if (users.length === 0) return [];
  const links = await chatDb()
    .select()
    .from(chatUserRoles)
    .where(inArray(chatUserRoles.userId, users.map((u) => u.id)))
    .orderBy(asc(chatUserRoles.position));
  return users.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    securityGroups: u.securityGroups ?? [],
    isActive: u.isActive,
    lockedUntil: u.lockedUntil && u.lockedUntil.getTime() > Date.now() ? u.lockedUntil.toISOString() : null,
    lastLoginAt: iso(u.lastLoginAt),
    roleIds: links.filter((l) => l.userId === u.id).map((l) => l.roleId),
    createdAt: u.createdAt.toISOString(),
  }));
}

function validatePrincipals(raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new HttpError(400, "securityGroups must be a list of strings");
  const list = normalizePrincipals(raw.map(String));
  const error = firstPrincipalError(list);
  if (error) throw new HttpError(400, error);
  return list;
}

async function validateRoleIds(raw: unknown): Promise<string[]> {
  if (!Array.isArray(raw)) throw new HttpError(400, "roleIds must be a list");
  const ids = Array.from(new Set(raw.map(String)));
  if (ids.length === 0) return [];
  const found = await chatDb()
    .select({ id: chatConsumerRoles.id })
    .from(chatConsumerRoles)
    .where(inArray(chatConsumerRoles.id, ids));
  if (found.length !== ids.length) throw new HttpError(400, "One or more roles do not exist");
  return ids;
}

async function setUserRoles(userId: string, roleIds: string[]): Promise<void> {
  const db = chatDb();
  await db.transaction(async (tx) => {
    await tx.delete(chatUserRoles).where(eq(chatUserRoles.userId, userId));
    if (roleIds.length > 0) {
      await tx.insert(chatUserRoles).values(roleIds.map((roleId, position) => ({ userId, roleId, position })));
    }
  });
}

/**
 * Industry / function. The agreed lists (shared/businessAreas.ts) drive the
 * dropdowns, but free text is stored too — business is still settling the
 * lists and "Other" must not be a dead end. Length is what we enforce.
 */
function businessArea(raw: unknown, field: string): string | null {
  const value = str(raw);
  if (!value) return null;
  if (value.length > BUSINESS_AREA_MAX) throw new HttpError(400, `${field} must be ${BUSINESS_AREA_MAX} characters or fewer`);
  return value;
}

function checkNewPassword(password: unknown): string {
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
  return password as string;
}

// ─── Security-group catalog ─────────────────────────────────────────────────
// The backend exposes no list of principals (§15), so the Chat Admin keeps one
// here (chat_settings.security_groups) to pick from instead of typing.

const GROUPS_KEY = "security_groups";

async function readGroupCatalog(): Promise<SecurityGroupEntry[]> {
  const [row] = await chatDb().select().from(chatSettings).where(eq(chatSettings.key, GROUPS_KEY));
  const list = Array.isArray(row?.value) ? (row!.value as SecurityGroupEntry[]) : [];
  return list.filter((g) => g && typeof g.principal === "string");
}

async function writeGroupCatalog(groups: SecurityGroupEntry[], by: string): Promise<void> {
  const value = [...groups].sort((a, b) => a.principal.localeCompare(b.principal));
  await chatDb()
    .insert(chatSettings)
    .values({ key: GROUPS_KEY, value, updatedBy: by })
    .onConflictDoUpdate({ target: chatSettings.key, set: { value, updatedBy: by, updatedAt: new Date() } });
}

/** Catalog ∪ groups already on users, with how many users hold each. */
async function groupDtos(): Promise<SecurityGroupDto[]> {
  const [catalog, users] = await Promise.all([
    readGroupCatalog(),
    chatDb().select({ groups: chatUsers.securityGroups }).from(chatUsers),
  ]);
  const count = new Map<string, number>();
  for (const u of users) for (const g of u.groups ?? []) count.set(g, (count.get(g) ?? 0) + 1);
  const out = new Map<string, SecurityGroupDto>();
  for (const g of catalog) {
    out.set(g.principal, { principal: g.principal, label: g.label ?? null, inCatalog: true, userCount: count.get(g.principal) ?? 0 });
  }
  for (const [principal, n] of Array.from(count.entries())) {
    if (!out.has(principal)) out.set(principal, { principal, label: null, inCatalog: false, userCount: n });
  }
  return Array.from(out.values()).sort((a, b) => a.principal.localeCompare(b.principal));
}

// ─── Search helpers ─────────────────────────────────────────────────────────

/** Allowed ∩ active APIs for this user, with the role that serves each (KA-6). */
async function allowedApisFor(userId: string): Promise<Map<string, ChatSearchApiDto & { role: ChatConsumerRole }>> {
  const [roles, active] = await Promise.all([rolesOfUser(userId), activeApis()]);
  const out = new Map<string, ChatSearchApiDto & { role: ChatConsumerRole }>();
  allowedApisFromRoles(roles, active).forEach((api, name) => {
    out.set(name, { ...api, roleLabel: profileName(api.role) });
  });
  return out;
}

async function rememberDocuments(tokenHash: string, previous: string[], results: any[]): Promise<void> {
  const fresh = documentIdentifiers(results);
  if (fresh.length === 0) return;
  const merged = mergeAllowedPaths(previous, fresh);
  await chatDb().update(chatLogins).set({ allowedPaths: merged }).where(eq(chatLogins.tokenHash, tokenHash));
}

function sessionDto(s: typeof chatSessions.$inferSelect, profileNames?: Map<string, string>) {
  return {
    id: s.id,
    chatUserId: s.chatUserId,
    title: s.title,
    searchApiName: s.searchApiName,
    // Renaming a profile also corrects old conversations; role_username is the
    // fallback for history saved before profiles had business names.
    roleLabel: (s.roleId && profileNames?.get(s.roleId)) || s.roleUsername,
    model: s.model,
    messageCount: s.messageCount,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    messages: s.messages,
  };
}

async function meDto(user: ChatUser): Promise<ChatMeDto> {
  const roles = await rolesOfUser(user.id);
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    roles: roles.map((r) => ({ id: r.id, name: profileName(r) })),
    groupCount: (user.securityGroups ?? []).length,
  };
}

// ─── Basic mode (CHAT_ACCESS_MODE=basic) ────────────────────────────────────
// The pre-V1 Knowledge Assistant: the operator's own CB login, every active
// knowledge base, history per CB username. No demo user, profile or groups.

/** Same request/response shape as the secured search, minus profiles and user_context. */
async function basicSearch(req: Request, res: Response): Promise<void> {
  const apiName = str(req.body?.apiName);
  if (!apiName) throw new HttpError(400, "apiName is required");
  const api = (await activeApis()).get(apiName);
  if (!api) throw new HttpError(404, `"${apiName}" is not an active knowledge base`);

  const payload: Record<string, unknown> = {
    search_term: typeof req.body?.searchTerm === "string" ? req.body.searchTerm : "",
  };
  const scope = req.body?.scope;
  const filters = req.body?.filters;
  if (scope && typeof scope === "object" && !Array.isArray(scope) && Object.keys(scope).length) payload.scope = scope;
  if (filters && typeof filters === "object" && !Array.isArray(filters) && Object.keys(filters).length) payload.filters = filters;

  const upstream = await searchWithCookie(api.searchPath, payload);
  // Never pass an upstream 401 through: the browser would log the operator out of CB.
  const status = upstream.status === 401 ? 502 : upstream.status;
  res.status(status).json({
    status,
    statusText: upstream.statusText,
    success: upstream.ok,
    data: upstream.ok ? upstream.data : { message: kbErrorMessage(upstream.data, upstream.statusText), detail: upstream.data },
    url: api.searchPath,
    timestamp: new Date().toISOString(),
    requestBody: payload,
    roleLabel: null,
    security: { secured: false, principalCount: 0, publicOnly: false },
  });
}

interface BasicSessionValue {
  id: string;
  title: string;
  searchApiName: string | null;
  model: string | null;
  messages: unknown[];
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

function basicSessionDto(v: BasicSessionValue) {
  return { ...v, chatUserId: null, roleLabel: null };
}

async function listBasicSessions(cbUsername: string) {
  const rows = await chatDb()
    .select({ value: chatSettings.value })
    .from(chatSettings)
    .where(like(chatSettings.key, `${basicOwnerPrefix(cbUsername)}%`));
  return rows
    .map((r) => r.value as BasicSessionValue)
    .filter((v) => v && typeof v === "object" && typeof v.id === "string")
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .map(basicSessionDto);
}

async function saveBasicSession(
  cbUsername: string,
  s: { id: string; title: string; searchApiName: string | null; model: string | null; messages: unknown[]; createdAt: Date },
) {
  const key = basicSessionKey(cbUsername, s.id);
  const db = chatDb();
  // Keep the first createdAt of an existing conversation.
  const [existing] = await db.select({ value: chatSettings.value }).from(chatSettings).where(eq(chatSettings.key, key));
  const now = new Date().toISOString();
  const value: BasicSessionValue = {
    id: s.id,
    title: s.title,
    searchApiName: s.searchApiName,
    model: s.model,
    messages: s.messages,
    messageCount: s.messages.length,
    createdAt: (existing?.value as BasicSessionValue | undefined)?.createdAt ?? s.createdAt.toISOString(),
    updatedAt: now,
  };
  await db
    .insert(chatSettings)
    .values({ key, value, updatedBy: cbUsername })
    .onConflictDoUpdate({ target: chatSettings.key, set: { value, updatedBy: cbUsername, updatedAt: new Date() } });
  return basicSessionDto(value);
}

// ─── Routes ─────────────────────────────────────────────────────────────────

export function registerChatRoutes(app: Express): void {
  // Housekeeping for expired demo-user sign-ins.
  const purge = () => purgeExpiredLogins().catch(() => {});
  setInterval(purge, 60 * 60_000).unref();

  // ══════════════════════ Admin (CB admin only) ══════════════════════

  app.use("/api/chat-admin", requireCbAdmin);

  app.get(
    "/api/chat-admin/consumer-accounts",
    h(async (_req, res) => {
      const [users, linked] = await Promise.all([
        listCbUsers(),
        chatDb().select({ id: chatConsumerRoles.cbUserId }).from(chatConsumerRoles),
      ]);
      const linkedIds = new Set(linked.map((l) => l.id));
      const accounts: ConsumerAccountDto[] = users
        .filter((u) => u.role === "consumer")
        .map((u) => ({
          userId: u.user_id,
          username: u.username,
          isActive: u.is_active,
          isTestAccount: isTestAccount(u.username),
          linked: linkedIds.has(u.user_id),
        }))
        .sort((a, b) => a.username.localeCompare(b.username));
      res.json({ accounts });
    }),
  );

  app.get(
    "/api/chat-admin/roles",
    h(async (_req, res) => {
      const roles = await chatDb().select().from(chatConsumerRoles).orderBy(asc(chatConsumerRoles.displayName), asc(chatConsumerRoles.cbUsername));
      res.json({ roles: await roleDtos(roles) });
    }),
  );

  app.post(
    "/api/chat-admin/roles",
    h(async (req, res) => {
      const cbUserId = str(req.body?.cbUserId);
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!cbUserId || !password) throw new HttpError(400, "Pick an account and enter its password");

      const db = chatDb();
      const [existing] = await db.select().from(chatConsumerRoles).where(eq(chatConsumerRoles.cbUserId, cbUserId));
      if (existing) throw new HttpError(409, `${profileName(existing)} is already linked to that account`);

      const account = (await listCbUsers()).find((u) => u.user_id === cbUserId);
      if (!account || account.role !== "consumer") throw new HttpError(400, "That account is not a CB Consumer account");

      // AR-5: prove the password works before storing it.
      await exchangeToken(account.username, password);
      const snapshot = await buildSnapshot(cbUserId);

      const [role] = await db
        .insert(chatConsumerRoles)
        .values({
          cbUserId,
          cbUsername: account.username,
          // Business details are optional here; they can be set later by editing.
          displayName: str(req.body?.displayName).slice(0, 255) || account.username,
          description: str(req.body?.description) || null,
          industry: businessArea(req.body?.industry, "Industry"),
          businessFunction: businessArea(req.body?.businessFunction, "Function"),
          passwordEnc: encryptSecret(password),
          apiSnapshot: snapshot,
          apisRefreshedAt: new Date(),
          lastTokenOkAt: new Date(),
          lastError: snapshot.length === 0 ? "This account has no search API grants" : null,
          createdBy: res.locals.cb.username,
        })
        .returning();
      const [dto] = await roleDtos([role]);
      res.status(201).json({ role: dto });
    }),
  );

  // AR-5 in the Add dialog: check a password before linking. Nothing is stored.
  app.post(
    "/api/chat-admin/roles/test-credentials",
    h(async (req, res) => {
      const cbUserId = str(req.body?.cbUserId);
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!cbUserId || !password) throw new HttpError(400, "Pick an account and enter its password");
      const account = (await listCbUsers()).find((u) => u.user_id === cbUserId);
      if (!account || account.role !== "consumer") throw new HttpError(400, "That account is not a CB Consumer account");
      await exchangeToken(account.username, password);
      const grants = await grantedApis(cbUserId).catch(() => null);
      res.json({
        ok: true,
        message:
          grants === null
            ? `Connected as ${account.username}`
            : `Connected as ${account.username} · ${grants.length} granted search API(s)`,
      });
    }),
  );

  // Registered before "/roles/:id/…" for readability; the patterns do not overlap.
  app.post(
    "/api/chat-admin/roles/refresh-apis",
    h(async (_req, res) => {
      const roles = await chatDb().select().from(chatConsumerRoles);
      const failures: string[] = [];
      for (const role of roles) {
        // SAST-FE-14 (CWE-209/497): upstream error detail stays in the server log;
        // the admin sees a generic line with a reference id to look it up.
        await refreshRoleSnapshot(role).catch((err) => {
          const ref = randomUUID().slice(0, 8);
          console.error(`[chat-admin] refresh failed for ${role.cbUsername} [ref ${ref}]:`, err);
          failures.push(`${role.cbUsername}: refresh failed (reference ${ref})`);
        });
      }
      await activeApis(true).catch(() => {});
      const fresh = await chatDb().select().from(chatConsumerRoles).orderBy(asc(chatConsumerRoles.displayName), asc(chatConsumerRoles.cbUsername));
      res.json({ roles: await roleDtos(fresh), failures });
    }),
  );

  /** Business details of an access profile (name, description, industry, function). */
  app.patch(
    "/api/chat-admin/roles/:id",
    h(async (req, res) => {
      const role = await getRole(req.params.id);
      const patch: Partial<typeof chatConsumerRoles.$inferInsert> = { updatedAt: new Date() };
      if (req.body?.displayName !== undefined) {
        patch.displayName = str(req.body.displayName).slice(0, 255) || role.cbUsername;
      }
      if (req.body?.description !== undefined) patch.description = str(req.body.description) || null;
      if (req.body?.industry !== undefined) patch.industry = businessArea(req.body.industry, "Industry");
      if (req.body?.businessFunction !== undefined) {
        patch.businessFunction = businessArea(req.body.businessFunction, "Function");
      }
      const [updated] = await chatDb()
        .update(chatConsumerRoles)
        .set(patch)
        .where(eq(chatConsumerRoles.id, role.id))
        .returning();
      const [dto] = await roleDtos([updated]);
      res.json({ role: dto });
    }),
  );

  app.post(
    "/api/chat-admin/roles/:id/test",
    h(async (req, res) => {
      const role = await getRole(req.params.id);
      const db = chatDb();
      forgetRoleToken(role.id);
      try {
        await getRoleToken(role, true);
        await db
          .update(chatConsumerRoles)
          .set({ lastTokenOkAt: new Date(), lastError: null, updatedAt: new Date() })
          .where(eq(chatConsumerRoles.id, role.id));
        res.json({ ok: true, message: `Connected as ${role.cbUsername}` });
      } catch (err) {
        const message = (err as Error).message;
        await db
          .update(chatConsumerRoles)
          .set({ lastError: message, updatedAt: new Date() })
          .where(eq(chatConsumerRoles.id, role.id));
        res.json({ ok: false, message });
      }
    }),
  );

  app.put(
    "/api/chat-admin/roles/:id/password",
    h(async (req, res) => {
      const role = await getRole(req.params.id);
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!password) throw new HttpError(400, "Enter the new password");
      await exchangeToken(role.cbUsername, password);
      forgetRoleToken(role.id);
      await chatDb()
        .update(chatConsumerRoles)
        .set({ passwordEnc: encryptSecret(password), lastTokenOkAt: new Date(), lastError: null, updatedAt: new Date() })
        .where(eq(chatConsumerRoles.id, role.id));
      res.json({ ok: true });
    }),
  );

  app.post(
    "/api/chat-admin/roles/:id/refresh-apis",
    h(async (req, res) => {
      const role = await getRole(req.params.id);
      await refreshRoleSnapshot(role);
      await activeApis(true).catch(() => {});
      const [dto] = await roleDtos([await getRole(role.id)]);
      res.json({ role: dto });
    }),
  );

  app.delete(
    "/api/chat-admin/roles/:id",
    h(async (req, res) => {
      const role = await getRole(req.params.id);
      const db = chatDb();
      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(chatUserRoles)
        .where(eq(chatUserRoles.roleId, role.id));
      if (n > 0) throw new HttpError(409, `${n} user(s) still have ${role.cbUsername}. Remove it from them first.`);
      await db.delete(chatConsumerRoles).where(eq(chatConsumerRoles.id, role.id));
      forgetRoleToken(role.id);
      res.json({ ok: true });
    }),
  );

  app.get(
    "/api/chat-admin/security-groups",
    h(async (_req, res) => {
      res.json({ groups: await groupDtos() });
    }),
  );

  app.post(
    "/api/chat-admin/security-groups",
    h(async (req, res) => {
      const [principal] = validatePrincipals([str(req.body?.principal)]);
      if (!principal) throw new HttpError(400, "Enter a principal");
      const label = str(req.body?.label).slice(0, 200) || null;
      const catalog = await readGroupCatalog();
      const next = catalog.filter((g) => g.principal !== principal);
      next.push({ principal, label });
      await writeGroupCatalog(next, res.locals.cb.username);
      res.status(201).json({ groups: await groupDtos() });
    }),
  );

  app.post(
    "/api/chat-admin/security-groups/remove",
    h(async (req, res) => {
      const principal = str(req.body?.principal);
      const inUse = (await groupDtos()).find((g) => g.principal === principal)?.userCount ?? 0;
      if (inUse > 0) {
        throw new HttpError(409, `${inUse} user(s) still have ${principal}. Remove it from them first.`);
      }
      const catalog = await readGroupCatalog();
      await writeGroupCatalog(catalog.filter((g) => g.principal !== principal), res.locals.cb.username);
      res.json({ groups: await groupDtos() });
    }),
  );

  app.get(
    "/api/chat-admin/users",
    h(async (_req, res) => {
      const users = await chatDb().select().from(chatUsers).orderBy(asc(chatUsers.username));
      res.json({ users: await userDtos(users) });
    }),
  );

  app.post(
    "/api/chat-admin/users",
    h(async (req, res) => {
      const username = str(req.body?.username).toLowerCase();
      if (!USERNAME_PATTERN.test(username)) {
        throw new HttpError(400, "Username: 2–100 characters, lower-case letters, digits, dot, dash or underscore");
      }
      const displayName = str(req.body?.displayName) || username;
      const email = str(req.body?.email) || null;
      const password = checkNewPassword(req.body?.password);
      const securityGroups = validatePrincipals(req.body?.securityGroups);
      const roleIds = await validateRoleIds(req.body?.roleIds ?? []);

      const db = chatDb();
      const [dup] = await db.select({ id: chatUsers.id }).from(chatUsers).where(eq(chatUsers.username, username));
      if (dup) throw new HttpError(409, `User ${username} already exists`);

      const [user] = await db
        .insert(chatUsers)
        .values({
          username,
          displayName,
          email,
          passwordHash: await hashPassword(password),
          securityGroups,
          createdBy: res.locals.cb.username,
        })
        .returning();
      await setUserRoles(user.id, roleIds);
      const [dto] = await userDtos([user]);
      res.status(201).json({ user: dto });
    }),
  );

  app.patch(
    "/api/chat-admin/users/:id",
    h(async (req, res) => {
      const db = chatDb();
      const [user] = await db.select().from(chatUsers).where(eq(chatUsers.id, req.params.id));
      if (!user) throw new HttpError(404, "User not found");

      const patch: Partial<typeof chatUsers.$inferInsert> = { updatedAt: new Date() };
      if (req.body?.displayName !== undefined) patch.displayName = str(req.body.displayName) || user.username;
      if (req.body?.email !== undefined) patch.email = str(req.body.email) || null;
      if (req.body?.securityGroups !== undefined) patch.securityGroups = validatePrincipals(req.body.securityGroups);
      if (req.body?.isActive !== undefined) {
        patch.isActive = Boolean(req.body.isActive);
        if (patch.isActive) {
          // Re-activating also clears any SR-11 lock.
          patch.failedLogins = 0;
          patch.lockedUntil = null;
        }
      }
      const roleIds = req.body?.roleIds !== undefined ? await validateRoleIds(req.body.roleIds) : undefined;

      const [updated] = await db.update(chatUsers).set(patch).where(eq(chatUsers.id, user.id)).returning();
      if (roleIds) await setUserRoles(user.id, roleIds);
      // AU-9: an inactive user is signed out everywhere.
      if (patch.isActive === false) await db.delete(chatLogins).where(eq(chatLogins.chatUserId, user.id));
      const [dto] = await userDtos([updated]);
      res.json({ user: dto });
    }),
  );

  app.post(
    "/api/chat-admin/users/:id/password",
    h(async (req, res) => {
      const password = checkNewPassword(req.body?.password);
      const db = chatDb();
      const [updated] = await db
        .update(chatUsers)
        .set({ passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null, updatedAt: new Date() })
        .where(eq(chatUsers.id, req.params.id))
        .returning({ id: chatUsers.id });
      if (!updated) throw new HttpError(404, "User not found");
      await db.delete(chatLogins).where(eq(chatLogins.chatUserId, updated.id));
      res.json({ ok: true });
    }),
  );

  // ══════════════════════ Knowledge Assistant ══════════════════════

  app.get(
    "/api/chat/users",
    requireCbLogin,
    h(async (_req, res) => {
      const users = await chatDb()
        .select({ id: chatUsers.id, username: chatUsers.username, displayName: chatUsers.displayName })
        .from(chatUsers)
        .where(eq(chatUsers.isActive, true))
        .orderBy(asc(chatUsers.displayName));
      res.json({ users });
    }),
  );

  app.post(
    "/api/chat/login",
    requireCbLogin,
    h(async (req, res) => {
      const username = str(req.body?.username).toLowerCase();
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const invalid = () => new HttpError(400, "Invalid username or password");
      const db = chatDb();

      const [user] = username ? await db.select().from(chatUsers).where(eq(chatUsers.username, username)) : [];
      if (!user || !user.isActive) {
        // Same work as a real check so timing does not reveal which usernames exist.
        await verifyPassword(password, "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==");
        throw invalid();
      }

      const now = Date.now();
      const minutes = lockMinutesLeft(user.lockedUntil, now);
      if (minutes !== null) {
        throw new HttpError(423, `Too many wrong passwords. Try again in ${minutes} minute(s).`);
      }

      if (!(await verifyPassword(password, user.passwordHash))) {
        const { locked, ...next } = registerFailedLogin(user, now);
        await db.update(chatUsers).set(next).where(eq(chatUsers.id, user.id));
        if (locked) throw new HttpError(423, "Too many wrong passwords. Try again in 15 minutes.");
        throw invalid();
      }

      // Replace any sign-in this browser already had.
      const oldToken = readCookie(req, CHAT_COOKIE);
      if (oldToken) await db.delete(chatLogins).where(eq(chatLogins.tokenHash, sha256(oldToken)));

      const token = newSessionToken();
      await db.insert(chatLogins).values({
        tokenHash: sha256(token),
        chatUserId: user.id,
        cbUsername: res.locals.cb.username,
        expiresAt: new Date(now + CHAT_IDLE_MS),
      });
      await db
        .update(chatUsers)
        .set({ failedLogins: 0, lastFailedAt: null, lockedUntil: null, lastLoginAt: new Date(now) })
        .where(eq(chatUsers.id, user.id));
      purgeExpiredLogins().catch(() => {});

      setChatCookie(req, res, token);
      res.json({ me: await meDto(user) });
    }),
  );

  app.post(
    "/api/chat/logout",
    h(async (req, res) => {
      const token = readCookie(req, CHAT_COOKIE);
      if (token) await chatDb().delete(chatLogins).where(eq(chatLogins.tokenHash, sha256(token)));
      clearChatCookie(res);
      res.json({ ok: true });
    }),
  );

  // Which Knowledge Assistant the page should open (CHAT_ACCESS_MODE).
  app.get(
    "/api/chat/mode",
    requireCbLogin,
    (_req, res) => {
      res.json({ mode: chatAccessMode() });
    },
  );

  app.get(
    "/api/chat/me",
    requireChatUser,
    h(async (_req, res) => {
      res.json({ me: await meDto(chatContext(res).user) });
    }),
  );

  app.get(
    "/api/chat/search-apis",
    requireChatAccess,
    h(async (_req, res) => {
      if (isBasicAccess(res)) {
        // Basic: every active knowledge base, no access profiles.
        const apis: ChatSearchApiDto[] = Array.from((await activeApis()).keys())
          .map((name) => ({ name, secured: false, roleLabel: "" }))
          .sort((a, b) => a.name.localeCompare(b.name));
        return res.json({ apis, hasRoles: true, groupCount: 0 });
      }
      const { user } = chatContext(res);
      const allowed = await allowedApisFor(user.id);
      const apis: ChatSearchApiDto[] = Array.from(allowed.values())
        .map(({ name, secured, roleLabel }) => ({ name, secured, roleLabel }))
        .sort((a, b) => a.name.localeCompare(b.name));
      res.json({ apis, hasRoles: (await rolesOfUser(user.id)).length > 0, groupCount: (user.securityGroups ?? []).length });
    }),
  );

  // §7.3 — one secured search.
  app.post(
    "/api/chat/search",
    requireChatAccess,
    h(async (req, res) => {
      if (isBasicAccess(res)) return basicSearch(req, res);
      const { user, login, tokenHash } = chatContext(res);
      const apiName = str(req.body?.apiName);
      if (!apiName) throw new HttpError(400, "apiName is required");

      // Step 2–3: allowed by one of the user's roles and active; first role wins.
      const allowed = await allowedApisFor(user.id);
      const entry = allowed.get(apiName);
      if (!entry) throw new HttpError(403, `You do not have access to "${apiName}"`);
      const active = await activeApis();
      const searchPath = active.get(apiName)!.searchPath;

      // Step 5: build the request. user_context comes ONLY from the database (SR-2);
      // anything the browser sent under that name is ignored.
      const { userContext, publicOnly } = buildUserContext(user.securityGroups);
      const principals = publicOnly ? [] : userContext;
      const payload: Record<string, unknown> = {
        search_term: typeof req.body?.searchTerm === "string" ? req.body.searchTerm : "",
      };
      const scope = req.body?.scope;
      const filters = req.body?.filters;
      if (scope && typeof scope === "object" && !Array.isArray(scope) && Object.keys(scope).length) payload.scope = scope;
      if (filters && typeof filters === "object" && !Array.isArray(filters) && Object.keys(filters).length) payload.filters = filters;
      payload.user_context = userContext;

      // Step 4 + 6 + 7 (401 → renew once and retry).
      let token = await getRoleToken(entry.role);
      let upstream = await searchWithToken(searchPath, token, payload);
      if (upstream.status === 401) {
        forgetRoleToken(entry.role.id);
        token = await getRoleToken(entry.role, true);
        upstream = await searchWithToken(searchPath, token, payload);
      }

      if (upstream.status === 403) {
        const detail = kbErrorMessage(upstream.data, "Forbidden");
        if (/no active grant/i.test(detail)) {
          await chatDb()
            .update(chatConsumerRoles)
            .set({ lastError: `Grant for "${apiName}" was revoked — refresh APIs`, updatedAt: new Date() })
            .where(eq(chatConsumerRoles.id, entry.role.id));
          throw new HttpError(
            403,
            `Access profile "${profileName(entry.role)}" no longer includes "${apiName}". ` +
              `Ask a Chat Admin to refresh this profile.`,
          );
        }
      }

      // Step 8: remember the documents returned, for SR-10.
      if (upstream.ok) {
        const d = upstream.data as any;
        const results = Array.isArray(d?.results) ? d.results : Array.isArray(d) ? d : [];
        await rememberDocuments(tokenHash, login.allowedPaths ?? [], results);
      }

      const { user_context: _hidden, ...echoedBody } = payload;
      // Never pass an upstream 401 through: the browser would log the operator out of CB.
      const status = upstream.status === 401 ? 502 : upstream.status;
      res.status(status).json({
        status,
        statusText: upstream.statusText,
        success: upstream.ok,
        data: upstream.ok ? upstream.data : { message: kbErrorMessage(upstream.data, upstream.statusText), detail: upstream.data },
        url: searchPath,
        timestamp: new Date().toISOString(),
        requestBody: echoedBody,
        roleLabel: profileName(entry.role),
        security: { secured: entry.secured, principalCount: principals.length, publicOnly },
      });
    }),
  );

  // SR-10 guard, then falls through to the shared retrievefile proxy in routes.ts.
  app.post(
    "/api/chat/retrievefile",
    requireChatAccess,
    (req, res, next) => {
      // Basic: no SR-10 memory — same as the generic /api/search-api/retrievefile.
      if (isBasicAccess(res)) return next();
      const { login } = chatContext(res);
      const ok = canOpenDocument(login.allowedPaths, {
        folderId: str(req.body?.folder_id),
        fileName: str(req.body?.file_name),
        filePath: str(req.body?.file_path),
      });
      if (!ok) {
        return res.status(403).json({
          status: "error",
          message: "This document was not in your search results. Ask the question again to open it.",
        });
      }
      next();
    },
  );

  // Sessions need a bigger body limit than the global 100 KB parser (see index.ts).
  app.get(
    "/api/chat/sessions",
    requireChatAccess,
    h(async (_req, res) => {
      if (isBasicAccess(res)) return res.json({ sessions: await listBasicSessions(res.locals.cb.username) });
      const db = chatDb();
      const [rows, profiles] = await Promise.all([
        db
          .select()
          .from(chatSessions)
          .where(eq(chatSessions.chatUserId, chatContext(res).user.id))
          .orderBy(desc(chatSessions.updatedAt)),
        db.select().from(chatConsumerRoles),
      ]);
      const names = new Map(profiles.map((p) => [p.id, profileName(p)]));
      res.json({ sessions: rows.map((r) => sessionDto(r, names)) });
    }),
  );

  app.put(
    "/api/chat/sessions/:id",
    requireChatAccess,
    h(async (req, res) => {
      const id = req.params.id;
      if (!SESSION_ID_PATTERN.test(id)) throw new HttpError(400, "Invalid session id");
      const rawMessages = req.body?.messages;
      if (!Array.isArray(rawMessages)) throw new HttpError(400, "messages must be a list");

      const messages = stripScreenFlags(rawMessages);
      const title = (str(req.body?.title) || "New Chat").slice(0, 255);
      const searchApiName = str(req.body?.searchApiName) || null;
      const model = str(req.body?.model).slice(0, 255) || null;
      const createdAtRaw = Date.parse(str(req.body?.createdAt));
      const createdAt = Number.isFinite(createdAtRaw) ? new Date(createdAtRaw) : new Date();

      if (isBasicAccess(res)) {
        const session = await saveBasicSession(res.locals.cb.username, {
          id, title, searchApiName, model, messages, createdAt,
        });
        return res.json({ session });
      }

      const { user } = chatContext(res);

      // Access profile that serves this API for the user (recorded, not trusted
      // from the body). The id is what history keeps; the name follows renames.
      let roleId: string | null = null;
      let roleUsername: string | null = null;
      let roleLabel: string | null = null;
      if (searchApiName) {
        const roles = await rolesOfUser(user.id);
        const serving = roles.find((r) => (r.apiSnapshot ?? []).some((a) => a.name === searchApiName));
        roleId = serving?.id ?? null;
        roleUsername = serving?.cbUsername ?? null;
        roleLabel = serving ? profileName(serving) : null;
      }

      const values = {
        id,
        chatUserId: user.id,
        title,
        searchApiName,
        roleId,
        roleUsername,
        model,
        messages,
        messageCount: messages.length,
        createdAt,
        updatedAt: new Date(),
      };
      // SR-9: an existing row is only updated when it belongs to this user.
      const [row] = await chatDb()
        .insert(chatSessions)
        .values(values)
        .onConflictDoUpdate({
          target: chatSessions.id,
          set: { title, searchApiName, roleId, roleUsername, model, messages, messageCount: messages.length, updatedAt: new Date() },
          setWhere: eq(chatSessions.chatUserId, user.id),
        })
        .returning();
      if (!row) throw new HttpError(403, "That session belongs to another user");
      res.json({ session: sessionDto(row, roleId && roleLabel ? new Map([[roleId, roleLabel]]) : undefined) });
    }),
  );

  app.delete(
    "/api/chat/sessions/:id",
    requireChatAccess,
    h(async (req, res) => {
      if (isBasicAccess(res)) {
        // The key embeds the owner, so another operator's session cannot be named.
        if (SESSION_ID_PATTERN.test(req.params.id)) {
          await chatDb()
            .delete(chatSettings)
            .where(eq(chatSettings.key, basicSessionKey(res.locals.cb.username, req.params.id)));
        }
        return res.json({ ok: true });
      }
      await chatDb()
        .delete(chatSessions)
        .where(and(eq(chatSessions.id, req.params.id), eq(chatSessions.chatUserId, chatContext(res).user.id)));
      res.json({ ok: true });
    }),
  );

  app.get(
    "/api/chat/settings",
    requireChatAccess,
    h(async (_req, res) => {
      const [row] = await chatDb().select().from(chatSettings).where(eq(chatSettings.key, "model_config"));
      res.json({ ...DEFAULT_MODEL_CONFIG, ...((row?.value as object) ?? {}) });
    }),
  );

  app.put(
    "/api/chat/settings",
    requireCbAdmin,
    h(async (req, res) => {
      const value = req.body;
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Settings must be an object");
      await chatDb()
        .insert(chatSettings)
        .values({ key: "model_config", value, updatedBy: res.locals.cb.username })
        .onConflictDoUpdate({
          target: chatSettings.key,
          set: { value, updatedBy: res.locals.cb.username, updatedAt: new Date() },
        });
      res.json({ ok: true });
    }),
  );
}

/** Mounted in index.ts before the global express.json() (100 KB default). */
export const chatSessionsBodyParser = express.json({ limit: "5mb" });
