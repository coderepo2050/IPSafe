-- Knowledge Assistant v1 — chat module tables.
-- Spec: FixSummary/ChatApplication/CHAT_V1_REQUIREMENTS.md, section 9.
--
-- Idempotent: safe to run more than once. Run with `node scripts/chat-db-setup.mjs`
-- (creates the database named in CHAT_DATABASE_URL if missing, then runs this file).
-- Do NOT use `npm run db:push` for these tables — it diffs the whole main schema.

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid() on Postgres < 13

-- 9.1 Demo users, created by the Chat Admin
CREATE TABLE IF NOT EXISTS chat_users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username        varchar(100) NOT NULL UNIQUE,
  display_name    varchar(255) NOT NULL,
  email           varchar(255),
  password_hash   text NOT NULL,
  security_groups text[] NOT NULL DEFAULT '{}',
  is_active       boolean NOT NULL DEFAULT true,
  failed_logins   integer NOT NULL DEFAULT 0,
  last_failed_at  timestamptz,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_by      varchar(255),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_users_username_lower CHECK (username = lower(username))
);

-- 9.2 Linked CB Consumer accounts ("Consumer Access Roles")
CREATE TABLE IF NOT EXISTS chat_consumer_roles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cb_user_id        uuid NOT NULL UNIQUE,
  cb_username       varchar(255) NOT NULL,
  password_enc      text NOT NULL,
  api_snapshot      jsonb NOT NULL DEFAULT '[]'::jsonb,
  apis_refreshed_at timestamptz,
  last_token_ok_at  timestamptz,
  last_error        text,
  created_by        varchar(255),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- 9.3 User ↔ role links; position decides which role serves an API
CREATE TABLE IF NOT EXISTS chat_user_roles (
  user_id  uuid NOT NULL REFERENCES chat_users(id) ON DELETE CASCADE,
  role_id  uuid NOT NULL REFERENCES chat_consumer_roles(id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS chat_user_roles_role_idx ON chat_user_roles(role_id);

-- 9.4 Chat history, one row per conversation
CREATE TABLE IF NOT EXISTS chat_sessions (
  id              varchar(64) PRIMARY KEY,
  chat_user_id    uuid NOT NULL REFERENCES chat_users(id) ON DELETE CASCADE,
  title           varchar(255) NOT NULL DEFAULT 'New Chat',
  search_api_name varchar(255),
  role_username   varchar(255),
  model           varchar(255),
  messages        jsonb NOT NULL DEFAULT '[]'::jsonb,
  message_count   integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_sessions_user_idx ON chat_sessions(chat_user_id, updated_at DESC);

-- 9.5 Demo-user sign-ins (the chat cookie, stored hashed)
CREATE TABLE IF NOT EXISTS chat_logins (
  token_hash    text PRIMARY KEY,
  chat_user_id  uuid NOT NULL REFERENCES chat_users(id) ON DELETE CASCADE,
  cb_username   varchar(255),
  allowed_paths jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_logins_user_idx ON chat_logins(chat_user_id);

-- 9.6 Chat settings (replaces data/chat-ck-config.json)
CREATE TABLE IF NOT EXISTS chat_settings (
  key        varchar(100) PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by varchar(255),
  updated_at timestamptz NOT NULL DEFAULT now()
);
