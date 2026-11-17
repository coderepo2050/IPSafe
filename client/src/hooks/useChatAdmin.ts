import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatRoleDto, ChatUserDto, ConsumerAccountDto, SecurityGroupDto } from "@shared/chatSchema";
import { chatFetch, chatKeys } from "./useChatUser";

const keys = {
  accounts: ["chat-admin", "consumer-accounts"] as const,
  roles: ["chat-admin", "roles"] as const,
  users: ["chat-admin", "users"] as const,
  groups: ["chat-admin", "security-groups"] as const,
};

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

// ─── Consumer Access Roles ──────────────────────────────────────────────────

export function useConsumerAccounts(enabled: boolean) {
  return useQuery({
    queryKey: keys.accounts,
    queryFn: async () =>
      (await chatFetch<{ accounts: ConsumerAccountDto[] }>("/api/chat-admin/consumer-accounts")).accounts ?? [],
    enabled,
    staleTime: 30_000,
  });
}

export function useChatRoles() {
  return useQuery({
    queryKey: keys.roles,
    queryFn: async () => (await chatFetch<{ roles: ChatRoleDto[] }>("/api/chat-admin/roles")).roles ?? [],
    staleTime: 30_000,
  });
}

function useRoleMutation<TInput, TOut>(fn: (input: TInput) => Promise<TOut>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.roles });
      qc.invalidateQueries({ queryKey: keys.accounts });
      // What demo users can see may have changed.
      qc.invalidateQueries({ queryKey: chatKeys.searchApis });
    },
  });
}

export const useAddRole = () =>
  useRoleMutation((input: { cbUserId: string; password: string } & AccessProfileDetails) =>
    chatFetch<{ role: ChatRoleDto }>("/api/chat-admin/roles", { method: "POST", ...json(input) }),
  );

export interface AccessProfileDetails {
  displayName?: string;
  description?: string;
  industry?: string | null;
  businessFunction?: string | null;
}

/** Business details of an access profile — name, description, industry, function. */
export const useUpdateRoleDetails = () =>
  useRoleMutation(({ id, ...details }: AccessProfileDetails & { id: string }) =>
    chatFetch<{ role: ChatRoleDto }>(`/api/chat-admin/roles/${id}`, { method: "PATCH", ...json(details) }),
  );

/** AR-5 before linking — checks the password, stores nothing. */
export const useTestCredentials = () =>
  useMutation({
    mutationFn: (input: { cbUserId: string; password: string }) =>
      chatFetch<{ ok: boolean; message: string }>("/api/chat-admin/roles/test-credentials", {
        method: "POST",
        ...json(input),
      }),
  });

export const useTestRole = () =>
  useRoleMutation((id: string) =>
    chatFetch<{ ok: boolean; message: string }>(`/api/chat-admin/roles/${id}/test`, { method: "POST" }),
  );

export const useUpdateRolePassword = () =>
  useRoleMutation(({ id, password }: { id: string; password: string }) =>
    chatFetch<{ ok: boolean }>(`/api/chat-admin/roles/${id}/password`, { method: "PUT", ...json({ password }) }),
  );

export const useRefreshRole = () =>
  useRoleMutation((id: string) =>
    chatFetch<{ role: ChatRoleDto }>(`/api/chat-admin/roles/${id}/refresh-apis`, { method: "POST" }),
  );

export const useRefreshAllRoles = () =>
  useRoleMutation((_: void) =>
    chatFetch<{ roles: ChatRoleDto[]; failures: string[] }>("/api/chat-admin/roles/refresh-apis", { method: "POST" }),
  );

export const useRemoveRole = () =>
  useRoleMutation((id: string) => chatFetch<{ ok: boolean }>(`/api/chat-admin/roles/${id}`, { method: "DELETE" }));

// ─── Security-group catalog ─────────────────────────────────────────────────

export function useSecurityGroups() {
  return useQuery({
    queryKey: keys.groups,
    queryFn: async () => (await chatFetch<{ groups: SecurityGroupDto[] }>("/api/chat-admin/security-groups")).groups ?? [],
    staleTime: 30_000,
  });
}

function useGroupMutation<TInput>(fn: (input: TInput) => Promise<{ groups: SecurityGroupDto[] }>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: ({ groups }) => qc.setQueryData(keys.groups, groups),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.groups }),
  });
}

export const useAddSecurityGroup = () =>
  useGroupMutation((input: { principal: string; label?: string }) =>
    chatFetch<{ groups: SecurityGroupDto[] }>("/api/chat-admin/security-groups", { method: "POST", ...json(input) }),
  );

export const useRemoveSecurityGroup = () =>
  useGroupMutation((principal: string) =>
    chatFetch<{ groups: SecurityGroupDto[] }>("/api/chat-admin/security-groups/remove", {
      method: "POST",
      ...json({ principal }),
    }),
  );

// ─── Demo users ─────────────────────────────────────────────────────────────

export function useChatAdminUsers() {
  return useQuery({
    queryKey: keys.users,
    queryFn: async () => (await chatFetch<{ users: ChatUserDto[] }>("/api/chat-admin/users")).users ?? [],
    staleTime: 30_000,
  });
}

export interface ChatUserInput {
  username?: string;
  displayName?: string;
  email?: string;
  password?: string;
  roleIds?: string[];
  securityGroups?: string[];
  isActive?: boolean;
}

function useUserMutation<TInput, TOut>(fn: (input: TInput) => Promise<TOut>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.users });
      qc.invalidateQueries({ queryKey: keys.roles }); // user counts per role
      qc.invalidateQueries({ queryKey: keys.groups }); // user counts per group
      qc.invalidateQueries({ queryKey: chatKeys.users });
    },
  });
}

export const useCreateChatUser = () =>
  useUserMutation((input: ChatUserInput) =>
    chatFetch<{ user: ChatUserDto }>("/api/chat-admin/users", { method: "POST", ...json(input) }),
  );

export const useUpdateChatUser = () =>
  useUserMutation(({ id, ...patch }: ChatUserInput & { id: string }) =>
    chatFetch<{ user: ChatUserDto }>(`/api/chat-admin/users/${id}`, { method: "PATCH", ...json(patch) }),
  );

export const useResetChatUserPassword = () =>
  useUserMutation(({ id, password }: { id: string; password: string }) =>
    chatFetch<{ ok: boolean }>(`/api/chat-admin/users/${id}/password`, { method: "POST", ...json({ password }) }),
  );
