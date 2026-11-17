-- Application Access Profiles (2026-09-24).
--
-- Business asked for the platform terms ("Consumer", the account name
-- "Adjudicator") to disappear from the chat screens. A linked account now
-- carries its own business name, description, industry and function, and chat
-- history remembers WHICH profile served it (by id) so renaming a profile also
-- corrects old conversations.
--
-- Idempotent: safe to run more than once. Run with `node scripts/chat-db-setup.mjs`.

ALTER TABLE chat_consumer_roles ADD COLUMN IF NOT EXISTS display_name       varchar(255);
ALTER TABLE chat_consumer_roles ADD COLUMN IF NOT EXISTS description        text;
ALTER TABLE chat_consumer_roles ADD COLUMN IF NOT EXISTS industry           varchar(100);
ALTER TABLE chat_consumer_roles ADD COLUMN IF NOT EXISTS business_function  varchar(100);

-- Existing rows keep working: the account name becomes the initial business name.
UPDATE chat_consumer_roles SET display_name = cb_username WHERE display_name IS NULL;

-- History resolves the profile's CURRENT business name; role_username stays as
-- a fallback for conversations saved before this change.
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS role_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chat_sessions_role_id_fkey'
  ) THEN
    ALTER TABLE chat_sessions
      ADD CONSTRAINT chat_sessions_role_id_fkey
      FOREIGN KEY (role_id) REFERENCES chat_consumer_roles(id) ON DELETE SET NULL;
  END IF;
END $$;
