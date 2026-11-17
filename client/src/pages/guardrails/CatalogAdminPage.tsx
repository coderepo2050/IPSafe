/**
 * CatalogAdminPage (Screen E) — registry overlay admin for guardrail checks.
 * Inline edit: enabled toggle, display_order, group_label, label, help, scope.
 * "Sync from service" captures newly shipped engines. Since 2026-09-10 sync no
 * longer switches them on: they arrive disabled (`captured_not_offered`) and are
 * highlighted here until an admin turns them on and saves the row.
 */
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { IconRefresh, IconSliders, IconWarning, IconCheck, IconSave, IconInfo } from "@/lib/icons";
import type { RegistryRow } from "./types";
import { fetchRegistry, updateRegistryRow, syncRegistry, type SyncSummary } from "./guardrailsApi";
import { checkMeta } from "./checkMeta";
import { isRegistryRowDirty, rowsWaitingAfterSync } from "./guardrailsTable";
import { SectionHeader } from "./components/SectionHeader";
import { useGuardrails } from "./GuardrailsContext";
import { Hint } from "./components/Hint";

const COLUMNS = [
  { key: "check", label: "Check type", width: "170px" },
  { key: "enabled", label: "Offered", width: "90px", center: true },
  { key: "order", label: "Order", width: "80px" },
  { key: "label", label: "Label", width: "170px" },
  { key: "group", label: "Group", width: "160px" },
  { key: "scope", label: "Scope", width: "110px" },
  { key: "help", label: "Help text", width: "320px" },
  { key: "save", label: "", width: "110px" },
] as const;

export function CatalogAdminPage() {
  const { refreshHealth } = useGuardrails();
  const [rows, setRows] = useState<RegistryRow[]>([]);
  /** Last saved copy of each row — drives the "unsaved" marker. */
  const [original, setOriginal] = useState<Record<string, RegistryRow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncSummary | null>(null);
  /** Check types found by the last sync that are still switched off. */
  const [waiting, setWaiting] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [saveStatus, setSaveStatus] = useState<Record<string, { kind: "ok" | "error"; message?: string }>>({});

  const applyRows = (items: RegistryRow[]) => {
    setRows(items);
    setOriginal(Object.fromEntries(items.map((r) => [r.check_type, r])));
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRegistry();
      applyRows(res.items || []);
    } catch (e: any) {
      setError(e.message || "Failed to load registry");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    setError(null);
    try {
      const res = await syncRegistry();
      setSyncResult(res);
      const fresh = await fetchRegistry().then((r) => r.items || []).catch(() => null);
      if (fresh) applyRows(fresh);
      setWaiting(new Set(rowsWaitingAfterSync(res, fresh ?? rows)));
    } catch (e: any) {
      setError(e.message || "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const updateRow = (checkType: string, patch: Partial<RegistryRow>) => {
    setRows((prev) => prev.map((r) => (r.check_type === checkType ? { ...r, ...patch } : r)));
  };

  const clearStatus = (key: string) =>
    setSaveStatus((p) => {
      const n = { ...p };
      delete n[key];
      return n;
    });

  const saveRow = async (row: RegistryRow) => {
    const key = row.check_type;
    setSaving((p) => ({ ...p, [key]: true }));
    clearStatus(key);
    try {
      await updateRegistryRow(row);
      setOriginal((p) => ({ ...p, [key]: row }));
      setSaveStatus((p) => ({ ...p, [key]: { kind: "ok" } }));
      if (row.enabled) {
        setWaiting((prev) => {
          if (!prev.has(key)) return prev;
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
      // The policy editor's check list comes from the catalog — refresh it.
      refreshHealth();
      setTimeout(() => clearStatus(key), 2000);
    } catch (e: any) {
      setSaveStatus((p) => ({ ...p, [key]: { kind: "error", message: e?.message || "Save failed" } }));
    } finally {
      setSaving((p) => ({ ...p, [key]: false }));
    }
  };

  const dirtyCount = useMemo(
    () => rows.filter((r) => isRegistryRowDirty(r, original[r.check_type])).length,
    [rows, original],
  );

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={IconSliders}
        title="Catalog Admin"
        description="Choose which checks policies can use, and how they are labelled and ordered. Each engine still owns its settings."
        actions={
          <>
            {syncResult && (
              <span className="text-xs text-muted-foreground">
                {syncResult.added} new
                {syncResult.total !== null ? ` · ${syncResult.total} checks in service` : ""}
              </span>
            )}
            <Button variant="outline" size="sm" className="h-9 min-w-[9rem] justify-center" onClick={handleSync} disabled={syncing || loading}>
              <IconRefresh className={cn("mr-2 h-4 w-4", syncing && "animate-spin")} />
              {syncing ? "Syncing..." : "Sync from service"}
            </Button>
            <Hint content="Reload registry" wrap>
              <Button
                variant="outline"
                size="sm"
                className="h-9 min-w-[8.5rem] justify-center"
                onClick={load}
                disabled={loading}
                aria-label={loading ? "Refreshing registry" : "Reload registry"}
              >
                <IconRefresh className={cn("mr-2 h-4 w-4", loading && "animate-spin")} />
                {loading ? "Refreshing..." : "Refresh registry"}
              </Button>
            </Hint>
          </>
        }
      />

      {syncResult && syncResult.waitingCount > 0 && waiting.size > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {waiting.size} new check{waiting.size === 1 ? "" : "s"} found. Turn {waiting.size === 1 ? "it" : "them"} on
            below and save the row to offer {waiting.size === 1 ? "it" : "them"} in policies.
          </span>
        </div>
      )}
      {syncResult && syncResult.waitingCount === 0 && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
          <IconCheck className="h-4 w-4 shrink-0" />
          Sync complete — no new checks waiting to be turned on.
        </div>
      )}
      {dirtyCount > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          <IconInfo className="h-4 w-4 shrink-0 text-primary" />
          {dirtyCount} row{dirtyCount === 1 ? " has" : "s have"} unsaved changes — press Save on each row.
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <IconWarning className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!loading && rows.length === 0 ? (
        <EmptyState
          icon={IconSliders}
          title="Registry is empty"
          description="Click 'Sync from service' to onboard engines from the guardrail service."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1210px] table-fixed border-collapse text-sm">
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
                      className={cn(
                        "border-b border-r px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-blue-700 last:border-r-0",
                        "center" in c && c.center && "text-center",
                      )}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        {COLUMNS.map((c) => (
                          <td key={c.key} className="border-b border-r px-3 py-3 last:border-r-0">
                            <Skeleton className="h-5 w-full" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : rows.map((row) => {
                      const key = row.check_type;
                      const isSaving = saving[key];
                      const status = saveStatus[key];
                      const isWaiting = waiting.has(key);
                      const dirty = isRegistryRowDirty(row, original[key]);
                      const m = checkMeta(key);
                      const Icon = m.icon;
                      const cell = "border-b border-r px-3 py-2";
                      return (
                        <tr
                          key={key}
                          className={cn(
                            "align-middle odd:bg-background even:bg-muted/20",
                            isWaiting && "!bg-amber-500/10",
                            dirty && !isWaiting && "!bg-primary/5",
                          )}
                        >
                          <td className={cell} title={key}>
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded", m.bg)}>
                                <Icon className={cn("h-3.5 w-3.5", m.text)} />
                              </span>
                              <span className="truncate font-mono text-xs font-semibold">{key}</span>
                            </span>
                            {isWaiting && (
                              <Badge variant="outline" className="mt-1 border-amber-500 text-[10px] text-amber-700 dark:text-amber-300">
                                New — turn on
                              </Badge>
                            )}
                          </td>
                          <td className={cn(cell, "text-center")}>
                            <Switch
                              checked={row.enabled}
                              onCheckedChange={(v) => updateRow(key, { enabled: v })}
                              aria-label={`Offer ${key} in policies`}
                            />
                          </td>
                          <td className={cell}>
                            <Input
                              type="number"
                              min={0}
                              value={row.display_order ?? ""}
                              onChange={(e) =>
                                updateRow(key, {
                                  display_order: e.target.value ? parseInt(e.target.value, 10) : undefined,
                                })
                              }
                              className="h-8 w-full text-xs"
                              aria-label={`${key} display order`}
                            />
                          </td>
                          <td className={cell}>
                            <Input
                              value={row.label ?? ""}
                              onChange={(e) => updateRow(key, { label: e.target.value || undefined })}
                              placeholder={key}
                              className="h-8 w-full text-xs"
                              aria-label={`${key} label`}
                            />
                          </td>
                          <td className={cell}>
                            <Input
                              value={row.group_label ?? ""}
                              onChange={(e) => updateRow(key, { group_label: e.target.value || undefined })}
                              placeholder="Group label"
                              className="h-8 w-full text-xs"
                              aria-label={`${key} group`}
                            />
                          </td>
                          <td className={cell}>
                            <Input
                              value={row.scope ?? ""}
                              onChange={(e) => updateRow(key, { scope: e.target.value || undefined })}
                              placeholder="e.g. llm"
                              className="h-8 w-full text-xs"
                              aria-label={`${key} scope`}
                            />
                          </td>
                          <td className={cell} title={row.help ?? ""}>
                            <Input
                              value={row.help ?? ""}
                              onChange={(e) => updateRow(key, { help: e.target.value || undefined })}
                              placeholder="Describe this check for operators…"
                              className="h-8 w-full text-xs"
                              aria-label={`${key} help text`}
                            />
                          </td>
                          <td className="border-b px-3 py-2">
                            <Hint content={status?.kind === "error" ? status.message : dirty ? "Save this row" : "No changes"} wrap>
                              <Button
                                size="sm"
                                variant={status?.kind === "error" ? "destructive" : dirty ? "default" : "outline"}
                                className={cn(
                                  "h-8 w-full text-xs",
                                  status?.kind === "ok" && "border-emerald-500 text-emerald-600",
                                )}
                                onClick={() => saveRow(row)}
                                disabled={isSaving || (!dirty && status?.kind !== "error")}
                              >
                                {status?.kind === "ok" ? (
                                  <><IconCheck className="mr-1 h-3.5 w-3.5" />Saved</>
                                ) : status?.kind === "error" ? (
                                  <><IconWarning className="mr-1 h-3.5 w-3.5" />Retry</>
                                ) : (
                                  <><IconSave className="mr-1 h-3.5 w-3.5" />{isSaving ? "Saving" : "Save"}</>
                                )}
                              </Button>
                            </Hint>
                            {status?.kind === "error" && status.message && (
                              <p className="mt-1 truncate text-[10px] text-destructive" title={status.message}>
                                {status.message}
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export default CatalogAdminPage;
