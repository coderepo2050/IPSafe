/**
 * Unit tests: SAST mitigation helpers (SAST-FE-06, -15, -18).
 * Tracker: SAST_CVE_Mitigation_Tracker.xlsx
 * Run: npm run test:security
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { NextFunction, Request, Response } from "express";
import express from "express";
import { createCsrfHeaderCheck, type CsrfMode } from "./csrf";
import { attachmentDisposition, createAppServer, safeFilename, serverProtocol } from "./httpSafety";
import { CSRF_HEADER, CSRF_HEADER_VALUE, isCsrfProtectedPath } from "@shared/csrf";

function run(mode: CsrfMode, req: Partial<Request>): { passed: boolean; status?: number } {
  let passed = false;
  let status: number | undefined;
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json() {
      return this;
    },
  } as unknown as Response;
  const next: NextFunction = () => {
    passed = true;
  };
  createCsrfHeaderCheck(mode)({ headers: {}, ...req } as Request, res, next);
  return { passed, status };
}

const cookie = { cookie: "session=abc" };

describe("CSRF custom header (SAST-FE-18)", () => {
  it("blocks a cookie-authenticated POST to /api without the header", () => {
    assert.deepEqual(run("enforce", { method: "POST", path: "/api/pipelines", headers: cookie }), {
      passed: false,
      status: 403,
    });
  });

  it("blocks the same on /backend and the guarded BFF prefixes", () => {
    for (const path of ["/backend/rbac/logout", "/evaluation/run", "/profiles/x"]) {
      assert.equal(run("enforce", { method: "DELETE", path, headers: cookie }).status, 403, path);
    }
  });

  it("passes when the SPA header is present", () => {
    const headers = { ...cookie, [CSRF_HEADER.toLowerCase()]: CSRF_HEADER_VALUE };
    assert.equal(run("enforce", { method: "PUT", path: "/api/x", headers }).passed, true);
  });

  it("rejects a wrong header value", () => {
    const headers = { ...cookie, [CSRF_HEADER.toLowerCase()]: "fetch" };
    assert.equal(run("enforce", { method: "POST", path: "/api/x", headers }).status, 403);
  });

  it("does not apply to safe methods, cookieless calls or non-API paths", () => {
    assert.equal(run("enforce", { method: "GET", path: "/api/x", headers: cookie }).passed, true);
    assert.equal(run("enforce", { method: "POST", path: "/api/x", headers: {} }).passed, true);
    assert.equal(run("enforce", { method: "POST", path: "/assets/x.js", headers: cookie }).passed, true);
  });

  it("report and off modes let the request through", () => {
    assert.equal(run("report", { method: "POST", path: "/api/x", headers: cookie }).passed, true);
    assert.equal(run("off", { method: "POST", path: "/api/x", headers: cookie }).passed, true);
  });

  it("the shared path rule matches the client and server", () => {
    assert.equal(isCsrfProtectedPath("/api"), true);
    assert.equal(isCsrfProtectedPath("/apiary"), false);
    assert.equal(isCsrfProtectedPath("/backend/rbac/login"), true);
    assert.equal(isCsrfProtectedPath("/login"), false);
  });
});

describe("Content-Disposition (SAST-FE-15)", () => {
  it("keeps a normal backend filename", () => {
    assert.equal(
      attachmentDisposition('attachment; filename="search-standalone-front-3.zip"', "front"),
      'attachment; filename="search-standalone-front-3.zip"',
    );
  });

  it("never passes header-breaking characters through", () => {
    const value = attachmentDisposition('attachment; filename="a\r\nSet-Cookie: x=1.zip"', "api");
    assert.equal(/[\r\n"]/.test(value.slice('attachment; filename="'.length, -1)), false);
    assert.match(value, /^attachment; filename="[A-Za-z0-9._-]+"$/);
  });

  it("decodes RFC 5987 names and strips paths and leading dots", () => {
    assert.equal(attachmentDisposition("attachment; filename*=UTF-8''..%2F..%2Fetc%2Fpasswd", "x"), 'attachment; filename="passwd"');
    assert.equal(safeFilename("..\\..\\win.ini"), "win.ini");
    assert.equal(safeFilename("...."), "download");
  });

  it("falls back to <name>.zip with a sanitised name", () => {
    assert.equal(attachmentDisposition(null, "my api/v1"), 'attachment; filename="v1.zip"');
    assert.equal(attachmentDisposition(null, "Claims API"), 'attachment; filename="Claims_API.zip"');
  });
});

describe("HTTP(S) server (SAST-FE-06)", () => {
  it("plain HTTP when no TLS files are configured", () => {
    const server = createAppServer(express(), {});
    assert.ok(server instanceof http.Server);
    assert.equal(serverProtocol(server), "http");
  });

  it("refuses half a TLS configuration", () => {
    assert.throws(() => createAppServer(express(), { certPath: "cert.pem" }), /TLS_CERT_PATH and TLS_KEY_PATH/);
  });
});
