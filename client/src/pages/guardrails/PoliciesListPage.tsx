import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/hooks/use-toast";
import {
  IconAdd,
  IconEdit,
  IconDelete,
  IconCopy,
  IconRefresh,
  IconMoreVertical,
  IconWarning,
  IconShield,
  IconSliders,
  IconBot,
  IconSearch,
  IconTest,
} from "@/lib/icons";
import type { GuardrailPolicy } from "./types";
import {
  deleteGuardrailPolicy,
  getGuardrailPolicy,
  guardrailsLog,
  listGuardrailPolicies,
} from "./guardrailsApi";
import {
  defaultPolicy,
  findLegacyIssues,
  mergeCatalog,
  normalizeLoadedPolicy,
  policyDirections,
  policyStats,
} from "./guardrailsCatalog";
import { GUARDRAILS_PAGE_SIZE, clampPage, pageSlice } from "./guardrailsTable";
import { checkMeta } from "./checkMeta";
import { useGuardrails } from "./GuardrailsContext";
import { GuardrailsPager } from "./components/GuardrailsPager";
import { SectionHeader } from "./components/SectionHeader";
import { Hint } from "./components/Hint";

interface PolicyRow {
  name: string;
  description?: string;
  policy?: GuardrailPolicy;
  error?: string;
}

interface PoliciesListPageProps {
  serviceHealthy: boolean;
  onEdit: (name: string) => void;
}

const COLUMNS = [
  { key: "policy", label: "Policy", width: "32%" },
  { key: "checks", label: "Checks", width: "30%" },
  { key: "directions", label: "Screens", width: "16%" },
  { key: "status", label: "Status", width: "14%" },
  { key: "actions", label: "", width: "8%" },
] as const;

export function PoliciesListPage({ serviceHealthy, onEdit }: PoliciesListPageProps) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { setDraft, setHasUnsavedChanges, refreshHealth, service } = useGuardrails();
  const [rows, setRows] = useState<PolicyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(GUARDRAILS_PAGE_SIZE);

  const engines = useMemo(() => mergeCatalog(service.catalog), [service.catalog]);

  const load = async (): Promise<boolean> => {
    setLoading(true);
    setError(null);
    try {
      const list = await listGuardrailPolicies();
      const profiles = list.profiles || [];
      guardrailsLog("policies", `loaded ${profiles.length} policies`);
      setRows(profiles.map((p) => ({ name: p.name, description: p.description })));
      return true;
    } catch (e: any) {
      guardrailsLog("policies", `failed to load policies: ${e.message}`);
      setError(e.message || "Failed to load policies");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      // One button keeps the list and the service health/catalog in sync.
      const [policyResult, healthResult] = await Promise.allSettled([load(), refreshHealth()]);
      if (policyResult.status === "rejected" || !policyResult.value || healthResult.status === "rejected") {
        const failure = healthResult.status === "rejected" ? healthResult.reason : null;
        toast({
          title: "Refresh incomplete",
          description: failure instanceof Error
            ? failure.message
            : "Could not load the policy list. See the error above for details.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Policies refreshed", description: "Policies and service health are up to date." });
    } catch (e: unknown) {
      toast({
        title: "Refresh failed",
        description: e instanceof Error ? e.message : "Could not refresh guardrail data.",
        variant: "destructive",
      });
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Load each policy's config (for check chips, directions, "needs update").
  const namesKey = rows.map((r) => r.name).join("\u0000");
  useEffect(() => {
    const pending = rows.filter((r) => !r.policy && !r.error);
    if (pending.length === 0) return;
    let cancelled = false;
    (async () => {
      const configs = await Promise.all(
        pending.map(async (row) => {
          try {
            return { name: row.name, policy: normalizeLoadedPolicy(await getGuardrailPolicy(row.name), row.name) };
          } catch (e: any) {
            return { name: row.name, error: e.message || "Failed to load" };
          }
        }),
      );
      if (cancelled) return;
      setRows((prev) =>
        prev.map((row) => {
          const cfg = configs.find((c) => c.name === row.name);
          return cfg ? { ...row, ...cfg } : row;
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namesKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.description || "").toLowerCase().includes(q) ||
        (r.policy?.config.checks || []).some((c) => c.check_type.toLowerCase().includes(q)),
    );
  }, [rows, search]);

  useEffect(() => {
    setPage((p) => clampPage(p, filtered.length, pageSize));
  }, [filtered.length, pageSize]);

  const visible = pageSlice(filtered, page, pageSize);
  const stats = useMemo(() => policyStats(rows.map((r) => r.policy)), [rows]);
  const needsUpdate = (policy?: GuardrailPolicy) =>
    policy ? Object.keys(findLegacyIssues(policy.config.checks, engines)).length : 0;
  const needsUpdateCount = rows.filter((r) => needsUpdate(r.policy) > 0).length;

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteGuardrailPolicy(deleteTarget);
      setRows((prev) => prev.filter((r) => r.name !== deleteTarget));
      toast({ title: "Policy deleted", description: deleteTarget });
    } catch (e: any) {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleDuplicate = async (name: string) => {
    try {
      const policy = normalizeLoadedPolicy(await getGuardrailPolicy(name), name);
      setDraft({
        ...policy,
        name: `${policy.name}-copy`,
        description: policy.description || `Copied from ${policy.name}`,
      });
      setHasUnsavedChanges(true);
      setLocation("/guardrails/policies/new");
    } catch (e: any) {
      toast({ title: "Duplicate failed", description: e.message, variant: "destructive" });
    }
  };

  const startNew = () => {
    setDraft(defaultPolicy());
    setHasUnsavedChanges(false);
    setLocation("/guardrails/policies/new");
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={IconShield}
        title="Guardrail Policies"
        description="Policies decide what content is allowed through search requests and responses."
        actions={
          <>
            <Button variant="outline" size="sm" className="h-9 min-w-[8.5rem] justify-center" onClick={refresh} disabled={refreshing || loading}>
              <IconRefresh className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </Button>
            <Button size="sm" className="h-9" onClick={startNew} disabled={!serviceHealthy}>
              <IconAdd className="mr-2 h-4 w-4" />
              New Policy
            </Button>
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={IconShield} label="Total policies" value={loading ? "—" : stats.total} tone="primary" />
        <StatCard
          icon={IconSliders}
          label="Request checks"
          hint="Checks on incoming queries (incl. Both)"
          value={loading ? "—" : stats.inputChecks}
          tone="blue"
        />
        <StatCard
          icon={IconBot}
          label="Response checks"
          hint="Checks on returned results (incl. Both)"
          value={loading ? "—" : stats.outputChecks}
          tone="purple"
        />
        <StatCard
          icon={IconWarning}
          label="Need updating"
          hint="Use a removed check or the removed flag mode"
          value={loading ? "—" : needsUpdateCount}
          tone={needsUpdateCount > 0 ? "amber" : "muted"}
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <IconWarning className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Failed to load policies</p>
            <p className="text-destructive/80">{error}</p>
          </div>
        </div>
      )}

      {!loading && rows.length === 0 && !error ? (
        <EmptyState
          icon={IconShield}
          title="No policies yet"
          description="Create your first guardrail policy to define the content checks it applies."
          action={
            <Button onClick={startNew} disabled={!serviceHealthy}>
              <IconAdd className="mr-2 h-4 w-4" />
              Create Policy
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-2 border-b bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium">
              Saved policies{" "}
              <span className="font-normal text-muted-foreground">
                ({filtered.length}
                {filtered.length !== rows.length ? ` of ${rows.length}` : ""})
              </span>
            </p>
            <div className="relative w-full sm:w-72">
              <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, description or check…"
                className="h-9 pl-8"
                aria-label="Search policies"
              />
            </div>
          </div>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
                <colgroup>
                  {COLUMNS.map((c) => (
                    <col key={c.key} style={{ width: c.width }} />
                  ))}
                </colgroup>
                <thead className="bg-muted/60">
                  <tr>
                    {COLUMNS.map((c) => (
                      <th
                        key={c.key}
                        scope="col"
                        className="border-b border-r px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-blue-700 last:border-r-0"
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i}>
                          {COLUMNS.map((c) => (
                            <td key={c.key} className="border-b border-r px-3 py-3 last:border-r-0">
                              <Skeleton className="h-4 w-full" />
                            </td>
                          ))}
                        </tr>
                      ))
                    : visible.map((row) => {
                        const legacy = needsUpdate(row.policy);
                        const directions = policyDirections(row.policy);
                        return (
                          <tr key={row.name} className="group align-middle odd:bg-background even:bg-muted/20 hover:bg-primary/5">
                            <td className="border-b border-r px-3 py-2.5">
                              <button
                                type="button"
                                className="block max-w-full truncate text-left font-medium text-primary hover:underline"
                                onClick={() => onEdit(row.name)}
                                title={row.name}
                              >
                                {row.name}
                              </button>
                              {row.error ? (
                                <p className="truncate text-xs text-destructive" title={row.error}>{row.error}</p>
                              ) : row.description ? (
                                <p className="truncate text-xs text-muted-foreground" title={row.description}>
                                  {row.description}
                                </p>
                              ) : null}
                            </td>
                            <td className="border-b border-r px-3 py-2.5">
                              {!row.policy ? (
                                row.error ? <span className="text-xs text-muted-foreground">—</span> : <Skeleton className="h-5 w-32" />
                              ) : row.policy.config.checks.length === 0 ? (
                                <span className="text-xs text-muted-foreground">No checks</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {row.policy.config.checks.map((c, i) => {
                                    const m = checkMeta(c.check_type);
                                    const Icon = m.icon;
                                    return (
                                      <Hint key={`${c.check_type}-${i}`} content={`${c.check_type} · ${c.mode} · ${c.direction}`}>
                                      <span
                                        className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px]", m.bg)}
                                      >
                                        <Icon className={cn("h-3 w-3", m.text)} />
                                        {c.check_type}
                                        <span className="text-muted-foreground">· {c.mode}</span>
                                      </span>
                                      </Hint>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="border-b border-r px-3 py-2.5">
                              {directions.length === 0 ? (
                                <span className="text-xs text-muted-foreground">—</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {directions.map((d) => (
                                    <Badge key={d} variant="secondary" className="text-xs">
                                      {d === "input" ? "Request" : "Response"}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="border-b border-r px-3 py-2.5">
                              {!row.policy ? (
                                <span className="text-xs text-muted-foreground">—</span>
                              ) : legacy > 0 ? (
                                <Hint content="Open the policy to fix the highlighted checks">
                                <button
                                  type="button"
                                  onClick={() => onEdit(row.name)}
                                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                                >
                                  <IconWarning className="h-3 w-3" />
                                  Needs update
                                </button>
                                </Hint>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                  Ready
                                </span>
                              )}
                            </td>
                            <td className="border-b px-3 py-2.5 text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions for ${row.name}`}>
                                    <IconMoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem onClick={() => onEdit(row.name)}>
                                    <IconEdit className="mr-2 h-4 w-4" /> Edit
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleDuplicate(row.name)}>
                                    <IconCopy className="mr-2 h-4 w-4" /> Duplicate
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => setLocation("/guardrails/test")}>
                                    <IconTest className="mr-2 h-4 w-4" /> Test
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => setDeleteTarget(row.name)}
                                  >
                                    <IconDelete className="mr-2 h-4 w-4" /> Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </td>
                          </tr>
                        );
                      })}
                  {!loading && visible.length === 0 && (
                    <tr>
                      <td colSpan={COLUMNS.length} className="px-3 py-8 text-center text-sm text-muted-foreground">
                        No policies match “{search}”.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <GuardrailsPager
              page={page}
              pageSize={pageSize}
              rowsOnPage={visible.length}
              total={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              disabled={loading}
            />
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete policy?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{deleteTarget}</strong>. Search APIs that use it
              will fail their guardrail check until they are pointed at another policy. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const TONES = {
  primary: "bg-primary/10 text-primary",
  blue: "bg-blue-500/10 text-blue-600",
  purple: "bg-purple-500/10 text-purple-600",
  amber: "bg-amber-500/15 text-amber-600",
  muted: "bg-muted text-muted-foreground",
} as const;

function StatCard({
  icon: Icon,
  label,
  value,
  tone,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  tone: keyof typeof TONES;
  hint?: string;
}) {
  return (
    <Card title={hint}>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", TONES[tone])}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold tracking-tight">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export default PoliciesListPage;
