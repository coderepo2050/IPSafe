import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatMeDto, ChatSearchApiDto } from "@shared/chatSchema";

/** Error from the chat routes; `code` is set for "CHAT_SIGNED_OUT". */
export class ChatApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** JSON fetch against /api/chat*; throws ChatApiError with the server's message. */
export async function chatFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: init.body ? { "Content-Type": "application/json", ...(init.headers || {}) } : init.headers,
  });
  // A server started before the chat routes existed answers /api/chat/* with the
  // SPA's index.html (200). Say that plainly instead of failing on undefined data.
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new ChatApiError(
      res.status === 200 ? 503 : res.status,
      "The chat service is not available on this server. Restart the server (npm run dev) so the chat routes load.",
    );
  }
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    const message =
      (body && typeof body === "object" && (body.message || body.detail || body.error)) ||
      (typeof body === "string" && body) ||
      res.statusText;
    throw new ChatApiError(res.status, String(message), body?.code);
  }
  return body as T;
}

export const isSignedOut = (err: unknown) => err instanceof ChatApiError && err.code === "CHAT_SIGNED_OUT";

export const chatKeys = {
  me: ["chat", "me"] as const,
  users: ["chat", "users"] as const,
  searchApis: ["chat", "search-apis"] as const,
  sessions: ["chat", "sessions"] as const,
};

/** The signed-in demo user, or null when nobody is signed in (KA-1). */
export function useChatMe() {
  return useQuery({
    queryKey: chatKeys.me,
    queryFn: async (): Promise<ChatMeDto | null> => {
      try {
        return (await chatFetch<{ me?: ChatMeDto }>("/api/chat/me")).me ?? null;
      } catch (err) {
        if (isSignedOut(err)) return null;
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export interface ChatUserOption {
  id: string;
  username: string;
  displayName: string;
}

export function useChatUserOptions(enabled: boolean) {
  return useQuery({
    queryKey: chatKeys.users,
    queryFn: async () => (await chatFetch<{ users: ChatUserOption[] }>("/api/chat/users")).users ?? [],
    enabled,
    staleTime: 30_000,
  });
}

export function useChatLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { username: string; password: string }) =>
      chatFetch<{ me: ChatMeDto }>("/api/chat/login", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: ({ me }) => {
      qc.setQueryData(chatKeys.me, me);
      qc.removeQueries({ queryKey: chatKeys.searchApis });
      qc.removeQueries({ queryKey: chatKeys.sessions });
    },
  });
}

/** KA-5: signing out drops everything the previous demo user could see. */
export function useChatLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => chatFetch<{ ok: boolean }>("/api/chat/logout", { method: "POST" }),
    onSettled: () => {
      qc.setQueryData<ChatMeDto | null>(chatKeys.me, null);
      qc.removeQueries({ queryKey: chatKeys.searchApis });
      qc.removeQueries({ queryKey: chatKeys.sessions });
    },
  });
}

export interface ChatSearchApisResponse {
  apis: ChatSearchApiDto[];
  hasRoles: boolean;
  groupCount: number;
}

export function useChatSearchApis(chatUserId: string | undefined) {
  return useQuery({
    queryKey: [...chatKeys.searchApis, chatUserId],
    queryFn: () => chatFetch<ChatSearchApisResponse>("/api/chat/search-apis"),
    enabled: Boolean(chatUserId),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

export type ChatAccessMode = "basic" | "secured";

/**
 * Which Knowledge Assistant to open (server CHAT_ACCESS_MODE).
 * basic   → straight into the chat under the CB login (no demo users).
 * secured → the demo-user sign-in gate (Chat V1).
 */
export function useChatMode() {
  return useQuery({
    queryKey: ["chat", "mode"] as const,
    queryFn: async () => (await chatFetch<{ mode?: string }>("/api/chat/mode")).mode === "basic" ? "basic" : "secured",
    staleTime: 5 * 60_000,
    retry: false,
  });
}
