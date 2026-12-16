import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { BackendPool } from "./backendPool";

const servers: http.Server[] = [];
after(() => servers.forEach((s) => s.close()));

async function backend(name: string, status = 200) {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url !== "/health") seen.push(`${req.method} ${req.url} ${body}`);
      res.statusCode = status;
      res.end(name);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  servers.push(server);
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

async function deadUrl() {
  const { url } = await backend("dead");
  await new Promise((r) => servers.pop()!.close(r));
  return url;
}

describe("BackendPool", () => {
  it("stays on the first host while it answers", async () => {
    const [a, b] = [await backend("a"), await backend("b")];
    const pool = new BackendPool([a.url, b.url]);
    for (let i = 0; i < 3; i++) assert.equal(await (await pool.fetch(`${a.url}/x`)).text(), "a");
    assert.equal(b.seen.length, 0);
  });

  it("sends a POST once to the other host when the first refuses the connection", async () => {
    const [dead, b] = [await deadUrl(), await backend("b")];
    const pool = new BackendPool([dead, b.url]);
    const res = await pool.fetch(`${dead}/jobs?q=1`, { method: "POST", body: "payload" });
    assert.equal(await res.text(), "b");
    assert.deepEqual(b.seen, ["POST /jobs?q=1 payload"]);
    assert.equal(pool.activeOrigin, b.url);
  });

  it("does not repeat a request the backend answered with an error", async () => {
    const [a, b] = [await backend("a", 500), await backend("b")];
    const pool = new BackendPool([a.url, b.url]);
    assert.equal((await pool.fetch(`${a.url}/x`, { method: "POST", body: "p" })).status, 500);
    assert.equal(b.seen.length, 0);
  });

  it("does not resend a stream, but uses the other host from then on", async () => {
    const [dead, b] = [await deadUrl(), await backend("b")];
    const pool = new BackendPool([dead, b.url]);
    const body = Readable.from(["chunk"]) as any;
    await assert.rejects(pool.fetch(`${dead}/up`, { method: "POST", body, duplex: "half" }));
    assert.equal(b.seen.length, 0);
    assert.equal(await (await pool.fetch(`${dead}/next`)).text(), "b");
  });

  it("fails when every host is down", async () => {
    const [a, b] = [await deadUrl(), await deadUrl()];
    await assert.rejects(new BackendPool([a, b]).fetch(`${a}/x`));
  });

  it("switches after two failed health checks, and not before", async () => {
    const [a, b] = [await backend("a", 503), await backend("b", 401)];
    const pool = new BackendPool([a.url, b.url]);
    await pool.probe();
    assert.equal(pool.activeOrigin, a.url);
    await pool.probe();
    assert.equal(pool.activeOrigin, b.url);
  });

  it("leaves URLs outside the pool alone", () => {
    const pool = new BackendPool(["http://h1:8000", "http://h2:8000"]);
    pool.switchFrom("http://h1:8000", "test");
    assert.equal(pool.resolve("http://h1:8000"), "http://h2:8000");
    assert.equal(pool.resolve("http://h1:8000/a?b=1"), "http://h2:8000/a?b=1");
    assert.equal(pool.resolve("http://other:8000/a"), "http://other:8000/a");
  });
});
