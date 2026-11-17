import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { IconChat, IconLogin, IconLogout, IconSecurity, IconUser } from "@/lib/icons";
import { useAuth } from "@/contexts/AuthContext";
import type { ChatMeDto } from "@shared/chatSchema";
import { chatKeys, useChatLogin, useChatLogout, useChatMe, useChatUserOptions } from "@/hooks/useChatUser";

export interface ChatUserSession {
  me: ChatMeDto;
  /** KA-5: sign out; the workspace remounts empty for the next user. */
  switchUser: () => void;
  /** Call when a chat route answered CHAT_SIGNED_OUT (idle expiry, deactivated…). */
  signedOut: () => void;
}

/**
 * The Knowledge Assistant only opens for a signed-in demo user (KA-1).
 * The children are keyed by the user id, so switching users drops the open
 * chat, history and chunk cache of the previous one.
 */
export function ChatUserGate({ children }: { children: (session: ChatUserSession) => ReactNode }) {
  const qc = useQueryClient();
  const meQuery = useChatMe();
  const logout = useChatLogout();

  if (meQuery.isLoading) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (meQuery.error) {
    return (
      <div className="mx-auto max-w-md p-10">
        <Alert variant="destructive">
          <AlertDescription>Knowledge Assistant is unavailable: {meQuery.error.message}</AlertDescription>
        </Alert>
      </div>
    );
  }
  if (!meQuery.data) return <ChatSignInPanel />;

  const me = meQuery.data;
  return (
    <div key={me.id} className="contents">
      {children({
        me,
        switchUser: () => logout.mutate(),
        signedOut: () => qc.setQueryData<ChatMeDto | null>(chatKeys.me, null),
      })}
    </div>
  );
}

function ChatSignInPanel() {
  const { role } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const usersQuery = useChatUserOptions(true);
  const login = useChatLogin();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!username || !password) return;
    login.mutate({ username, password }, { onError: () => setPassword("") });
  };

  const users = usersQuery.data ?? [];

  return (
    <div className="chat-shell-bg flex h-full items-center justify-center p-6">
      <form
        onSubmit={submit}
        className="glass-card w-full max-w-sm space-y-5 rounded-2xl p-7"
      >
        <div className="flex items-center gap-3.5">
          <div className="glass-accent flex h-12 w-12 items-center justify-center rounded-2xl text-white">
            <IconChat className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Knowledge Assistant</h1>
            <p className="text-xs text-muted-foreground">Sign in as a demo user to start chatting</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Select user</Label>
          <Select value={username} onValueChange={setUsername}>
            <SelectTrigger>
              <SelectValue placeholder={usersQuery.isLoading ? "Loading…" : "Select user"} />
            </SelectTrigger>
            <SelectContent>
              {users.length === 0 && (
                <div className="p-2 text-center text-xs text-muted-foreground">
                  {usersQuery.error ? usersQuery.error.message : "No demo users yet"}
                </div>
              )}
              {users.map((u) => (
                <SelectItem key={u.id} value={u.username}>
                  {u.displayName} <span className="text-muted-foreground">({u.username})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="chat-password">Password</Label>
          <Input
            id="chat-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {login.error && (
          <Alert variant="destructive">
            <AlertDescription>{login.error.message}</AlertDescription>
          </Alert>
        )}

        <Button
          type="submit"
          className="glass-accent w-full rounded-xl border-0 text-white hover:opacity-95"
          disabled={!username || !password || login.isPending}
        >
          {login.isPending ? <LoadingSpinner size="sm" className="mr-2" /> : <IconLogin className="mr-2 h-4 w-4" />}
          Sign in
        </Button>

        {role === "admin" && (
          <div className="flex justify-center pt-1">
            <Link
              href="/chat-with-ck/admin"
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
            >
              <IconSecurity className="h-3.5 w-3.5" />
              Manage demo users and roles
            </Link>
          </div>
        )}
      </form>
    </div>
  );
}

/** KA-4: who is chatting, with which roles, and a way out. */
export function ChatUserChip({ me, onSwitchUser }: { me: ChatMeDto; onSwitchUser: () => void }) {
  const { role } = useAuth();
  return (
    <div className="glass-surface mx-auto flex min-w-0 items-center gap-2 rounded-full border px-3 py-1 shadow-sm">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <IconUser className="h-3 w-3 text-primary" />
      </span>
      <span className="truncate text-xs font-semibold" title={me.username}>
        {me.displayName}
      </span>
      <div className="hidden items-center gap-1 md:flex">
        {me.roles.length === 0 ? (
          <Badge variant="outline" className="text-[10px]">no access profile</Badge>
        ) : (
          // Business names can be long — truncate here, full name on hover.
          me.roles.map((r) => (
            <Badge key={r.id} variant="secondary" className="max-w-[140px] text-[10px]" title={r.name}>
              <span className="truncate">{r.name}</span>
            </Badge>
          ))
        )}
      </div>
      <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={onSwitchUser}>
        <IconLogout className="mr-1 h-3 w-3" />
        Switch user
      </Button>
      {role === "admin" && (
        <Button variant="ghost" size="sm" className="h-6 w-6 p-0" asChild title="Chat Admin">
          <Link href="/chat-with-ck/admin">
            <IconSecurity className="h-3.5 w-3.5" />
          </Link>
        </Button>
      )}
    </div>
  );
}
