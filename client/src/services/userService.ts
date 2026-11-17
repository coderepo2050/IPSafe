import { apiRequest } from "./apiClient";
import type {
  CreateUserRequest,
  ResetPasswordRequest,
  UpdateUserRequest,
  UserItem,
  UsersListResponse,
} from "@/types/auth";

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** React Query key for the admin user list. */
export const USERS_QUERY_KEY = ["rbac", "users"] as const;

/** List all users (admin only — backend returns 403 otherwise). */
export async function listUsers(): Promise<UserItem[]> {
  const res = await apiRequest<UsersListResponse>("/rbac/users", {
    method: "GET",
  });
  return res.users;
}

export async function createUser(
  payload: CreateUserRequest,
): Promise<UserItem> {
  return apiRequest<UserItem>("/rbac/users", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
}

/** Send only the changed fields (>= 1 field required by the backend). */
export async function updateUser(
  userId: string,
  payload: UpdateUserRequest,
): Promise<UserItem> {
  return apiRequest<UserItem>(`/rbac/users/${userId}`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
}

/**
 * Admin-initiated password reset (`users:manage`).
 *
 * Also deletes the user's security questions and unblocks a blocked account,
 * so the user sets new questions and changes this password at next sign-in.
 * 400 when targeting your own account (use Change Password); 404 for an
 * unknown user.
 */
export async function resetPassword(
  userId: string,
  payload: ResetPasswordRequest,
): Promise<{ status: string }> {
  return apiRequest<{ status: string }>(
    `/rbac/users/${encodeURIComponent(userId)}/reset-password`,
    {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    },
  );
}
