import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/hooks/use-toast";
import { IconAdd, IconEdit, IconKey, IconLock } from "@/lib/icons";
import type { ChatRoleDto, ChatUserDto } from "@shared/chatSchema";
import { firstPrincipalError } from "@shared/principals";
import { businessAreaLabel } from "@shared/businessAreas";
import {
  useChatAdminUsers,
  useChatRoles,
  useCreateChatUser,
  useResetChatUserPassword,
  useUpdateChatUser,
} from "@/hooks/useChatAdmin";
import { MultiSelect } from "./MultiSelect";
import { SecurityGroupPicker } from "./SecurityGroupPicker";

const MIN_PASSWORD = 12;

export function UsersTab() {
  const { toast } = useToast();
  const usersQuery = useChatAdminUsers();
  const rolesQuery = useChatRoles();
  const update = useUpdateChatUser();
  const [editing, setEditing] = useState<ChatUserDto | "new" | null>(null);
  const [resetFor, setResetFor] = useState<ChatUserDto | null>(null);

  const roleById = useMemo(() => new Map((rolesQuery.data ?? []).map((r) => [r.id, r])), [rolesQuery.data]);

  const toggleActive = (u: ChatUserDto) =>
    update.mutate(
      { id: u.id, isActive: !u.isActive },
      {
        onSuccess: () => toast({ title: u.isActive ? `${u.username} deactivated` : `${u.username} activated` }),
        onError: (err) => toast({ title: "Update failed", description: err.message, variant: "destructive" }),
      },
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Demo users exist only in the chat module. Each one gets access profiles (which knowledge bases) and security
          groups (which documents).
        </p>
        <Button size="sm" onClick={() => setEditing("new")}>
          <IconAdd className="mr-1.5 h-4 w-4" />
          Create user
        </Button>
      </div>

      {usersQuery.isLoading ? (
        <div className="flex justify-center py-10">
          <LoadingSpinner />
        </div>
      ) : usersQuery.error ? (
        <p className="text-sm text-destructive">{usersQuery.error.message}</p>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Username</TableHead>
                <TableHead>Display name</TableHead>
                <TableHead>Access profiles</TableHead>
                <TableHead className="text-center">Groups</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {usersQuery.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    No demo users yet.
                  </TableCell>
                </TableRow>
              )}
              {usersQuery.data?.map((u) => (
                <TableRow key={u.id} className={u.isActive ? undefined : "opacity-60"}>
                  <TableCell className="font-mono text-xs">{u.username}</TableCell>
                  <TableCell>{u.displayName}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {u.roleIds.length === 0 && <span className="text-xs text-muted-foreground">none</span>}
                      {u.roleIds.map((id) => (
                        <Badge key={id} variant="secondary">
                          {roleById.get(id)?.displayName || roleById.get(id)?.cbUsername || "…"}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-center" title={u.securityGroups.join("\n")}>
                    {u.securityGroups.length}
                  </TableCell>
                  <TableCell>
                    {!u.isActive ? (
                      <Badge variant="outline">Inactive</Badge>
                    ) : u.lockedUntil ? (
                      <Badge variant="destructive" title={`Until ${new Date(u.lockedUntil).toLocaleTimeString()}`}>
                        Locked
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-green-300 text-green-700">
                        Active
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(u)}>
                        <IconEdit className="mr-1 h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setResetFor(u)}>
                        <IconKey className="mr-1 h-3.5 w-3.5" />
                        Password
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(u)} disabled={update.isPending}>
                        {u.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <UserDialog
        user={editing}
        roles={rolesQuery.data ?? []}
        rolesError={rolesQuery.error?.message ?? null}
        rolesLoading={rolesQuery.isLoading}
        onClose={() => setEditing(null)}
      />
      <ResetPasswordDialog user={resetFor} onClose={() => setResetFor(null)} />
    </div>
  );
}

// ─── Create / edit ──────────────────────────────────────────────────────────

function UserDialog({
  user,
  roles,
  rolesError,
  rolesLoading,
  onClose,
}: {
  user: ChatUserDto | "new" | null;
  roles: ChatRoleDto[];
  rolesError: string | null;
  rolesLoading: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const create = useCreateChatUser();
  const update = useUpdateChatUser();
  const isNew = user === "new";
  const existing = user && user !== "new" ? user : null;

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setUsername(existing?.username ?? "");
    setDisplayName(existing?.displayName ?? "");
    setEmail(existing?.email ?? "");
    setPassword("");
    setRoleIds(existing?.roleIds ?? []);
    setGroups(existing?.securityGroups ?? []);
    setError(null);
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // AU-8: the APIs this user will see = roles' snapshots ∩ active.
  const preview = useMemo(() => {
    const seen = new Map<string, { secured: boolean; role: string }>();
    for (const id of roleIds) {
      const role = roles.find((r) => r.id === id);
      for (const api of role?.apis ?? []) {
        if (api.active && !seen.has(api.name)) seen.set(api.name, { secured: api.secured, role: role!.displayName });
      }
    }
    return Array.from(seen.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [roleIds, roles]);

  const submit = () => {
    setError(null);
    const groupError = firstPrincipalError(groups);
    if (groupError) return setError(groupError);
    if (isNew && password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters`);

    const done = {
      onSuccess: () => {
        toast({ title: isNew ? `User ${username} created` : `User ${existing?.username} saved` });
        onClose();
      },
      onError: (err: Error) => setError(err.message),
    };
    if (isNew) {
      create.mutate({ username, displayName, email, password, roleIds, securityGroups: groups }, done);
    } else if (existing) {
      update.mutate({ id: existing.id, displayName, email, roleIds, securityGroups: groups }, done);
    }
  };

  const busy = create.isPending || update.isPending;

  return (
    <Dialog open={Boolean(user)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-dialog max-h-[90vh] max-w-2xl gap-0 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "Create demo user" : `Edit ${existing?.username}`}</DialogTitle>
          <DialogDescription>Stored only in the local chat database.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 px-6 py-6 sm:px-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cu-username">Username</Label>
              <Input
                id="cu-username"
                value={username}
                disabled={!isNew}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                placeholder="ravi.k"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cu-display">Display name</Label>
              <Input id="cu-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Ravi K" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cu-email">Email (optional)</Label>
              <Input id="cu-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {isNew && (
              <div className="space-y-1.5">
                <Label htmlFor="cu-password">Password (min {MIN_PASSWORD})</Label>
                <Input
                  id="cu-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Access profiles</Label>
            {roles.length === 0 ? (
              rolesError ? (
              <p className="text-xs text-destructive">Couldn't load roles: {rolesError}</p>
            ) : rolesLoading ? (
              <p className="text-xs text-muted-foreground">Loading roles…</p>
            ) : (
              <p className="text-xs text-muted-foreground">No access profiles yet — add one on the Access Profiles tab.</p>
            )
            ) : (
              <>
                <MultiSelect
                  options={roles.map((r) => {
                    const active = r.apis.filter((a) => a.active).length;
                    return {
                      value: r.id,
                      label: r.displayName || r.cbUsername,
                      hint: [businessAreaLabel(r.industry, r.businessFunction), `${active} knowledge base(s)`]
                        .filter(Boolean)
                        .join(" · "),
                      marker: r.apis.some((a) => a.active && a.secured) ? (
                        <IconLock className="h-3 w-3 text-emerald-700" />
                      ) : undefined,
                    };
                  })}
                  value={roleIds}
                  onChange={setRoleIds}
                  ordered
                  unknownLabel={() => "Access profile"}
                  placeholder="Select one or more access profiles"
                  searchPlaceholder="Search access profiles"
                  emptyText="No matching access profile"
                />
                {roleIds.length > 1 && (
                  <p className="text-[11px] text-muted-foreground">
                    When two profiles share a knowledge base, the lower number serves it (the order you picked them).
                  </p>
                )}
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Security groups</Label>
            <SecurityGroupPicker value={groups} onChange={setGroups} />
          </div>

          <div className="space-y-1.5 rounded-xl border border-border/50 bg-muted/30 p-3.5">
            <p className="text-xs font-semibold">This user will see these APIs</p>
            {preview.length === 0 ? (
              <p className="text-xs text-muted-foreground">None — assign a profile that has active knowledge bases.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {preview.map(([name, info]) => (
                  <Badge key={name} variant="outline" className="gap-1" title={`Served by ${info.role}`}>
                    {name}
                    {info.secured && <IconLock className="h-3 w-3 text-emerald-700" />}
                  </Badge>
                ))}
              </div>
            )}
            {preview.some(([, i]) => i.secured) && groups.length === 0 && (
              <p className="text-xs text-amber-700">No security groups: secured APIs will return public documents only.</p>
            )}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || (isNew && !username)}>
            {busy && <LoadingSpinner size="sm" className="mr-2" />}
            {isNew ? "Create user" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: ChatUserDto | null; onClose: () => void }) {
  const { toast } = useToast();
  const reset = useResetChatUserPassword();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setPassword("");
    setError(null);
    onClose();
  };

  return (
    <Dialog open={Boolean(user)} onOpenChange={(o) => !o && close()}>
      <DialogContent className="glass-dialog max-w-sm gap-0">
        <DialogHeader>
          <DialogTitle>Reset password — {user?.username}</DialogTitle>
          <DialogDescription>Signs the user out everywhere and clears any lock.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 px-6 py-6 sm:px-7">
          <Label htmlFor="reset-password">New password</Label>
          <Input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            placeholder={`At least ${MIN_PASSWORD} characters`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={password.length < MIN_PASSWORD || reset.isPending}
            onClick={() =>
              user &&
              reset.mutate(
                { id: user.id, password },
                {
                  onSuccess: () => {
                    toast({ title: "Password reset" });
                    close();
                  },
                  onError: (err) => setError(err.message),
                },
              )
            }
          >
            Reset
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
