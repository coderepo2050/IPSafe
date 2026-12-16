import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("index.ts loads .env before any other module", () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, "index.ts"), "utf8");
  const firstImport = source.match(/^import\s.*$/m)?.[0].trim();
  assert.equal(firstImport, 'import "./loadEnv";');
});
