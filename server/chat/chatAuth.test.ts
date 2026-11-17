/**
 * Unit tests — who may call the chat routes (Chat V1: SR-1, SR-3, SR-6, SR-7, SR-8, KA-14)
 * and the backend calls behind them. The backend is replaced by undici's MockAgent;
 * nothing leaves the process.
 * Run: npm run test:chat
 */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher, type Dispatcher } from "undici";
import { EXTERNAL_API_BASE_URL } from "../config";
import { runWithRequestContext } from "../requestContext";
import {
  CHAT_COOKIE,
  CHAT_IDLE_MS,
  readCookie,
  requireCbAdmin,
  requireChatUser,
  setChatCookie,
} from "./chatAuth";
import { KbError, exchangeToken, searchWithToken } from "./kbClient";
import { forgetRoleToken, getRoleToken } from "./tokenCache";
import { encryptSecret } from "./crypto";

const base = new URL(EXTERNAL_API_BASE_URL);
const prefix = base.pathname.replace(/\/$/, "");
let agent: MockAgent;
let previous: Dispatcher;
const backend = () => agent.get(base.origin);

before(() => {
  previous = getGlobalDispatcher();
  agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
  process.env.CHAT_SECRET_KEY ??= randomBytes(32).toString("base64");
});
after(async () => {
  setGlobalDispatcher(previous);
  await agent.close();
});

/** Minimal Express stand-ins. */
function fakeRes() {
  const res: any = { statusCode: 200, body: undefined, cookies: [] as any[], locals: {} };
  res.status = (c: number) => ((res.statusCode = c), res);
  res.json = (b: unknown) => ((res.body = b), res);
  res.cookie = (name: string, value: string, opts: unknown) => (res.cookies.push({ name, value, opts }), res);
  res.clearCookie = () => res;
  return res;
}
const fakeReq = (cookie?: string) => ({ headers: cookie ? { cookie } : {}, secure: false }) as any;
let uniq = 0;
const cbCookie = () => `cb_session=${Date.now()}-${uniq++}`; // fresh per test: identity is cached per cookie

describe("chat cookie", () => {
  it("KA-14: a chat sign-in lasts 8 hours of inactivity", () => {
    assert.equal(CHAT_IDLE_MS, 8 * 60 * 60 * 1000);
  });

  it("SR-7: the cookie is HttpOnly, SameSite=Lax, scoped to /api/chat, 8-hour max age", () => {
    const res = fakeRes();
    setChatCookie(fakeReq(), res, "tok");
    const [c] = res.cookies;
    assert.equal(c.name, CHAT_COOKIE);
    assert.equal(c.opts.httpOnly, true);
    assert.equal(c.opts.sameSite, "lax");
    assert.equal(c.opts.path, "/api/chat");
    assert.equal(c.opts.maxAge, CHAT_IDLE_MS);
  });

  it("SR-1: the demo user is read from the chat cookie only", () => {
    const req = fakeReq(`other=1; ${CHAT_COOKIE}=abc%3D; x=2`);
    assert.equal(readCookie(req, CHAT_COOKIE), "abc=");
    assert.equal(readCookie(fakeReq(), CHAT_COOKIE), undefined);
  });
});

describe("route guards", () => {
  it("SR-8: Chat Admin routes refuse a non-admin CB login with 403", async () => {
    backend().intercept({ path: `${prefix}/rbac/me`, method: "GET" }).reply(200, { username: "op", role: "consumer" });
    const res = fakeRes();
    let nextCalled = false;
    await requireCbAdmin(fakeReq(cbCookie()), res, () => (nextCalled = true));
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  });

  it("SR-8: Chat Admin routes let a CB admin through", async () => {
    backend().intercept({ path: `${prefix}/rbac/me`, method: "GET" }).reply(200, { username: "boss", role: "admin" });
    const res = fakeRes();
    let nextCalled = false;
    await requireCbAdmin(fakeReq(cbCookie()), res, () => (nextCalled = true));
    assert.equal(nextCalled, true);
    assert.equal(res.locals.cb.role, "admin");
  });

  it("KA-1: no demo user signed in → 403 CHAT_SIGNED_OUT (never 401, which would log the operator out)", async () => {
    backend().intercept({ path: `${prefix}/rbac/me`, method: "GET" }).reply(200, { username: "op", role: "engineer" });
    const res = fakeRes();
    await requireChatUser(fakeReq(cbCookie()), res, () => assert.fail("must not continue"));
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "CHAT_SIGNED_OUT");
  });
});

describe("consumer tokens and secured search", () => {
  beforeEach(() => forgetRoleToken("role-1"));

  it("SR-3: a rejected role password is reported as 400, never 401", async () => {
    backend().intercept({ path: `${prefix}/rbac/token`, method: "POST" }).reply(401, { detail: "Incorrect username or password" });
    await assert.rejects(exchangeToken("Adjudicator", "wrong"), (e: KbError) => {
      assert.equal(e.status, 400);
      assert.match(e.message, /Role sign-in failed: Incorrect username or password/);
      return true;
    });
  });

  it("SR-6: the token is fetched once and reused from server memory", async () => {
    backend()
      .intercept({ path: `${prefix}/rbac/token`, method: "POST" })
      .reply(200, { access_token: "tok-A", expires_in: 3600 })
      .times(1);
    const role = { id: "role-1", cbUsername: "Adjudicator", passwordEnc: encryptSecret("pw-123456789") };
    assert.equal(await getRoleToken(role), "tok-A");
    assert.equal(await getRoleToken(role), "tok-A", "second call must not hit the backend");
  });

  it("SR-6: concurrent requests share one token call", async () => {
    backend()
      .intercept({ path: `${prefix}/rbac/token`, method: "POST" })
      .reply(200, { access_token: "tok-B", expires_in: 3600 })
      .times(1);
    const role = { id: "role-1", cbUsername: "Adjudicator", passwordEnc: encryptSecret("pw-123456789") };
    assert.deepEqual(await Promise.all([getRoleToken(role), getRoleToken(role)]), ["tok-B", "tok-B"]);
  });

  it("SR-6: a token about to expire (under 5 minutes) is renewed", async () => {
    backend().intercept({ path: `${prefix}/rbac/token`, method: "POST" }).reply(200, { access_token: "short", expires_in: 120 });
    backend().intercept({ path: `${prefix}/rbac/token`, method: "POST" }).reply(200, { access_token: "fresh", expires_in: 3600 });
    const role = { id: "role-1", cbUsername: "Adjudicator", passwordEnc: encryptSecret("pw-123456789") };
    assert.equal(await getRoleToken(role), "short");
    assert.equal(await getRoleToken(role), "fresh");
  });

  it("SR-3: search uses the role's bearer token and never forwards the operator's CB cookie", async () => {
    let seen: Record<string, string> = {};
    backend()
      .intercept({ path: `${prefix}/api/claims/search`, method: "POST" })
      .reply((opts) => {
        seen = Object.fromEntries(
          Object.entries(opts.headers as Record<string, string>).map(([k, v]) => [k.toLowerCase(), String(v)]),
        );
        return { statusCode: 200, data: { status: "ok", results: [] } };
      });
    const res = await runWithRequestContext({ cookie: "cb_session=operator-admin" }, () =>
      searchWithToken("/api/claims/search", "consumer-token", { search_term: "q", user_context: ["public:all"] }),
    );
    assert.equal(res.ok, true);
    assert.equal(seen.authorization, "Bearer consumer-token");
    assert.equal(seen.cookie, undefined, "the admin CB cookie would bypass document security (F5)");
  });

  it("SR-8: admin checks forward the operator's CB cookie to /rbac/me", async () => {
    let seenCookie: string | undefined;
    backend()
      .intercept({ path: `${prefix}/rbac/me`, method: "GET" })
      .reply((opts) => {
        const h = opts.headers as Record<string, string>;
        seenCookie = h.cookie ?? h.Cookie;
        return { statusCode: 200, data: { username: "boss", role: "admin" } };
      });
    const cookie = cbCookie();
    await runWithRequestContext({ cookie }, () => requireCbAdmin(fakeReq(cookie), fakeRes(), () => {}));
    assert.equal(seenCookie, cookie);
  });
});
