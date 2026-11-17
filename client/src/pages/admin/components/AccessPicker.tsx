import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import { DocumentSecurityBadge } from "@/components/search/DocumentSecurityBadge";
import {
  grantSaveRequest,
  parseAccessRows,
  type AccessKind,
  type AccessRow,
} from "@/lib/accessGrants";

export type { AccessKind, AccessRow };

/**
 * One picker for both machine-account grant types — same interaction shape:
 * multi-select, pre-checked on edit, saved with ONE authoritative PUT.
 *
 *  - `pipeline` (service accounts): `GET /pipeline/trigger-grants/eligible` →
 *    `{templates: [{template_name, pipeline_names, granted}]}`. The grant is per
 *    TEMPLATE, so a template is the selectable row and its deployed instances
 *    are secondary text — never one checkbox per pipeline name.
 *  - `search-api` (consumer applications): `GET /search-api/consumer-grants/eligible`
 *    → `{search_apis: [{search_api_name, granted, document_security}]}`.
 *
 * The PUT body is the account's COMPLETE desired set: a shorter list revokes
 * what is missing, and an empty list revokes everything. That is why an edit
 * must always start from the `granted: true` rows, never from an empty
 * selection.
 */
function eligibleUrl(kind: AccessKind, userId?: string): string {
  const base = buildApiUrl(
    kind === "pipeline"
      ? API_CONFIG.ENDPOINTS.PIPELINE.TRIGGER_GRANTS.ELIGIBLE
      : API_CONFIG.ENDPOINTS.SEARCH_API.CONSUMER_GRANTS.ELIGIBLE,
  );
  return userId ? `${base}?user_id=${encodeURIComponent(userId)}` : base;
}

/** Backend refusals carry `detail` (string, or a 422 list) — surface it as is. */
async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    const d = body?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) {
      const msgs = d.map((i: any) => i?.msg).filter((m: unknown) => typeof m === "string");
      if (msgs.length) return msgs.join(". ");
    }
    if (typeof body?.message === "string") return body.message;
  } catch {
    /* non-JSON body */
  }
  return `${fallback} (${response.status})`;
}

/** Load eligible rows; with `userId` the rows carry pre-check state. */
export function useEligibleAccess(kind: AccessKind, userId: string | undefined, enabled: boolean) {
  const [rows, setRows] = useState<AccessRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(eligibleUrl(kind, userId), { headers: { accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error(await readError(res, "Unable to load the eligible list"));
        return res.json();
      })
      .then((payload) => {
        if (!cancelled) setRows(parseAccessRows(kind, payload));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load the eligible list");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, userId, enabled, reloadToken]);

  return { rows, loading, error, reload: () => setReloadToken((n) => n + 1) };
}

/** The single authoritative save. Throws with the backend's message on failure. */
export async function saveAccess(kind: AccessKind, userId: string, names: string[]): Promise<void> {
  const { url, body } = grantSaveRequest(kind, userId, names);
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  // A 422 on the pipeline PUT names the ineligible template; nothing was written.
  if (!res.ok) throw new Error(await readError(res, "Unable to save access"));
}

export function AccessPicker({
  kind,
  rows,
  selected,
  onChange,
  loading,
  error,
  disabled,
}: {
  kind: AccessKind;
  rows: AccessRow[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  loading: boolean;
  error: string;
  disabled?: boolean;
}) {
  const toggle = (name: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(name);
    else next.delete(name);
    onChange(next);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-6 text-sm text-muted-foreground">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        {kind === "pipeline" ? "Loading pipelines…" : "Loading search APIs…"}
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-border bg-muted/20 px-3 py-5 text-sm text-muted-foreground">
        {kind === "pipeline"
          ? "No API-trigger-enabled pipeline is deployed in this environment yet. Deploy a pipeline with API triggers enabled, then grant it here."
          : "No published search APIs are available to grant yet."}
      </div>
    );
  }

  return (
    <div className="max-h-[340px] overflow-y-auto rounded-md border border-border divide-y divide-border">
      {rows.map((row) => {
        const id = `access-${kind}-${row.name}`;
        const instances = row.instances ?? [];
        return (
          <label
            key={row.name}
            htmlFor={id}
            className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-muted/40"
          >
            <Checkbox
              id={id}
              checked={selected.has(row.name)}
              onCheckedChange={(c) => toggle(row.name, c === true)}
              disabled={disabled}
              className="mt-0.5"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium text-foreground" title={row.name}>{row.name}</span>
                {row.documentSecurity && <DocumentSecurityBadge state={row.documentSecurity} />}
              </div>
              {kind === "pipeline" && (
                <p className="truncate text-xs text-muted-foreground" title={instances.join(", ")}>
                  {instances.length} deployed instance{instances.length === 1 ? "" : "s"}
                  {instances.length > 0 && ` — ${instances.join(", ")}`}
                </p>
              )}
            </div>
          </label>
        );
      })}
    </div>
  );
}
