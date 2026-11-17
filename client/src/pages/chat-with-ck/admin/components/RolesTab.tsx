import { useEffect, useMemo, useState } from "react";
import { CONSUMER_CREDENTIAL_WARNING } from "@/pages/admin/components/ConsumerCredentialWarning";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/hooks/use-toast";
import {
  IconAdd,
  IconDelete,
  IconEdit,
  IconKey,
  IconLock,
  IconRefresh,
  IconSuccess,
  IconTest,
  IconWarning,
} from "@/lib/icons";
import type { ChatRoleDto } from "@shared/chatSchema";
import { BUSINESS_FUNCTIONS, INDUSTRIES, businessAreaLabel } from "@shared/businessAreas";
import {
  useAddRole,
  useChatRoles,
  useConsumerAccounts,
  useRefreshAllRoles,
  useRefreshRole,
  useRemoveRole,
  useTestCredentials,
  useTestRole,
  useUpdateRoleDetails,
  useUpdateRolePassword,
} from "@/hooks/useChatAdmin";

/**
 * From the backend team — shown verbatim. Updated 2026-09-18 by
 * document-security-api-indicator: query-time document security shipped, so
 * the credential's reach now depends on whether each API enforces it.
 */
const BACKEND_WARNING = CONSUMER_CREDENTIAL_WARNING;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "never");

export function RolesTab() {
  const { toast } = useToast();
  const rolesQuery = useChatRoles();
  const refreshAll = useRefreshAllRoles();
  const [addOpen, setAddOpen] = useState(false);
  const [passwordFor, setPasswordFor] = useState<ChatRoleDto | null>(null);
  const [detailsFor, setDetailsFor] = useState<ChatRoleDto | null>(null);

  const onRefreshAll = () =>
    refreshAll.mutate(undefined, {
      onSuccess: ({ failures }) =>
        toast(
          failures.length
            ? { title: "Some profiles failed to refresh", description: failures.join("\n"), variant: "destructive" }
            : { title: "All profiles refreshed" },
        ),
      onError: (err) => toast({ title: "Refresh failed", description: err.message, variant: "destructive" }),
    });

  return (
    <div className="space-y-4">
      <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <IconWarning className="h-4 w-4 !text-amber-600" />
        <AlertTitle>Backend notice</AlertTitle>
        <AlertDescription className="space-y-1.5">
          <p className="italic">“{BACKEND_WARNING}”</p>
          <p className="text-xs">
            Our live test shows <strong>secured</strong> APIs (lock badge) do filter per document using each
            user's security groups. The warning still applies to APIs that are not secured.
          </p>
        </AlertDescription>
      </Alert>

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          An <strong>access profile</strong> is what you give a user. Behind it sits a platform account whose
          knowledge-base access (managed in SYSTEM › Users) decides what the profile can reach.
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" className="min-w-[8.5rem] justify-center" onClick={onRefreshAll} disabled={refreshAll.isPending}>
            <IconRefresh className={refreshAll.isPending ? "mr-1.5 h-4 w-4 animate-spin" : "mr-1.5 h-4 w-4"} />
            {refreshAll.isPending ? "Refreshing..." : "Refresh all"}
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <IconAdd className="mr-1.5 h-4 w-4" />
            Add access profile
          </Button>
        </div>
      </div>

      {rolesQuery.isLoading && (
        <div className="flex justify-center py-10">
          <LoadingSpinner />
        </div>
      )}
      {rolesQuery.error && <p className="text-sm text-destructive">{rolesQuery.error.message}</p>}
      {rolesQuery.data?.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          No access profiles yet. Click <strong>Add access profile</strong> to create the first one.
        </div>
      )}

      <div className="grid gap-3">
        {rolesQuery.data?.map((role) => (
          <RoleCard
            key={role.id}
            role={role}
            onUpdatePassword={() => setPasswordFor(role)}
            onEditDetails={() => setDetailsFor(role)}
          />
        ))}
      </div>

      <AddRoleDialog open={addOpen} onOpenChange={setAddOpen} />
      <RolePasswordDialog role={passwordFor} onClose={() => setPasswordFor(null)} />
      <ProfileDetailsDialog role={detailsFor} onClose={() => setDetailsFor(null)} />
    </div>
  );
}

function RoleCard({
  role,
  onUpdatePassword,
  onEditDetails,
}: {
  role: ChatRoleDto;
  onUpdatePassword: () => void;
  onEditDetails: () => void;
}) {
  const { toast } = useToast();
  const test = useTestRole();
  const refresh = useRefreshRole();
  const remove = useRemoveRole();

  const activeApis = role.apis.filter((a) => a.active);
  const area = businessAreaLabel(role.industry, role.businessFunction);
  // A server that predates access profiles sends no displayName — never show a blank card.
  const name = role.displayName || role.cbUsername;
  // AR-11: say plainly why this profile gives users nothing.
  const problems: string[] = [];
  if (role.cbIsActive === false) problems.push("The linked platform account is inactive — sign-in will be refused. Activate it in SYSTEM › Users.");
  if (role.apis.length === 0) problems.push("The linked account has no knowledge-base access. Grant it in SYSTEM › Users, then Refresh.");
  else if (activeApis.length === 0) problems.push("None of its knowledge bases is active right now.");
  if (role.lastError && !problems.length) problems.push(role.lastError);

  return (
    <div className="glass-card glass-hover rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">{name}</h3>
            {area && <Badge variant="outline">{area}</Badge>}
            {role.cbIsActive === true && <Badge variant="outline" className="border-green-300 text-green-700">Active</Badge>}
            {role.cbIsActive === false && <Badge variant="destructive">Account inactive</Badge>}
            <Badge variant="secondary">{role.userCount} user(s)</Badge>
          </div>
          {role.description && <p className="mt-1 text-sm text-muted-foreground">{role.description}</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">
            Linked account <span className="font-mono">{role.cbUsername}</span> · knowledge bases refreshed{" "}
            {when(role.apisRefreshedAt)} · last sign-in OK {when(role.lastTokenOkAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" onClick={onEditDetails}>
            <IconEdit className="mr-1 h-3.5 w-3.5" />
            Edit details
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={test.isPending}
            onClick={() =>
              test.mutate(role.id, {
                onSuccess: (r) =>
                  toast(r.ok ? { title: "Connection OK", description: r.message } : { title: "Connection failed", description: r.message, variant: "destructive" }),
                onError: (err) => toast({ title: "Connection failed", description: err.message, variant: "destructive" }),
              })
            }
          >
            <IconTest className="mr-1 h-3.5 w-3.5" />
            Test connection
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="min-w-[7.5rem] justify-center"
            title="Re-read the knowledge bases this profile can reach"
            disabled={refresh.isPending}
            onClick={() =>
              refresh.mutate(role.id, {
                onSuccess: () => toast({ title: `${name}: knowledge bases refreshed` }),
                onError: (err) => toast({ title: "Refresh failed", description: err.message, variant: "destructive" }),
              })
            }
          >
            <IconRefresh className={refresh.isPending ? "mr-1 h-3.5 w-3.5 animate-spin" : "mr-1 h-3.5 w-3.5"} />
            {refresh.isPending ? "Refreshing..." : "Refresh"}
          </Button>
          <Button variant="outline" size="sm" onClick={onUpdatePassword}>
            <IconKey className="mr-1 h-3.5 w-3.5" />
            Update password
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive"
            disabled={remove.isPending || role.userCount > 0}
            title={role.userCount > 0 ? "Remove this profile from its users first" : "Delete this access profile"}
            onClick={() => {
              if (!window.confirm(`Delete the access profile "${name}"? The platform account ${role.cbUsername} is not changed.`)) return;
              remove.mutate(role.id, {
                onSuccess: () => toast({ title: `${name} removed` }),
                onError: (err) => toast({ title: "Could not remove", description: err.message, variant: "destructive" }),
              });
            }}
          >
            <IconDelete className="mr-1 h-3.5 w-3.5" />
            Remove
          </Button>
          {/* Say why Remove is greyed out instead of leaving a dead button. */}
          {role.userCount > 0 && (
            <p className="basis-full text-right text-[11px] text-muted-foreground">
              Remove is available once no users have this profile.
            </p>
          )}
        </div>
      </div>

      <p className="mt-3 text-xs font-medium text-muted-foreground">Knowledge bases</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {role.apis.map((api) => (
          <Badge
            key={api.name}
            variant="outline"
            className={api.active ? "gap-1" : "gap-1 opacity-50"}
            title={api.active ? undefined : "Not active — hidden from chat"}
          >
            {api.name}
            {api.secured && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                <IconLock className="h-3 w-3" />
                Secured
              </span>
            )}
            {!api.active && <span className="text-[10px]">(inactive)</span>}
          </Badge>
        ))}
      </div>

      {problems.map((p) => (
        <p key={p} className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
          <IconWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {p}
        </p>
      ))}
    </div>
  );
}

function AddRoleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const accountsQuery = useConsumerAccounts(open);
  const addRole = useAddRole();
  const testCredentials = useTestCredentials();
  const [cbUserId, setCbUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [showTest, setShowTest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [details, setDetails] = useState<ProfileDetails>(EMPTY_DETAILS);

  const all = accountsQuery.data ?? [];
  // Linked accounts stay in the list (disabled) so an empty picker never looks broken.
  const accounts = useMemo(
    () => all.filter((a) => (showInactive || a.isActive) && (showTest || !a.isTestAccount)),
    [all, showInactive, showTest],
  );
  const pickable = accounts.filter((a) => !a.linked);
  const counts = useMemo(
    () => ({
      active: all.filter((a) => a.isActive).length,
      activeFree: all.filter((a) => a.isActive && !a.linked).length,
      inactiveHidden: showInactive ? 0 : all.filter((a) => !a.isActive && (showTest || !a.isTestAccount)).length,
      testHidden: showTest ? 0 : all.filter((a) => a.isTestAccount).length,
    }),
    [all, showInactive, showTest],
  );
  const picked = all.find((a) => a.userId === cbUserId);

  const close = () => {
    setCbUserId("");
    setPassword("");
    setError(null);
    setTestResult(null);
    setDetails(EMPTY_DETAILS);
    onOpenChange(false);
  };

  const test = () => {
    setError(null);
    setTestResult(null);
    testCredentials.mutate(
      { cbUserId, password },
      { onSuccess: (r) => setTestResult(r.message), onError: (err) => setError(err.message) },
    );
  };

  const submit = () => {
    setError(null);
    addRole.mutate(
      { cbUserId, password, ...toDetailsPayload(details) },
      {
        onSuccess: ({ role }) => {
          toast({ title: `${name} created`, description: `${role.apis.length} knowledge base(s) found.` });
          close();
        },
        onError: (err) => setError(err.message),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent className="glass-dialog max-h-[90vh] max-w-md gap-0 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Application Access Profile</DialogTitle>
          <DialogDescription>
            Give the profile a business name and link it to the platform account it uses. We check the account's
            password, then read the knowledge bases it can reach.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-6 py-6 sm:px-7">
          <div className="space-y-1.5">
            <Label>Linked platform account</Label>
            <Select
              value={cbUserId}
              onValueChange={(v) => {
                setCbUserId(v);
                setTestResult(null);
                setError(null);
              }}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    accountsQuery.isLoading
                      ? "Loading…"
                      : pickable.length === 0
                        ? "No account available to link"
                        : "Select an account"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {accounts.length === 0 && (
                  <div className="p-2 text-center text-xs text-muted-foreground">
                    {accountsQuery.error ? accountsQuery.error.message : "No accounts match — try the toggles below"}
                  </div>
                )}
                {accounts.map((a) => (
                  <SelectItem key={a.userId} value={a.userId} disabled={a.linked}>
                    {a.username}
                    {a.linked && " — already linked"}
                    {!a.linked && !a.isActive && " (inactive)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {accountsQuery.data && (
              <p className="text-[11px] text-muted-foreground">
                {counts.active} active platform account(s), {counts.activeFree} not linked yet
                {counts.inactiveHidden > 0 && ` · ${counts.inactiveHidden} inactive hidden`}
                {counts.testHidden > 0 && ` · ${counts.testHidden} test accounts hidden`}.
                {counts.activeFree === 0 &&
                  " To add another profile, create or activate a Consumer account in SYSTEM › Users and grant it knowledge bases."}
              </p>
            )}
            <div className="flex gap-4 pt-1">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch checked={showInactive} onCheckedChange={setShowInactive} className="scale-75" />
                Show inactive
              </label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch checked={showTest} onCheckedChange={setShowTest} className="scale-75" />
                Show test accounts
              </label>
            </div>
            {picked && !picked.isActive && (
              <p className="text-xs text-amber-700">This account is inactive — activate it in SYSTEM › Users first.</p>
            )}
          </div>

          <BusinessDetailFields
            idPrefix="add"
            value={details}
            onChange={setDetails}
            namePlaceholder={picked ? `e.g. ${picked.username} access` : "e.g. Claims — Adjudication"}
          />

          <div className="space-y-1.5">
            <Label htmlFor="role-password">Account password</Label>
            {/* new-password stops the browser auto-filling the admin's own CB password here. */}
            <Input
              id="role-password"
              name="consumer-account-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setTestResult(null);
              }}
            />
            <p className="text-[11px] text-muted-foreground">
              The platform account's own password (not yours). Stored encrypted on this server; never shown again.
            </p>
          </div>

          {testResult && (
            <Alert className="border-green-300 bg-green-50 text-green-800">
              <IconSuccess className="h-4 w-4 !text-green-600" />
              <AlertDescription>{testResult}</AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button variant="outline" onClick={test} disabled={!cbUserId || !password || testCredentials.isPending}>
            {testCredentials.isPending ? <LoadingSpinner size="sm" className="mr-2" /> : <IconTest className="mr-1.5 h-4 w-4" />}
            Test connection
          </Button>
          <Button onClick={submit} disabled={!cbUserId || !password || addRole.isPending}>
            {addRole.isPending ? <LoadingSpinner size="sm" className="mr-2" /> : <IconSuccess className="mr-1.5 h-4 w-4" />}
            Test &amp; link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RolePasswordDialog({ role, onClose }: { role: ChatRoleDto | null; onClose: () => void }) {
  const { toast } = useToast();
  const update = useUpdateRolePassword();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setPassword("");
    setError(null);
    onClose();
  };

  return (
    <Dialog open={Boolean(role)} onOpenChange={(o) => !o && close()}>
      <DialogContent className="glass-dialog max-w-sm gap-0">
        <DialogHeader>
          <DialogTitle>Update password — {role?.cbUsername}</DialogTitle>
          <DialogDescription>Use this after the account's password was changed in CB. It is tested first.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 px-6 py-6 sm:px-7">
          <Label htmlFor="role-new-password">New password</Label>
          <Input id="role-new-password" type="password" name="consumer-account-new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!password || update.isPending}
            onClick={() =>
              role &&
              update.mutate(
                { id: role.id, password },
                {
                  onSuccess: () => {
                    toast({ title: "Password updated" });
                    close();
                  },
                  onError: (err) => setError(err.message),
                },
              )
            }
          >
            Test &amp; save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Business details (name, description, industry, function) ───────────────

interface ProfileDetails {
  displayName: string;
  description: string;
  industry: string;
  businessFunction: string;
}

const EMPTY_DETAILS: ProfileDetails = { displayName: "", description: "", industry: "", businessFunction: "" };

/** Radix Select cannot hold an empty value, so "none" stands for "not set". */
const NONE = "__none__";
const fromSelect = (v: string) => (v === NONE ? "" : v);
const toSelect = (v: string) => v || NONE;

function toDetailsPayload(d: ProfileDetails) {
  return {
    displayName: d.displayName.trim() || undefined,
    description: d.description.trim(),
    industry: d.industry || null,
    businessFunction: d.businessFunction || null,
  };
}

function BusinessDetailFields({
  idPrefix,
  value,
  onChange,
  namePlaceholder,
}: {
  idPrefix: string;
  value: ProfileDetails;
  onChange: (next: ProfileDetails) => void;
  namePlaceholder: string;
}) {
  const set = (patch: Partial<ProfileDetails>) => onChange({ ...value, ...patch });
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-name`}>Profile name</Label>
        <Input
          id={`${idPrefix}-name`}
          value={value.displayName}
          onChange={(e) => set({ displayName: e.target.value })}
          placeholder={namePlaceholder}
        />
        <p className="text-[11px] text-muted-foreground">
          What users and admins see. Leave blank to use the account name.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-description`}>Description (optional)</Label>
        <Input
          id={`${idPrefix}-description`}
          value={value.description}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="Claims documents for adjudication staff"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Industry</Label>
          <Select value={toSelect(value.industry)} onValueChange={(v) => set({ industry: fromSelect(v) })}>
            <SelectTrigger>
              <SelectValue placeholder="Not set" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Not set</SelectItem>
              {INDUSTRIES.map((i) => (
                <SelectItem key={i} value={i}>
                  {i}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Function</Label>
          <Select
            value={toSelect(value.businessFunction)}
            onValueChange={(v) => set({ businessFunction: fromSelect(v) })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Not set" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Not set</SelectItem>
              {BUSINESS_FUNCTIONS.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </>
  );
}

function ProfileDetailsDialog({ role, onClose }: { role: ChatRoleDto | null; onClose: () => void }) {
  const { toast } = useToast();
  const update = useUpdateRoleDetails();
  const [details, setDetails] = useState<ProfileDetails>(EMPTY_DETAILS);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!role) return;
    setDetails({
      displayName: role.displayName,
      description: role.description ?? "",
      industry: role.industry ?? "",
      businessFunction: role.businessFunction ?? "",
    });
    setError(null);
  }, [role]);

  return (
    <Dialog open={Boolean(role)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-dialog max-h-[90vh] max-w-md gap-0 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit access profile</DialogTitle>
          <DialogDescription>
            Business details only. The linked platform account and its knowledge bases are not changed.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-6 py-6 sm:px-7">
          <BusinessDetailFields
            idPrefix="edit"
            value={details}
            onChange={setDetails}
            namePlaceholder={role?.cbUsername ?? ""}
          />
          <p className="text-[11px] text-muted-foreground">
            Linked platform account: <span className="font-mono">{role?.cbUsername}</span>
          </p>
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
          <Button
            disabled={update.isPending}
            onClick={() =>
              role &&
              update.mutate(
                { id: role.id, ...toDetailsPayload(details) },
                {
                  onSuccess: ({ role: saved }) => {
                    toast({ title: `${saved.displayName} saved` });
                    onClose();
                  },
                  onError: (err) => setError(err.message),
                },
              )
            }
          >
            {update.isPending && <LoadingSpinner size="sm" className="mr-2" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
