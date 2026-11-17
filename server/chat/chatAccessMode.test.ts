/**
 * Unit tests — basic Knowledge Assistant vs. demo-user access (CHAT_ACCESS_MODE).
 * The backend is replaced by undici's MockAgent; nothing leaves the process.
 * Run: npm run test:chat
 */
import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher, type Dispatcher } from "undici";
import { EXTERNAL_API_BASE_URL } from "../config";
import { runWithRequestContext } from "../requestContext";
import { chatAccessMode, isBasicAccess, requireChatAccess } from "./chatAuth";
import { searchWithCookie } from "./kbClient";
import {
  BASIC_SESSION_PREFIX,
  SESSION_ID_PATTERN,
  basicOwnerPrefix,
  basicSessionKey,
  parseChatAccessMode,
} from "./chatRules";

const base = new URL(EXTERNAL_API_BASE_URL);
const prefix = base.pathname.replace(/\/$/, "");
let agent: MockAgent;
let previous: Dispatcher;
const backend = () => agent.get(base.origin);
const savedMode = process.env.CHAT_ACCESS_MODE;

before(() => {
  previous = getGlobalDispatcher();
  agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.CHAT_ACCESS_MODE;
  else process.env.CHAT_ACCESS_MODE = savedMode;
});
after(async () => {
  setGlobalDispatcher(previous);
  await agent.close();
});

function fakeRes() {
  const res: any = { statusCode: 200, body: undefined, locals: {} };
  res.status = (c: number) => ((res.statusCode = c), res);
  res.json = (b: unknown) => ((res.body = b), res);
  res.cookie = () => res;
  res.clearCookie = () => res;
  return res;
}
const fakeReq = (cookie?: string) => ({ headers: cookie ? { cookie } : {}, secure: false }) as any;
let uniq = 0;
const cbCookie = () => `cb_session=mode-${Date.now()}-${uniq++}`;

describe("CHAT_ACCESS_MODE", () => {
  it("unset, empty or 'basic' (any case) opens the basic Knowledge Assistant", () => {
    for (const v of [undefined, "", "  ", "basic", "BASIC", " Basic "]) assert.equal(parseChatAccessMode(v), "basic", String(v));
  });

  it("'secured' — and any unrecognised value — fails closed to demo-user access", () => {
    for (const v of ["secured", "SECURED", "secure", "on", "true", "basic2"]) assert.equal(parseChatAccessMode(v), "secured", v);
  });

  it("is read from the environment on each call", () => {
    delete process.env.CHAT_ACCESS_MODE;
    assert.equal(chatAccessMode(), "basic");
    process.env.CHAT_ACCESS_MODE = "secured";
    assert.equal(chatAccessMode(), "secured");
  });
});

describe("requireChatAccess", () => {
  it("basic: a CB login is enough — no demo user, no chat cookie", async () => {
    process.env.CHAT_ACCESS_MODE = "basic";
    backend().intercept({ path: `${prefix}/rbac/me`, method: "GET" }).reply(200, { username: "op", role: "engineer" });
    const res = fakeRes();
    let nextCalled = false;
    await requireChatAccess(fakeReq(cbCookie()), res, () => (nextCalled = true));
    assert.equal(nextCalled, true);
    assert.equal(res.locals.cb.username, "op");
    assert.equal(isBasicAccess(res), true);
  });

  it("basic: still needs a CB login", async () => {
    process.env.CHAT_ACCESS_MODE = "basic";
    const res = fakeRes();
    await requireChatAccess(fakeReq(), res, () => assert.fail("must not continue"));
    assert.equal(res.statusCode, 401);
  });

  it("secured: behaves exactly like requireChatUser (403 CHAT_SIGNED_OUT without a demo user)", async () => {
    process.env.CHAT_ACCESS_MODE = "secured";
    backend().intercept({ path: `${prefix}/rbac/me`, method: "GET" }).reply(200, { username: "op", role: "engineer" });
    const res = fakeRes();
    await requireChatAccess(fakeReq(cbCookie()), res, () => assert.fail("must not continue"));
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "CHAT_SIGNED_OUT");
    assert.equal(isBasicAccess(res), false);
  });
});

describe("basic search", () => {
  it("searches under the operator's CB cookie, with no bearer token and no user_context", async () => {
    let seen: Record<string, string> = {};
    let sentBody: any;
    backend()
      .intercept({ path: `${prefix}/api/claims/search`, method: "POST" })
      .reply((opts) => {
        seen = opts.headers as Record<string, string>;
        sentBody = JSON.parse(String(opts.body));
        return { statusCode: 200, data: { results: [] } };
      });
    const res = await runWithRequestContext({ cookie: "cb_session=operator" }, () =>
      searchWithCookie("/api/claims/search", { search_term: "q" }),
    );
    assert.equal(res.ok, true);
    assert.equal(seen.cookie ?? seen.Cookie, "cb_session=operator");
    assert.equal(seen.authorization ?? seen.Authorization, undefined);
    assert.deepEqual(sentBody, { search_term: "q" });
  });
});

describe("basic history keys", () => {
  it("fit chat_settings.key (varchar 100) with the longest session id", () => {
    const longest = "s".repeat(64);
    assert.ok(SESSION_ID_PATTERN.test(longest));
    assert.ok(basicSessionKey("a.very.long.operator@example.com".repeat(5), longest).length <= 100);
  });

  it("are per CB user and never collide with model_config / security_groups", () => {
    const a = basicSessionKey("alice", "session-1");
    const b = basicSessionKey("bob", "session-1");
    assert.notEqual(a, b);
    assert.ok(a.startsWith(basicOwnerPrefix("alice")));
    assert.ok(!b.startsWith(basicOwnerPrefix("alice")));
    assert.ok(a.startsWith(BASIC_SESSION_PREFIX));
    for (const k of ["model_config", "security_groups"]) assert.ok(!k.startsWith(BASIC_SESSION_PREFIX));
  });

  it("owner prefix is hex only, so the LIKE pattern has no wildcards", () => {
    assert.match(basicOwnerPrefix("o_p%er"), /^ka:[0-9a-f]{32}:$/);
  });
});
