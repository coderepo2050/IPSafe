// Auth & RBAC types — mirrors the backend /rbac contract.
// See frontend/User/UserManagementAPI Contract.txt

export type Role = "admin" | "engineer" | "consumer" | "service";

export const ROLES: Role[] = ["admin", "engineer", "consumer", "service"];

export type AuthState = {
  isAuthenticated: boolean;
  username?: string;
  role?: Role;
  loading: boolean;
};

export type LoginResponse = {
  message: string;
  username: string;
  role: Role;
};

export type MeResponse = {
  username: string;
  role: Role;
  /** Set for accounts that have never chosen their own password. */
  must_change_password: boolean;
  /**
   * Set until the user has chosen their two security questions — new users,
   * every user flagged by the migration, and anyone an admin has reset.
   * Never set for machine accounts (service, consumer).
   */
  must_set_security_questions: boolean;
  /** True while consent is absent or withdrawn — the app is gated until it clears. */
  consent_required: boolean;
};

/** Server-side consent status. `null` means no decision has ever been recorded. */
export type ConsentStatus = "accepted" | "withdrawn";

export type ConsentStatusResponse = {
  status: ConsentStatus | null;
  decided_at: string | null;
};

export type SetConsentRequest = {
  status: ConsentStatus;
};

/** Authenticated self-service change — requires the current password. */
export type ChangeOwnPasswordRequest = {
  current_password: string;
  new_password: string;
};

/** One option from `GET /rbac/security-questions`. */
export type SecurityQuestion = {
  question_id: number;
  question_text: string;
};

export type SecurityAnswer = {
  question_id: number;
  answer: string;
};

/** `PUT /rbac/me/security-questions` — exactly two different questions. */
export type SetSecurityQuestionsRequest = {
  answers: [SecurityAnswer, SecurityAnswer];
};

/**
 * Step 2 of forgot-password: the answer to the question returned by
 * `POST /rbac/reset-password/question`, plus the new password.
 */
export type ForgotPasswordRequest = {
  username: string;
  answer: string;
  new_password: string;
};

export type UserItem = {
  user_id: string;
  username: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
};

export type UsersListResponse = {
  users: UserItem[];
};

export type CreateUserRequest = {
  username: string;
  password: string;
  role: Role;
};

export type UpdateUserRequest = {
  role?: Role;
  is_active?: boolean;
};

/**
 * Admin-initiated reset, `POST /rbac/users/{user_id}/reset-password`. The user
 * is identified by the path, so the body carries only the new password.
 */
export type ResetPasswordRequest = {
  new_password: string;
};
