import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/**
 * Connection to the chat database — a SEPARATE database from DATABASE_URL.
 * Tables come from migrations/chat/001_chat_module.sql (scripts/chat-db-setup.mjs).
 *
 * Created lazily so a host without CHAT_DATABASE_URL still starts; the chat
 * routes then answer 503 with a clear message instead of crashing the server.
 */
let client: ReturnType<typeof postgres> | null = null;
let database: ReturnType<typeof drizzle> | null = null;

export class ChatNotConfiguredError extends Error {
  constructor(what: string) {
    super(`Chat module is not configured: ${what} is missing on the server`);
  }
}

export function chatDb() {
  if (database) return database;
  const url = process.env.CHAT_DATABASE_URL;
  if (!url) throw new ChatNotConfiguredError("CHAT_DATABASE_URL");
  client = postgres(url, { max: 10, onnotice: () => {} });
  database = drizzle(client);
  return database;
}
