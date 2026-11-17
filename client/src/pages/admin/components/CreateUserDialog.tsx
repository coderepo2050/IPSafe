import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IconAlert, IconLoading, IconSuccess } from "@/lib/icons";
import { useToast } from "@/hooks/use-toast";
import { createUser, USERS_QUERY_KEY } from "@/services/userService";
import { ApiError } from "@/services/apiClient";
import type { Role, UserItem } from "@/types/auth";
import { isMachineRole, roleLabel } from "@/utils/roleUtils";
import { RoleSelect } from "./RoleSelect";
import { PasswordField } from "@/components/password/PasswordField";
import { PasswordGenerator } from "@/components/password/PasswordGenerator";
import { PasswordHelp } from "./PasswordHelp";
import { FIELD_BORDER } from "./fieldStyles";
import { AccessPicker, saveAccess, useEligibleAccess, type AccessKind } from "./AccessPicker";
import { ConsumerCredentialWarning } from "./ConsumerCredentialWarning";

import { MAX_USERNAME_LENGTH } from "@/lib/passwordPolicy";

const MIN_PASSWORD = 12;

/** Default service/consumer token lifetime (`SERVICE_TOKEN_TTL_MINUTES`, backend default 60). */
const DEFAULT_TOKEN_TTL_MINUTES = 60;

const accessKindFor = (role?: Role): AccessKind | null =>
  role === "service" ? "pipeline" : role === "consumer" ? "search-api" : null;

type Created = { user: UserItem; grantError: string; grantedCount: number };

export function CreateUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [role, setRole] = useState<Role | undefined>("engineer");
  const [error, setError] = useState("");
  const [selectedAccess, setSelectedAccess] = useState<Set<string>>(new Set());
  // Set once the account exists: the dialog then shows the hand-off panel and,
  // if the grant save failed, a retry — the account is never rolled back.
  const [created, setCreated] = useState<Created | null>(null);
  const [retrying, setRetrying] = useState(false);

  const machine = isMachineRole(role);
  const accessKind = accessKindFor(role);
  // Create flow: no user_id, so nothing is pre-checked (`granted` is null).
  const eligible = useEligibleAccess(accessKind ?? "pipeline", undefined, open && accessKind !== null && !created);

  useEffect(() => {
    if (!open) return;

    setUsername("");
    setPassword("");
    setConfirm("");
    setRole("engineer");
    setError("");
    setSelectedAccess(new Set());
    setCreated(null);
  }, [open]);

  // A grant list belongs to one role; switching role starts it again.
  useEffect(() => {
    setSelectedAccess(new Set());
  }, [role]);

  const mutation = useMutation({
    mutationFn: async (): Promise<Created> => {
      // Step 1: the account. Step 2 (machine accounts): one authoritative PUT of
      // the selected grants. If step 2 fails the account is KEPT — a machine
      // account with no grants is closed by default and safe to leave.
      const user = await createUser({ username: username.trim(), password, role: role as Role });
      const names = Array.from(selectedAccess).sort();
      if (!accessKind || names.length === 0) return { user, grantError: "", grantedCount: 0 };
      try {
        await saveAccess(accessKind, String(user.user_id), names);
        return { user, grantError: "", grantedCount: names.length };
      } catch (grantErr) {
        return {
          user,
          grantError: grantErr instanceof Error ? grantErr.message : "Unable to save access.",
          grantedCount: 0,
        };
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      toast({
        title: "User created",
        description: `${result.user.username} was added.`,
      });
      if (machine) {
        // Machine accounts get the credential hand-off panel before closing.
        setCreated(result);
        setPassword("");
        setConfirm("");
      } else {
        onOpenChange(false);
      }
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setError("Username already exists.");
        } else if (err.status === 403) {
          setError("You do not have permission to create users.");
        } else if (err.status >= 500) {
          setError("Server error. Please try again later.");
        } else {
          setError(err.detail);
        }
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    },
  });

  const retryGrants = async () => {
    if (!created || !accessKind) return;
    setRetrying(true);
    const names = Array.from(selectedAccess).sort();
    try {
      await saveAccess(accessKind, String(created.user.user_id), names);
      setCreated({ ...created, grantError: "", grantedCount: names.length });
    } catch (err) {
      setCreated({ ...created, grantError: err instanceof Error ? err.message : "Unable to save access." });
    } finally {
      setRetrying(false);
    }
  };

  const validate = (): string | null => {
    if (!username.trim()) return "Username is required.";
    if (password.length < MIN_PASSWORD)
      return `${machine ? "Client secret" : "Password"} must be at least ${MIN_PASSWORD} characters.`;
    if (password !== confirm) return `${machine ? "Client secrets" : "Passwords"} do not match.`;
    if (!role) return "Please select a role.";
    return null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    setError("");
    mutation.mutate();
  };

  if (created) {
    const isConsumer = created.user.role === "consumer";
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="gap-0 sm:max-w-[620px]">
          <DialogHeader className="px-6 pt-6 sm:px-7">
            <DialogTitle className="text-xl font-semibold">{roleLabel(created.user.role)} created</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">
              Hand these details to whoever operates <span className="font-semibold">{created.user.username}</span>.
              The client secret is not shown again.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-6 py-5 sm:px-7">
            {created.grantError ? (
              <div className="space-y-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                <div className="flex items-start gap-2">
                  <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    The account was created, but saving its {isConsumer ? "search API" : "pipeline"} access failed:{" "}
                    {created.grantError}
                  </span>
                </div>
                <p className="text-xs">
                  The account has no access yet (closed by default). Retry here, or later with
                  "{isConsumer ? "Manage search APIs" : "Manage pipelines"}" on its row.
                </p>
                <Button type="button" size="sm" variant="outline" onClick={retryGrants} disabled={retrying}>
                  {retrying ? <IconLoading className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Retry saving access
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-300/50 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
                <IconSuccess className="h-4 w-4 shrink-0" />
                {created.grantedCount > 0
                  ? `Access saved: ${created.grantedCount} ${isConsumer ? "search API" : "pipeline template"}${created.grantedCount === 1 ? "" : "s"}.`
                  : `No access granted yet — use "${isConsumer ? "Manage search APIs" : "Manage pipelines"}" on its row.`}
              </div>
            )}

            {/* Credential hand-off */}
            <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-4 text-sm">
              <p className="font-semibold text-foreground">How this account authenticates</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>
                  Exchange credentials at <code className="text-foreground">POST /rbac/token</code> (form fields{" "}
                  <code>username</code>, <code>password</code> = the client secret) for a bearer token.
                </li>
                <li>
                  Tokens expire after <code>expires_in</code> seconds — {DEFAULT_TOKEN_TTL_MINUTES} minutes unless the
                  deployment sets <code>SERVICE_TOKEN_TTL_MINUTES</code>. Request a new one when it lapses.
                </li>
                <li>This account cannot sign in to the UI (sign-in answers 403) and never changes its password.</li>
                {isConsumer && (
                  <li>
                    Search with <code>Authorization: Bearer &lt;token&gt;</code> on each granted API, passing the end
                    user's groups as <code>user_context</code> on document-security APIs.
                  </li>
                )}
              </ul>
            </div>
            {isConsumer && <ConsumerCredentialWarning />}
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 sm:max-w-[680px]">
        <DialogHeader className="px-6 pt-6 sm:px-7">
          <DialogTitle className="text-xl font-semibold">Add User</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">
            {machine
              ? "Create a machine account. It authenticates with its username and client secret at /rbac/token — it never signs in to the UI."
              : "Create a new user account. The user can sign in immediately with these credentials."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-5 sm:px-7">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                <IconAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="create-username" className="flex items-center gap-1">
                <span>Username</span>
                <span className="text-destructive">*</span>
              </Label>
              <Input
                id="create-username"
                variant="modern"
                className={FIELD_BORDER}
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.slice(0, MAX_USERNAME_LENGTH))
                }
                maxLength={MAX_USERNAME_LENGTH}
                disabled={mutation.isPending}
                autoComplete="off"
                placeholder={machine ? "e.g. chat-app-prod" : "e.g. jane.doe"}
                data-testid="input-create-username"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="create-role" className="flex items-center gap-1">
                <span>Role</span>
                <span className="text-destructive">*</span>
              </Label>
              <RoleSelect
                id="create-role"
                value={role}
                onChange={(nextRole) => {
                  setRole(nextRole);
                }}
                disabled={mutation.isPending}
                className={FIELD_BORDER}
              />
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PasswordField
                  id="create-password"
                  label={
                    <>
                      <span>{machine ? "Client secret" : "Password"}</span>
                      <span className="text-destructive">*</span>
                    </>
                  }
                  value={password}
                  onChange={setPassword}
                  disabled={mutation.isPending}
                  testId="input-create-password"
                  hint={<PasswordHelp />}
                  inputClassName={FIELD_BORDER}
                />

                <PasswordField
                  id="create-confirm"
                  label={
                    <>
                      <span>{machine ? "Confirm client secret" : "Confirm Password"}</span>
                      <span className="text-destructive">*</span>
                    </>
                  }
                  value={confirm}
                  onChange={setConfirm}
                  disabled={mutation.isPending}
                  testId="input-create-confirm"
                  inputClassName={FIELD_BORDER}
                />
              </div>

              <div className="pt-1">
                <PasswordGenerator
                  currentValue={password}
                  disabled={mutation.isPending}
                  onGenerate={(pw) => {
                    setPassword(pw);
                    setConfirm(pw);
                    setError("");
                  }}
                  onClear={() => {
                    setPassword("");
                    setConfirm("");
                    setError("");
                  }}
                />
              </div>
            </div>

            {accessKind && (
              <div className="space-y-2">
                <Label className="text-sm font-semibold">
                  {accessKind === "pipeline" ? "Pipeline access" : "Search API access"}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {accessKind === "pipeline"
                    ? "Pipeline templates this service account may trigger. A grant covers every deployed instance of the template."
                    : "Search APIs this application may query."}{" "}
                  Leave empty to create the account with no access.
                </p>
                {accessKind === "search-api" && <ConsumerCredentialWarning />}
                <AccessPicker
                  kind={accessKind}
                  rows={eligible.rows}
                  selected={selectedAccess}
                  onChange={setSelectedAccess}
                  loading={eligible.loading}
                  error={eligible.error}
                  disabled={mutation.isPending}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} data-testid="button-create-user">
              {mutation.isPending ? (
                <>
                  <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                  Creating…
                </>
              ) : (
                "Create User"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
