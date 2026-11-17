#!/usr/bin/env node
/**
 * One-time (and idempotent) setup for the Knowledge Assistant chat database.
 *
 *   node scripts/chat-db-setup.mjs
 *
 * 1. Creates the database named in CHAT_DATABASE_URL if it does not exist
 *    (connects to the `postgres` maintenance database to do so).
 * 2. Runs migrations/chat/001_chat_module.sql (CREATE TABLE IF NOT EXISTS …).
 * 3. Seeds chat_settings.model_config from data/chat-ck-config.json if present
 *    and no setting is stored yet.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });

const url = process.env.CHAT_DATABASE_URL;
if (!url) {
  console.error("CHAT_DATABASE_URL is not set (see .env.example).");
  process.exit(1);
}

const target = new URL(url);
const dbName = decodeURIComponent(target.pathname.replace(/^\//, ""));
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error(`Refusing to create database with unusual name: "${dbName}"`);
  process.exit(1);
}

const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";

const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
try {
  const rows = await admin`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
  if (rows.length === 0) {
    await admin.unsafe(`CREATE DATABASE "${dbName}"`);
    console.log(`Created database ${dbName}`);
  } else {
    console.log(`Database ${dbName} already exists`);
  }
} finally {
  await admin.end();
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  // Every migrations/chat/*.sql in name order. They are all idempotent
  // (CREATE/ALTER … IF NOT EXISTS), so re-running is safe.
  const dir = path.join(root, "migrations", "chat");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await sql.unsafe(fs.readFileSync(path.join(dir, file), "utf8"));
    console.log(`Applied migrations/chat/${file}`);
  }

  const legacyConfig = path.join(root, "data", "chat-ck-config.json");
  if (fs.existsSync(legacyConfig)) {
    const value = JSON.parse(fs.readFileSync(legacyConfig, "utf8"));
    const res = await sql`
      INSERT INTO chat_settings (key, value, updated_by)
      VALUES ('model_config', ${sql.json(value)}, 'chat-db-setup')
      ON CONFLICT (key) DO NOTHING`;
    if (res.count > 0) console.log("Seeded chat_settings.model_config from data/chat-ck-config.json");
  }

  const tables = await sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name LIKE 'chat\\_%' ORDER BY table_name`;
  console.log("Chat tables:", tables.map((t) => t.table_name).join(", "));
} finally {
  await sql.end();
}
