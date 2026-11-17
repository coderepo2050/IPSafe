/**
 * Unit tests — Knowledge Assistant rules (Chat V1).
 * Run: npm run test:chat
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FAIL_WINDOW_MS,
  LOCK_MS,
  MAX_ALLOWED_ENTRIES,
  MAX_FAILED,
  MIN_PASSWORD,
  SESSION_ID_PATTERN,
  USERNAME_PATTERN,
  allowedApisFromRoles,
  buildUserContext,
  canOpenDocument,
  documentIdentifiers,
  isTestAccount,
  lockMinutesLeft,
  mergeAllowedPaths,
  passwordProblem,
  registerFailedLogin,
  stripScreenFlags,
} from "./chatRules";

const MIN = 60_000;

describe("Chat Admin — access profiles", () => {
  it("AR-3: backend test accounts are hidden by default", () => {
    assert.equal(isTestAccount("vf_consumer_01"), true);
    assert.equal(isTestAccount("cc_chat_acl_probe_0922b"), true);
    assert.equal(isTestAccount("VF_Upper"), true);
    assert.equal(isTestAccount("Adjudicator"), false);
    assert.equal(isTestAccount("my_vf_user"), false);
  });
});

describe("Chat Admin — demo users", () => {
  it("AU-2: password needs at least 12 characters", () => {
    assert.equal(MIN_PASSWORD, 12);
    assert.equal(passwordProblem("a".repeat(12)), null);
    assert.match(passwordProblem("a".repeat(11)) ?? "", /at least 12/);
    assert.match(passwordProblem(undefined) ?? "", /at least 12/);
    assert.match(passwordProblem(123456789012) ?? "", /at least 12/);
  });

  it("AU-2: usernames are lower-case, 2–100 characters", () => {
    assert.equal(USERNAME_PATTERN.test("jane.doe"), true);
    assert.equal(USERNAME_PATTERN.test("j1"), true);
    assert.equal(USERNAME_PATTERN.test("Jane"), false);
    assert.equal(USERNAME_PATTERN.test("j"), false);
    assert.equal(USERNAME_PATTERN.test("-jane"), false);
    assert.equal(USERNAME_PATTERN.test("a".repeat(101)), false);
  });
});

describe("sign-in lockout", () => {
  const t0 = Date.UTC(2026, 8, 25, 10, 0, 0);

  it("SR-11: 5 wrong passwords inside 15 minutes lock the user for 15 minutes", () => {
    assert.equal(MAX_FAILED, 5);
    let state = { failedLogins: 0, lastFailedAt: null as Date | null };
    for (let i = 1; i <= 4; i++) {
      const next = registerFailedLogin(state, t0 + i * MIN);
      assert.equal(next.locked, false, `attempt ${i}`);
      assert.equal(next.failedLogins, i);
      state = next;
    }
    const fifth = registerFailedLogin(state, t0 + 5 * MIN);
    assert.equal(fifth.locked, true);
    assert.equal(fifth.lockedUntil?.getTime(), t0 + 5 * MIN + LOCK_MS);
    assert.equal(fifth.failedLogins, 0, "the count restarts after a lock");
  });

  it("SR-11: failures older than the window start the count again", () => {
    const old = { failedLogins: 4, lastFailedAt: new Date(t0) };
    const next = registerFailedLogin(old, t0 + FAIL_WINDOW_MS + 1);
    assert.equal(next.failedLogins, 1);
    assert.equal(next.locked, false);
  });

  it("SR-11: minutes left on a lock, rounded up; null once it has passed", () => {
    const until = new Date(t0 + LOCK_MS);
    assert.equal(lockMinutesLeft(until, t0), 15);
    assert.equal(lockMinutesLeft(until, t0 + 14 * MIN + 1), 1);
    assert.equal(lockMinutesLeft(until, t0 + LOCK_MS), null);
    assert.equal(lockMinutesLeft(null, t0), null);
  });
});

describe("secured search", () => {
  it("SR-2: user_context comes from the stored groups, cleaned", () => {
    assert.deepEqual(buildUserContext([" claims:group:finance ", "claims:group:finance", ""]), {
      userContext: ["claims:group:finance"],
      publicOnly: false,
    });
  });

  it("KA-9: a user with no groups searches public documents only", () => {
    assert.deepEqual(buildUserContext([]), { userContext: ["public:all"], publicOnly: true });
    assert.deepEqual(buildUserContext(null), { userContext: ["public:all"], publicOnly: true });
  });

  it("KA-6: Knowledge Bases = union of the roles' APIs ∩ active APIs; first role wins", () => {
    const roleA = { id: "A", apiSnapshot: [{ name: "claims", secured: true }, { name: "retired_api", secured: false }] };
    const roleB = { id: "B", apiSnapshot: [{ name: "claims", secured: false }, { name: "policies", secured: false }] };
    const active = new Set(["claims", "policies"]);
    const out = allowedApisFromRoles([roleA, roleB], active);
    assert.deepEqual([...out.keys()], ["claims", "policies"]);
    assert.equal(out.get("claims")?.role.id, "A");
    assert.equal(out.get("claims")?.secured, true, "KA-7: the secured flag comes from the serving role");
    assert.equal(out.has("retired_api"), false, "inactive APIs are never offered");
  });

  it("KA-8: no roles or no snapshot → no Knowledge Bases", () => {
    assert.equal(allowedApisFromRoles([], new Set(["claims"])).size, 0);
    assert.equal(allowedApisFromRoles([{ apiSnapshot: null }], new Set(["claims"])).size, 0);
  });
});

describe("opening source documents", () => {
  const results = [
    {
      chunk_id: "c-1",
      document_metadata: { doc_id: 42, file_name: "reports/Q3 claims.pdf" },
      metadata: { metadata_json: JSON.stringify({ stored_path: "/share/claims/Q3 claims.pdf" }) },
    },
  ];

  it("SR-10: collects every identifier the browser may ask for", () => {
    const ids = documentIdentifiers(results);
    for (const expected of ["id:42", "id:c-1", "name:reports/Q3 claims.pdf", "name:Q3 claims.pdf", "path:/share/claims/Q3 claims.pdf"]) {
      assert.ok(ids.includes(expected), expected);
    }
    assert.deepEqual(documentIdentifiers([null, "x", {}]), []);
  });

  it("SR-10: allows a document this sign-in received", () => {
    const allowed = documentIdentifiers(results);
    assert.equal(canOpenDocument(allowed, { folderId: "42" }), true);
    assert.equal(canOpenDocument(allowed, { fileName: "Q3 claims.pdf" }), true);
    assert.equal(
      canOpenDocument(allowed, { fileName: "Q3 claims.pdf", filePath: "/share/claims/Q3 claims.pdf" }),
      true,
    );
  });

  it("SR-10: refuses anything else", () => {
    const allowed = documentIdentifiers(results);
    assert.equal(canOpenDocument(allowed, { folderId: "43" }), false);
    assert.equal(canOpenDocument(allowed, { fileName: "salaries.xlsx" }), false);
    assert.equal(canOpenDocument(allowed, { fileName: "Q3 claims.pdf", filePath: "/share/hr/other.pdf" }), false);
    assert.equal(canOpenDocument(allowed, {}), false);
    assert.equal(canOpenDocument(null, { folderId: "42" }), false);
  });

  it("SR-10: the remembered list keeps the newest entries, capped", () => {
    assert.deepEqual(mergeAllowedPaths(["id:1", "id:2"], ["id:2", "id:3"]), ["id:1", "id:2", "id:3"]);
    const many = Array.from({ length: MAX_ALLOWED_ENTRIES }, (_, i) => `id:${i}`);
    const merged = mergeAllowedPaths(many, ["id:new"]);
    assert.equal(merged.length, MAX_ALLOWED_ENTRIES);
    assert.equal(merged.at(-1), "id:new");
    assert.equal(merged.includes("id:0"), false, "the oldest entry is dropped");
  });
});

describe("history", () => {
  it("KA-10: saved history drops screen-only flags and never stores principals", () => {
    const [saved] = stripScreenFlags([
      {
        id: "m1",
        content: "answer",
        isSearching: true,
        isRefining: false,
        isStreaming: true,
        rawResponse: { status: 200, requestBody: { search_term: "q", user_context: ["claims:group:finance"] } },
      },
    ]) as Record<string, any>[];
    assert.equal("isSearching" in saved, false);
    assert.equal("isStreaming" in saved, false);
    assert.equal(saved.content, "answer");
    assert.deepEqual(saved.rawResponse.requestBody, { search_term: "q" });
  });

  it("SR-9: session ids are short and URL-safe", () => {
    assert.equal(SESSION_ID_PATTERN.test("sess_2026-09-25_abc"), true);
    assert.equal(SESSION_ID_PATTERN.test("../etc/passwd"), false);
    assert.equal(SESSION_ID_PATTERN.test("x".repeat(65)), false);
  });
});
