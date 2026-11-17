#!/usr/bin/env node
/**
 * Ensures lucide-react is only imported from the centralized icon registry.
 * Keeps icon library swappable without adding ESLint as a dependency.
 *
 * Allowed direct lucide-react imports:
 *   - client/src/lib/icons.ts (registry)
 *   - client/src/components/ui/* (shadcn primitives — migrate gradually)
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, "../client/src");

const ALLOWED_FILES = new Set([
  path.normalize("lib/icons.ts"),
]);

const ALLOWED_PREFIXES = [
  path.normalize("components/ui/"),
];

const LUCIDE_IMPORT_RE = /from\s+["']lucide-react["']/;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "backup_import_pages") continue;
      files.push(...(await walk(full)));
    } else if (/\.(tsx?|jsx?)$/.test(entry.name) && !entry.name.endsWith(".backup")) {
      files.push(full);
    }
  }
  return files;
}

function isAllowed(relativePath) {
  const normalized = relativePath.split(path.sep).join("/");
  if (normalized === "lib/icons.ts") return true;
  return ALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix.replace(/\\/g, "/")));
}

const files = await walk(SRC_ROOT);
const violations = [];

for (const file of files) {
  const relative = path.relative(SRC_ROOT, file);
  if (isAllowed(relative)) continue;

  const content = await readFile(file, "utf8");
  if (LUCIDE_IMPORT_RE.test(content)) {
    violations.push(relative.split(path.sep).join("/"));
  }
}

if (violations.length > 0) {
  console.error("Direct lucide-react imports found outside allowed paths:\n");
  for (const v of violations.sort()) {
    console.error(`  - ${v}`);
  }
  console.error(
    "\nImport icons from '@/lib/icons' instead. See client/src/lib/icons.ts",
  );
  process.exit(1);
}

console.log("Icon import check passed.");
