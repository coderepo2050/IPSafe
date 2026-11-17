/**
 * Unit tests — chat secrets (Chat V1: SR-4, SR-5, SR-7).
 * Run: npm run test:chat
 */
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, hashPassword, newSessionToken, sha256, verifyPassword } from "./crypto";
import { ChatNotConfiguredError } from "./db";

describe("demo-user passwords (SR-4)", () => {
  it("SR-4: scrypt hash with a per-user salt; the password is not in the hash", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    assert.match(a, /^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    assert.notEqual(a, b, "same password, different salt → different hash");
    assert.equal(a.includes("correct horse"), false);
  });

  it("SR-4: verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("correct horse battery");
    assert.equal(await verifyPassword("correct horse battery", stored), true);
    assert.equal(await verifyPassword("correct horse batterY", stored), false);
  });

  it("SR-4: a malformed or foreign hash never verifies", async () => {
    assert.equal(await verifyPassword("x", ""), false);
    assert.equal(await verifyPassword("x", "bcrypt$abc$def"), false);
  });
});

describe("role passwords (SR-5)", () => {
  const saved = process.env.CHAT_SECRET_KEY;
  beforeEach(() => {
    process.env.CHAT_SECRET_KEY = randomBytes(32).toString("base64");
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.CHAT_SECRET_KEY;
    else process.env.CHAT_SECRET_KEY = saved;
  });

  it("SR-5: AES-256-GCM round trip; the stored text never contains the password", () => {
    const enc = encryptSecret("Consumer-Pa55word!");
    assert.equal(enc.split(".").length, 3, "iv.tag.ciphertext");
    assert.equal(enc.includes("Consumer-Pa55word"), false);
    assert.equal(decryptSecret(enc), "Consumer-Pa55word!");
  });

  it("SR-5: a fresh IV every time", () => {
    assert.notEqual(encryptSecret("same"), encryptSecret("same"));
  });

  it("SR-5: tampering is detected", () => {
    const [iv, tag, ct] = encryptSecret("secret").split(".");
    const flipped = Buffer.from(ct, "base64");
    flipped[0] ^= 0xff;
    assert.throws(() => decryptSecret([iv, tag, flipped.toString("base64")].join(".")));
  });

  it("SR-5: a different key cannot decrypt", () => {
    const enc = encryptSecret("secret");
    process.env.CHAT_SECRET_KEY = randomBytes(32).toString("base64");
    assert.throws(() => decryptSecret(enc));
  });

  it("SR-5: a missing or wrong-size key is a clear configuration error", () => {
    delete process.env.CHAT_SECRET_KEY;
    assert.throws(() => encryptSecret("x"), ChatNotConfiguredError);
    process.env.CHAT_SECRET_KEY = randomBytes(16).toString("base64");
    assert.throws(() => encryptSecret("x"), /32 bytes/);
  });
});

describe("chat cookie tokens (SR-7)", () => {
  it("SR-7: 32 random bytes, URL-safe", () => {
    const t = newSessionToken();
    assert.equal(Buffer.from(t, "base64url").length, 32);
    assert.match(t, /^[A-Za-z0-9_-]+$/);
    assert.notEqual(newSessionToken(), t);
  });

  it("SR-7: stored hashed (SHA-256 hex), never as the token itself", () => {
    const t = newSessionToken();
    const h = sha256(t);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.notEqual(h, t);
    assert.equal(sha256(t), h, "deterministic, so the cookie can be looked up");
  });
});
