import { apiRequest } from "./apiClient";
import { authLog, describeError } from "@/lib/authLog";
import type {
  ChangeOwnPasswordRequest,
  ConsentStatus,
  ConsentStatusResponse,
  ForgotPasswordRequest,
  LoginResponse,
  MeResponse,
  SecurityQuestion,
  SetSecurityQuestionsRequest,
} from "@/types/auth";

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/**
 * Every login-module call is logged here, so one place shows the whole flow in
 * order. Passwords are never passed to the logger — see `lib/authLog.ts`.
 */
async function traced<T>(
  scope: Parameters<typeof authLog.info>[0],
  label: string,
  request: string,
  run: () => Promise<T>,
  describeResult?: (result: T) => unknown,
): Promise<T> {
  const startedAt = performance.now();
  authLog.info(scope, `${label} →`, { request });
  try {
    const result = await run();
    const ms = Math.round(performance.now() - startedAt);
    authLog.info(scope, `${label} ✓`, {
      request,
      ms,
      ...(describeResult ? { result: describeResult(result) } : {}),
    });
    return result;
  } catch (err) {
    const ms = Math.round(performance.now() - startedAt);
    const info = describeError(err);
    const status = typeof info.status === "number" ? info.status : undefined;
    // 4xx here is the server answering the question correctly (bad password,
    // throttled, consent outstanding) — a warning, not a broken client.
    const level = status !== undefined && status >= 400 && status < 500 ? "warn" : "error";
    authLog[level](scope, `${label} ✗`, { request, ms, ...info });
    throw err;
  }
}

/**
 * Log in. This is the ONLY form-encoded endpoint — everything else is JSON.
 * On success the backend sets the session HttpOnly cookie via Set-Cookie.
 */
export async function login(
  username: string,
  password: string,
): Promise<LoginResponse> {
  const body = new URLSearchParams();
  body.set("username", username);
  body.set("password", password);

  return traced(
    "login",
    `sign in as "${username}"`,
    "POST /rbac/login",
    () =>
      apiRequest<LoginResponse>("/rbac/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }),
    (res) => ({ username: res.username, role: res.role }),
  );
}

/** Current identity — used for the session check on load + the identity chip. */
export async function getMe(): Promise<MeResponse> {
  return traced(
    "identity",
    "read identity",
    "GET /rbac/me",
    () => apiRequest<MeResponse>("/rbac/me", { method: "GET" }),
    // The gate flags are the single most useful line in this log.
    (me) => ({
      username: me.username,
      role: me.role,
      must_set_security_questions: me.must_set_security_questions,
      must_change_password: me.must_change_password,
      consent_required: me.consent_required,
    }),
  );
}

/** Log out. Clears the cookie server-side. Reachable while consent-blocked. */
export async function logout(): Promise<{ message: string }> {
  return traced("logout", "sign out", "POST /rbac/logout", () =>
    apiRequest<{ message: string }>("/rbac/logout", { method: "POST" }),
  );
}

/**
 * Change your own password.
 *
 * Sits *behind* the consent gate: the backend answers 403 `consent_required`
 * until consent is accepted, so the consent screen must be cleared first.
 * 400 on a wrong current password or a new password equal to the current one;
 * 422 below the 12-character minimum; 429 when throttled.
 */
export async function changeOwnPassword(
  payload: ChangeOwnPasswordRequest,
): Promise<{ status: string }> {
  return traced("password", "change own password", "POST /rbac/me/password", () =>
    apiRequest<{ status: string }>("/rbac/me/password", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    }),
  );
}

/** The five questions a user picks from at first login (session required). */
export async function getSecurityQuestions(): Promise<SecurityQuestion[]> {
  return traced(
    "security",
    "read security-question options",
    "GET /rbac/security-questions",
    () =>
      apiRequest<SecurityQuestion[]>("/rbac/security-questions", { method: "GET" }),
    (questions) => ({ count: questions.length }),
  );
}

/**
 * Save the caller's two security questions (first-login setup).
 *
 * 400 carries a `detail` to show as is: two identical questions, an answer
 * under 2 characters, an unknown question, or questions already set.
 */
export async function setSecurityQuestions(
  payload: SetSecurityQuestionsRequest,
): Promise<{ status: string }> {
  return traced(
    "security",
    "save security questions",
    "PUT /rbac/me/security-questions",
    () =>
      apiRequest<{ status: string }>("/rbac/me/security-questions", {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify(payload),
      }),
    // Only the chosen ids — never the answers.
    () => ({ question_ids: payload.answers.map((a) => a.question_id) }),
  );
}

/**
 * Forgot-password step 1: the security question to answer for `username`.
 *
 * Always 200, and an unknown username gets a plausible question too, so the
 * result must never be presented as proof the account exists. The same
 * question comes back on every attempt.
 */
export async function getResetQuestion(username: string): Promise<SecurityQuestion> {
  return traced(
    "reset",
    `read reset question for "${username}"`,
    "POST /rbac/reset-password/question",
    () =>
      apiRequest<SecurityQuestion>("/rbac/reset-password/question", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ username }),
      }),
    (q) => ({
      question_id: q.question_id,
      note: "returned for unknown usernames too; does not confirm the account exists",
    }),
  );
}

/**
 * Forgot-password step 2: answer + new password.
 *
 * A 200 means the password WAS changed. Every refusal — wrong answer, unknown
 * user, no questions set, account blocked after 3 wrong answers — is the same
 * 400 "You cannot reset your password…", by design.
 */
export async function forgotPassword(
  payload: ForgotPasswordRequest,
): Promise<{ status: string }> {
  return traced(
    "reset",
    `reset password for "${payload.username}"`,
    "POST /rbac/reset-password",
    () =>
      apiRequest<{ status: string }>("/rbac/reset-password", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(payload),
      }),
  );
}

/** Read the caller's consent status. Reachable while consent-blocked. */
export async function getConsent(): Promise<ConsentStatusResponse> {
  return traced(
    "consent",
    "read consent status",
    "GET /rbac/me/consent",
    () => apiRequest<ConsentStatusResponse>("/rbac/me/consent", { method: "GET" }),
    (record) => ({ status: record.status, decided_at: record.decided_at }),
  );
}

/** Record a consent decision. Reachable while consent-blocked, so the user can accept. */
export async function setConsent(
  status: ConsentStatus,
): Promise<ConsentStatusResponse> {
  return traced(
    "consent",
    `record decision "${status}"`,
    "POST /rbac/me/consent",
    () =>
      apiRequest<ConsentStatusResponse>("/rbac/me/consent", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ status }),
      }),
    (record) => ({ status: record.status, decided_at: record.decided_at }),
  );
}
