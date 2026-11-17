#!/usr/bin/env node
/**
 * Sample demo users for testing the Knowledge Assistant (idempotent).
 *
 *   CHAT_DEMO_PASSWORD=<12+ chars> node scripts/chat-seed-demo.mjs   add / refresh the sample users
 *   node scripts/chat-seed-demo.mjs --remove   delete them again
 *
 * Needs the role `Adjudicator` to be linked first (Chat Admin › Roles › Add role),
 * granted `docsec_e2e`. Groups match the sample documents on docsec_e2e:
 *   claim_form.pdf         north-adjusters, legal
 *   hospital_invoice.pdf   north-adjusters, finance
 *   discharge_summary.pdf  north-adjusters, medical-review
 *   settlement_letter.pdf  public
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, scryptSync } from "node:crypto";
import dotenv from "dotenv";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });

// SAST-FE-03 (CWE-259 / CWE-532): no hardcoded password, and the value is never printed.
// Demo data must never reach a deployed environment.
const DEPLOYED_ENVS = ["development", "qa", "uat", "production"];
if (process.env.NODE_ENV === "production" || DEPLOYED_ENVS.includes((process.env.APP_ENV ?? "").trim().toLowerCase())) {
  console.error("Refusing to run: chat-seed-demo is for local machines only (NODE_ENV/APP_ENV is a deployed environment).");
  process.exit(1);
}
const REMOVE = process.argv.includes("--remove");
// Shared by all sample users. Supplied at run time: CHAT_DEMO_PASSWORD=<at least 12 characters>.
const PASSWORD = process.env.CHAT_DEMO_PASSWORD ?? "";
if (!REMOVE && PASSWORD.length < 12) {
  console.error("Set CHAT_DEMO_PASSWORD (at least 12 characters) to the password the sample users should get.");
  process.exit(1);
}
const ROLE = "Adjudicator";

const USERS = [
  { username: "ravi.k", displayName: "Ravi K (Finance)", groups: ["claims:group:finance"], role: true },
  { username: "meera.s", displayName: "Meera S (Legal)", groups: ["claims:group:legal"], role: true },
  { username: "arjun.p", displayName: "Arjun P (North adjusters)", groups: ["claims:group:north-adjusters"], role: true },
  { username: "guest.user", displayName: "Guest (public only)", groups: [], role: true },
  { username: "nora.norole", displayName: "Nora (no role)", groups: ["claims:group:finance"], role: false },
];

// Security Groups catalog (chat_settings.security_groups) — the pick list in Chat Admin.
const GROUPS = [
  { principal: "claims:group:finance", label: "Finance team" },
  { principal: "claims:group:legal", label: "Legal team" },
  { principal: "claims:group:medical-review", label: "Medical review" },
  { principal: "claims:group:north-adjusters", label: "North region adjusters" },
  { principal: "public:all", label: "Public documents only" },
];

// Same format as server/chat/crypto.ts → hashPassword
function hashPassword(pw) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${scryptSync(pw, salt, 64).toString("base64")}`;
}

const url = process.env.CHAT_DATABASE_URL;
if (!url) {
  console.error("CHAT_DATABASE_URL is not set");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });

try {
  const names = USERS.map((u) => u.username);
  if (REMOVE) {
    const r = await sql`DELETE FROM chat_users WHERE username IN ${sql(names)}`;
    console.log(`Removed ${r.count} sample user(s)`);
  } else {
    const [role] = await sql`SELECT id FROM chat_consumer_roles WHERE cb_username = ${ROLE}`;
    if (!role) console.warn(`Role ${ROLE} is not linked yet — users are created without a role.`);
    for (const u of USERS) {
      const [row] = await sql`
        INSERT INTO chat_users (username, display_name, password_hash, security_groups, created_by)
        VALUES (${u.username}, ${u.displayName}, ${hashPassword(PASSWORD)}, ${u.groups}, 'chat-seed-demo')
        ON CONFLICT (username) DO UPDATE
          SET display_name = EXCLUDED.display_name, password_hash = EXCLUDED.password_hash,
              security_groups = EXCLUDED.security_groups, is_active = true,
              failed_logins = 0, locked_until = NULL, updated_at = now()
        RETURNING id`;
      await sql`DELETE FROM chat_user_roles WHERE user_id = ${row.id}`;
      if (u.role && role) {
        await sql`INSERT INTO chat_user_roles (user_id, role_id, position) VALUES (${row.id}, ${role.id}, 0)`;
      }
      console.log(`  ${u.username.padEnd(12)} groups=[${u.groups.join(", ")}] role=${u.role && role ? ROLE : "none"}`);
    }
    // Merge the sample groups into the catalog, keeping any the admin added.
    const [row] = await sql`SELECT value FROM chat_settings WHERE key = 'security_groups'`;
    const current = Array.isArray(row?.value) ? row.value : [];
    const merged = [...current.filter((g) => !GROUPS.some((s) => s.principal === g.principal)), ...GROUPS].sort((a, b) =>
      a.principal.localeCompare(b.principal),
    );
    await sql`
      INSERT INTO chat_settings (key, value, updated_by) VALUES ('security_groups', ${sql.json(merged)}, 'chat-seed-demo')
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
    console.log(`Security Groups catalog: ${merged.map((g) => g.principal).join(", ")}`);
    console.log("Sample users ready. They all use the password from CHAT_DEMO_PASSWORD.");
  }
} finally {
  await sql.end();
}
