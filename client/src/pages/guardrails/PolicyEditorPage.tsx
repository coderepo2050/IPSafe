import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/hooks/use-toast";
import {
  IconSave,
  IconArrowLeft,
  IconEye,
  IconEyeOff,
  IconAdd,
  IconWarning,
  IconCheck,
  IconInfo,
} from "@/lib/icons";
import type { GuardrailCatalog, GuardrailPolicy, GuardrailCheck } from "./types";
import {
  createGuardrailPolicy,
  getGuardrailPolicy,
  guardrailsLog,
  listGuardrailPolicies,
  updateGuardrailPolicy,
  listLlmConnectionProfiles,
  type ApiError,
} from "./guardrailsApi";
import {
  defaultPolicy,
  defaultCheckFromEngine,
  mergeCatalog,
  normalizeLoadedPolicy,
  toSavePayload,
  findLegacyIssues,
  checkIndexFromField,
} from "./guardrailsCatalog";
import { useGuardrails } from "./GuardrailsContext";
import { validatePolicy } from "./guardrailsValidation";
import { CheckEditorCard } from "./components/CheckEditorCard";
import { CheckGalleryModal } from "./components/CheckGalleryModal";
import { SectionHeader } from "./components/SectionHeader";
import { Badge } from "@/components/ui/badge";
import { Hint } from "./components/Hint";

interface PolicyEditorPageProps {
  serviceHealthy: boolean;
  catalog: GuardrailCatalog | null;
}

export function PolicyEditorPage({ serviceHealthy, catalog }: PolicyEditorPageProps) {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const { draft, setDraft, hasUnsavedChanges, setHasUnsavedChanges, resetDraft } = useGuardrails();
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [llmProfiles, setLlmProfiles] = useState<{ name: string }[]>([]);
  const [existingNames, setExistingNames] = useState<Set<string>>(new Set());
  const [galleryOpen, setGalleryOpen] = useState(false);
  /** Save errors from the backend, placed on the check they name when possible. */
  const [serverErrors, setServerErrors] = useState<{ byCheck: Record<number, string[]>; general: string[] }>({
    byCheck: {},
    general: [],
  });

  const engines = useMemo(() => mergeCatalog(catalog), [catalog]);
  const nextKeyRef = useRef(0);
  const checkKeys = useRef<number[]>([]);

  const [match, params] = useRoute("/guardrails/policies/:name/edit");
  const editName = match ? params.name : undefined;
  const isNewRoute = location === "/guardrails/policies/new";

  // Load existing names for validation
  useEffect(() => {
    listGuardrailPolicies()
      .then((res) => {
        setExistingNames(new Set((res.profiles || []).map((p) => p.name)));
      })
      .catch(() => {});
    listLlmConnectionProfiles()
      .then((res) => {
        setLlmProfiles((res.profiles || []).map((p) => ({ name: p.name })));
      })
      .catch(() => {});
  }, []);

  // Hydrate edit mode
  useEffect(() => {
    setAttempted(false);
    setServerErrors({ byCheck: {}, general: [] });
    if (editName) {
      setLoading(true);
      getGuardrailPolicy(editName)
        .then((policy) => {
          // Legacy fail_mode / fail_open_on_timeout are dropped here on purpose.
          const normalized = normalizeLoadedPolicy(policy, editName);
          const checks = normalized.config.checks;
          // Assign stable keys per check row
          checkKeys.current = checks.map(() => nextKeyRef.current++);
          setDraft(normalized);
          setIsEditing(true);
          setHasUnsavedChanges(false);
        })
        .catch((e) => {
          setStatus({ type: "error", message: e.message || "Failed to load policy" });
        })
        .finally(() => setLoading(false));
    } else if (isNewRoute && !hasUnsavedChanges) {
      const p = defaultPolicy();
      checkKeys.current = [];
      setDraft(p);
      setIsEditing(false);
    }
  }, [editName, isNewRoute]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasUnsavedChanges]);

  // Checks saved before the V1 scope reduction (retired type / "flag" mode).
  const legacyIssues = useMemo(
    () => findLegacyIssues(draft.config.checks, engines),
    [draft.config.checks, engines],
  );
  const legacyCount = Object.keys(legacyIssues).length;

  const trimmedName = (draft.name ?? "").trim();
  const nameConflict = !isEditing && trimmedName && existingNames.has(trimmedName);

  const validation = useMemo(
    () => validatePolicy(draft, existingNames, isEditing),
    [draft, existingNames, isEditing],
  );
  // Show inline errors only after a save attempt so a fresh form isn't all red.
  const showErrors = attempted;

  const setField = (patch: Partial<GuardrailPolicy>) => {
    setDraft({ ...draft, ...patch });
    setHasUnsavedChanges(true);
  };

  const setConfig = (patch: Partial<GuardrailPolicy["config"]>) => {
    setDraft({ ...draft, config: { ...draft.config, ...patch } });
    setHasUnsavedChanges(true);
  };

  const setCheck = (index: number, check: GuardrailPolicy["config"]["checks"][0]) => {
    const checks = [...draft.config.checks];
    checks[index] = check;
    setConfig({ checks });
    if (serverErrors.byCheck[index]) {
      const byCheck = { ...serverErrors.byCheck };
      delete byCheck[index];
      setServerErrors({ ...serverErrors, byCheck });
    }
  };

  // Server errors are addressed by position, so any reorder/removal makes them stale.
  const clearCheckServerErrors = () => setServerErrors((prev) => ({ ...prev, byCheck: {} }));

  const addCheckFromEngine = useCallback((engine: typeof engines[0]) => {
    const newCheck = defaultCheckFromEngine(engine);
    checkKeys.current = [...checkKeys.current, nextKeyRef.current++];
    setConfig({ checks: [...draft.config.checks, newCheck] });
  }, [draft.config.checks]);

  const removeCheck = (index: number) => {
    const checks = draft.config.checks.filter((_, i) => i !== index);
    checkKeys.current = checkKeys.current.filter((_, i) => i !== index);
    setConfig({ checks });
    clearCheckServerErrors();
  };

  const moveCheck = (index: number, direction: -1 | 1) => {
    const nextChecks = [...draft.config.checks];
    const nextKeys = [...checkKeys.current];
    const target = index + direction;
    if (target < 0 || target >= nextChecks.length) return;
    [nextChecks[index], nextChecks[target]] = [nextChecks[target], nextChecks[index]];
    [nextKeys[index], nextKeys[target]] = [nextKeys[target], nextKeys[index]];
    checkKeys.current = nextKeys;
    setConfig({ checks: nextChecks });
    clearCheckServerErrors();
  };

  const handleSave = async () => {
    setAttempted(true);
    if (legacyCount > 0) {
      setStatus({
        type: "error",
        message: `${legacyCount} check${legacyCount === 1 ? " needs" : "s need"} updating before this policy can be saved — see the highlighted checks.`,
      });
      return;
    }
    if (!validation.ok) {
      setStatus({
        type: "error",
        message:
          validation.summary.length === 1
            ? validation.summary[0]
            : `Please fix ${validation.summary.length} validation issue${validation.summary.length === 1 ? "" : "s"} before saving.`,
      });
      return;
    }

    const body = toSavePayload(draft);

    setSaving(true);
    setStatus(null);
    setServerErrors({ byCheck: {}, general: [] });
    const action = isEditing ? "update" : "create";
    guardrailsLog("editor", `${action} policy "${body.name}" (${body.config.checks.length} checks)`);
    try {
      if (isEditing) {
        await updateGuardrailPolicy(body);
      } else {
        await createGuardrailPolicy(body);
      }
      guardrailsLog("editor", `${action} succeeded for "${body.name}"`);
      setHasUnsavedChanges(false);
      setStatus({ type: "success", message: `Saved "${body.name}"` });
      setExistingNames((prev) => new Set(Array.from(prev).concat(body.name)));
      if (!isEditing) {
        setIsEditing(true);
      }
    } catch (e: unknown) {
      const err = e as ApiError;
      guardrailsLog("editor", `${action} failed for "${body.name}": ${err.message}`, err.fieldErrors);
      const fieldErrors = err.fieldErrors ?? [];
      if (fieldErrors.length > 0) {
        // Put each message on the check card it names; the rest go to the banner.
        const byCheck: Record<number, string[]> = {};
        const general: string[] = [];
        for (const fe of fieldErrors) {
          const i = checkIndexFromField(fe.field);
          if (i !== null && i < body.config.checks.length) (byCheck[i] ||= []).push(fe.message);
          else general.push(fe.message);
        }
        setServerErrors({ byCheck, general });
        const onCards = fieldErrors.length - general.length;
        setStatus({
          type: "error",
          message:
            onCards > 0
              ? `Save failed — ${fieldErrors.length} problem${fieldErrors.length === 1 ? "" : "s"} found. See the highlighted checks.`
              : "Save failed.",
        });
      } else {
        setStatus({ type: "error", message: err.message || "Save failed" });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBack = () => {
    setLocation("/guardrails/policies");
  };

  const saveBlocked = saving || !serviceHealthy || Boolean(nameConflict) || legacyCount > 0;

  // Ctrl/Cmd+S saves, like any editor — but never while the button is disabled.
  const saveRef = useRef<() => void>(() => {});
  saveRef.current = () => {
    if (saveBlocked) setAttempted(true);
    else void handleSave();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const jsonPayload = useMemo(() => JSON.stringify(toSavePayload(draft), null, 2), [draft]);

  if (loading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        leading={
          <Button variant="outline" size="icon" onClick={handleBack} className="h-9 w-9 shrink-0" aria-label="Back to policies">
            <IconArrowLeft className="h-4 w-4" />
          </Button>
        }
        title={
          <span className="flex items-center gap-2">
            {isEditing ? `Edit policy: ${draft.name}` : "Create Policy"}
            {hasUnsavedChanges && (
              <Badge variant="outline" className="border-amber-500/60 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                Unsaved changes
              </Badge>
            )}
          </span>
        }
        description={
          isEditing
            ? "Update the policy details and checks below. Ctrl+S saves."
            : "Name the policy, then add the checks it applies. Ctrl+S saves."
        }
        actions={
          <>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setShowJson((v) => !v)}>
              {showJson ? <IconEyeOff className="mr-2 h-4 w-4" /> : <IconEye className="mr-2 h-4 w-4" />}
              {showJson ? "Hide JSON" : "Show JSON"}
            </Button>
            <Hint content={legacyCount > 0 ? "Fix the highlighted checks before saving" : undefined} wrap>
              <Button
                size="sm"
                className="h-9"
                onClick={handleSave}
                disabled={saveBlocked}
              >
                <IconSave className="mr-2 h-4 w-4" />
                {saving ? "Saving..." : "Save Policy"}
              </Button>
            </Hint>
          </>
        }
      />

      {status && (
        <div
          className={cn(
            "rounded-md border p-3 text-sm flex items-center gap-2",
            status.type === "success"
              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700"
              : "border-destructive/50 bg-destructive/10 text-destructive",
          )}
        >
          {status.type === "success" ? <IconCheck className="h-4 w-4 shrink-0" /> : <IconWarning className="h-4 w-4 shrink-0" />}
          <div className="space-y-1">
            <p>{status.message}</p>
            {status.type === "error" && serverErrors.general.length > 0 && (
              <ul className="space-y-0.5 text-xs">
                {serverErrors.general.map((m, i) => <li key={i}>• {m}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}

      {legacyCount > 0 && (
        <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <IconWarning className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            This policy was saved before the guardrail check set changed.{" "}
            {legacyCount} check{legacyCount === 1 ? " uses" : "s use"} a removed check type or mode.
            Update or remove {legacyCount === 1 ? "it" : "them"} below to save.
          </span>
        </div>
      )}

      {nameConflict && (
        <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-700 flex items-center gap-2">
          <IconWarning className="h-4 w-4" />
          A policy named "{draft.name}" already exists. Save will update the existing policy.
        </div>
      )}

      <div className={cn("grid grid-cols-1 gap-4", showJson && "lg:grid-cols-3")}>
        <div className={cn("space-y-4", showJson && "lg:col-span-2")}>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Policy details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="policy-name">
                  Policy name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="policy-name"
                  value={draft.name}
                  onChange={(e) => setField({ name: e.target.value })}
                  placeholder="my-policy"
                  disabled={isEditing}
                  aria-invalid={Boolean(showErrors && validation.name)}
                  className={cn(showErrors && validation.name && "border-destructive focus-visible:ring-destructive")}
                />
                {showErrors && validation.name && (
                  <p className="text-xs text-destructive">{validation.name}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="policy-description">Description</Label>
                <Input
                  id="policy-description"
                  value={draft.description || ""}
                  onChange={(e) => setField({ description: e.target.value })}
                  placeholder="What this policy protects"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="timeout">Timeout (ms)</Label>
                <p className="text-xs text-muted-foreground">How long screening may take before it counts as failed (1–60000).</p>
                <Input
                  id="timeout"
                  type="number"
                  min={1}
                  max={60000}
                  value={draft.config.timeout_ms}
                  onChange={(e) => setConfig({ timeout_ms: parseInt(e.target.value, 10) || 0 })}
                  aria-invalid={Boolean(showErrors && validation.timeout)}
                  className={cn(showErrors && validation.timeout && "border-destructive focus-visible:ring-destructive")}
                />
                {showErrors && validation.timeout && (
                  <p className="text-xs text-destructive">{validation.timeout}</p>
                )}
              </div>

              {/* Every screening failure fails closed — no per-policy outage choice. */}
              <div className="md:col-span-2 flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  If screening fails (the guardrail service is down or times out), the search is stopped.
                  Nothing is let through unscreened.
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Checks{draft.config.checks.length > 0 ? ` (${draft.config.checks.length})` : ""}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Checks run top-to-bottom. Redact before block within the same direction.
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {showErrors && validation.checksGeneral && (
                <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive">
                  <IconWarning className="h-4 w-4" />
                  {validation.checksGeneral}
                </div>
              )}
              {draft.config.checks.length === 0 && (
                <div className="rounded-lg border border-dashed py-10 text-center">
                  <p className="text-sm font-medium">No checks yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">Click "+ Add check" to browse the catalog.</p>
                </div>
              )}
              {draft.config.checks.map((check, index) => {
                const stableKey = checkKeys.current[index] ?? index;
                return (
                  <CheckEditorCard
                    key={stableKey}
                    index={index}
                    check={check}
                    catalog={catalog}
                    engines={engines}
                    llmProfiles={llmProfiles}
                    onChange={(c) => setCheck(index, c)}
                    onRemove={() => removeCheck(index)}
                    onMoveUp={() => moveCheck(index, -1)}
                    onMoveDown={() => moveCheck(index, 1)}
                    isFirst={index === 0}
                    isLast={index === draft.config.checks.length - 1}
                    errors={showErrors ? validation.checks[index] : undefined}
                    serverErrors={serverErrors.byCheck[index]}
                    legacyIssue={legacyIssues[index]}
                  />
                );
              })}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setGalleryOpen(true)}
                disabled={!catalog?.enabled || !serviceHealthy}
                className="w-full"
              >
                <IconAdd className="mr-2 h-4 w-4" />
                Add check
              </Button>
            </CardContent>
          </Card>

          <CheckGalleryModal
            open={galleryOpen}
            onOpenChange={setGalleryOpen}
            catalog={catalog}
            onSelect={addCheckFromEngine}
          />
        </div>

        {showJson && (
          <div className="space-y-4">
            <Card className="lg:sticky lg:top-4">
              <CardHeader>
                <CardTitle className="text-base">JSON preview</CardTitle>
                <p className="text-xs text-muted-foreground">Exactly what Save sends.</p>
              </CardHeader>
              <CardContent>
                <Textarea value={jsonPayload} readOnly rows={22} className="font-mono text-xs" />
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

export default PolicyEditorPage;
