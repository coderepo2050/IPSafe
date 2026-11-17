import type { Role } from "@/types/auth";

// ─── Role helpers ─────────────────────────────────────────────────────────────

export function isAdmin(role?: Role): boolean {
  return role === "admin";
}

export function hasRole(role: Role | undefined, allowed?: Role[]): boolean {
  if (!allowed || allowed.length === 0) return true; // any authenticated
  if (!role) return false;
  return allowed.includes(role);
}

// ─── Navigation access matrix ───────────────────────────────────────────────
// Maps each sidebar group title (as used in AppLayout) to the roles allowed to
// see it. Role-aware nav is UX only — the backend enforces real permissions.
// (Frontend_Implementation_Prompt.md → "Navigation Access Matrix")

export const NAV_GROUP_ROLES: Record<string, Role[]> = {
  DASHBOARD: ["admin", "engineer", "consumer", "service"],
  PROFILES: ["admin", "engineer"],
  PIPELINES: ["admin", "engineer"],
  SEARCH: ["admin", "engineer", "consumer"],
  "REAL TIME GROUNDING": ["admin", "engineer"],
  CHAT: ["admin", "engineer", "consumer"],
  // Guardrails are platform-level safety controls — admin only.
  GUARDRAILS: ["admin"],
  // "System" groups platform health/connectors + user management — admin only.
  SYSTEM: ["admin"],
  // FinOps costing & rate-card management — admin only.
  FINOPS: ["admin"],
};

export function canAccessNavGroup(role: Role | undefined, title: string): boolean {
  return hasRole(role, NAV_GROUP_ROLES[title]);
}

// ─── Route access matrix ──────────────────────────────────────────────────────
// Resolves the roles allowed to access a given path. Ordered, longest-prefix
// rules so that e.g. /admin/users wins over a broader rule. A route not listed
// here is open to any authenticated user (e.g. /dashboard, /403, /quick-setup).

type RouteRule = { prefix: string; roles: Role[] };

const ROUTE_RULES: RouteRule[] = [
  // USER MANAGEMENT — admin only
  { prefix: "/admin", roles: ["admin"] },

  // SYSTEM SETTINGS — admin only
  { prefix: "/system-settings", roles: ["admin"] },

  // GUARDRAILS — admin only
  { prefix: "/guardrails", roles: ["admin"] },

  // PROFILES — admin + engineer
  { prefix: "/test-dataset", roles: ["admin", "engineer"] },
  { prefix: "/import-connectors", roles: ["admin", "engineer"] },
  { prefix: "/parsers", roles: ["admin", "engineer"] },
  { prefix: "/document-analyzer", roles: ["admin", "engineer"] },
  { prefix: "/textprocessing", roles: ["admin", "engineer"] },
  { prefix: "/chunking", roles: ["admin", "engineer"] },
  { prefix: "/classification", roles: ["admin", "engineer"] },
  { prefix: "/embedding", roles: ["admin", "engineer"] },
  { prefix: "/export", roles: ["admin", "engineer"] },

  // PIPELINES — admin + engineer
  { prefix: "/process-jobs", roles: ["admin", "engineer"] },
  { prefix: "/workflow-designer", roles: ["admin", "engineer"] },
  { prefix: "/create-pipeline", roles: ["admin", "engineer"] },
  { prefix: "/pipeline-designer", roles: ["admin", "engineer"] },
  { prefix: "/new-process-designer", roles: ["admin", "engineer"] },

  // REAL TIME GROUNDING — admin + engineer
  { prefix: "/rtg", roles: ["admin", "engineer"] },

  // SEARCH — admin + engineer + consumer
  { prefix: "/api", roles: ["admin", "engineer", "consumer"] },
  { prefix: "/create-api", roles: ["admin", "engineer", "consumer"] },
  { prefix: "/test-api", roles: ["admin", "engineer", "consumer"] },
  { prefix: "/redesign-api", roles: ["admin", "engineer", "consumer"] },
  { prefix: "/evaluation-metrics", roles: ["admin", "engineer", "consumer"] },

  // CHAT — admin + engineer + consumer
  { prefix: "/chat-with-ck", roles: ["admin", "engineer", "consumer"] },
  // Chat Admin screen — CB admin only (the server checks too).
  { prefix: "/chat-with-ck/admin", roles: ["admin"] },

  // FINOPS — admin only
  { prefix: "/costing", roles: ["admin"] },
];

/**
 * Returns the roles allowed to access `path`, or `undefined` if the route is
 * open to any authenticated user. Uses the longest matching prefix.
 */
export function allowedRolesForPath(path: string): Role[] | undefined {
  let best: RouteRule | undefined;
  for (const rule of ROUTE_RULES) {
    const matches = path === rule.prefix || path.startsWith(rule.prefix + "/");
    if (matches && (!best || rule.prefix.length > best.prefix.length)) {
      best = rule;
    }
  }
  return best?.roles;
}

// ─── Display helpers ────────────────────────────────────────────────────────

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  engineer: "Engineer",
  // Machine accounts (no UI session; they exchange credentials at /rbac/token).
  // "consumer" is the role_key of a Consumer application, not a human search user.
  consumer: "Consumer application",
  service: "Service account",
};

/** Service accounts and consumer applications: machine principals, never a UI session. */
export function isMachineRole(role?: Role): boolean {
  return role === "service" || role === "consumer";
}

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}
