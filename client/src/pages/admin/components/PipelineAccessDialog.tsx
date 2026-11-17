import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ResizableTableHead } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import type { UserItem } from "@/types/auth";

const DEFAULT_COLUMN_WIDTHS = {
  name: 220,
  status: 110,
  changedBy: 140,
  changedAt: 180,
  action: 100,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const extractPipelineName = (item: unknown): string => {
  if (typeof item === "string") {
    return item.trim();
  }

  if (!isRecord(item)) {
    return "";
  }

  const candidates = [
    item.template_name,
    item.pipeline_name,
    item.process_name,
    item.name,
    item.dag_id,
    item.pipeline,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return "";
};

const normalizePipelineNames = (payload: unknown, onlyActive = false): string[] => {
  if (Array.isArray(payload)) {
    const names = payload
      .filter((item) => {
        if (!onlyActive || !isRecord(item)) return true;
        const isActive = item.is_active ?? item.active;
        return isActive === true;
      })
      .map((item) => extractPipelineName(item))
      .filter((name): name is string => Boolean(name));

    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }

  if (!isRecord(payload)) {
    return [];
  }

  const sources = [
    payload.templates,
    payload.template_names,
    payload.pipelines,
    payload.processes,
    payload.grants,
    payload.data,
    payload.items,
    payload.results,
  ];

  for (const source of sources) {
    if (Array.isArray(source)) {
      return normalizePipelineNames(source, onlyActive);
    }
  }

  if (onlyActive) {
    const isActive = payload.is_active ?? payload.active;
    if (isActive !== undefined && isActive !== true) {
      return [];
    }
  }

  const direct = payload.template_name ?? payload.pipeline_name ?? payload.name;
  if (typeof direct === "string" && direct.trim()) {
    return [direct.trim()];
  }

  return [];
};

const formatGrantedAt = (value?: string): string => {
  if (!value) return "N/A";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const getErrorMessage = (payload: unknown, fallback: string): string => {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }

  const record = payload as Record<string, unknown>;
  const candidates = [record.detail, record.details, record.message, record.error];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }

    if (Array.isArray(candidate)) {
      const joined = candidate
        .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
        .filter(Boolean)
        .join(", ");
      if (joined.trim()) {
        return joined.trim();
      }
    }
  }

  return fallback;
};

const normalizeGrantedPipelineMap = (payload: unknown): Record<
  string,
  { grantedBy?: string; grantedAt?: string; status: "granted" | "revoked" }
> => {
  const grantMap: Record<
    string,
    { grantedBy?: string; grantedAt?: string; status: "granted" | "revoked" }
  > = {};

  const walk = (current: unknown): void => {
    if (Array.isArray(current)) {
      current.forEach(walk);
      return;
    }

    if (!isRecord(current)) {
      return;
    }

    const name = extractPipelineName(current);
    if (!name) {
      const nestedSources = [
        current.templates,
        current.template_names,
        current.pipelines,
        current.processes,
        current.grants,
        current.data,
        current.items,
        current.results,
      ];
      nestedSources.forEach((source) => walk(source));
      return;
    }

    const isActive = current.is_active ?? current.active;
    const grantedBy =
      (typeof current.last_changed_by === "string" && current.last_changed_by.trim()) ||
      (typeof current.lastChangedBy === "string" && current.lastChangedBy.trim()) ||
      (typeof current.granted_by === "string" && current.granted_by.trim()) ||
      (typeof current.grantedBy === "string" && current.grantedBy.trim()) ||
      (typeof current.created_by === "string" && current.created_by.trim()) ||
      undefined;

    const grantedAt =
      (typeof current.last_changed_at === "string" && current.last_changed_at.trim()) ||
      (typeof current.lastChangedAt === "string" && current.lastChangedAt.trim()) ||
      (typeof current.granted_at === "string" && current.granted_at.trim()) ||
      (typeof current.grantedAt === "string" && current.grantedAt.trim()) ||
      (typeof current.created_at === "string" && current.created_at.trim()) ||
      undefined;

    grantMap[name] = {
      grantedBy,
      grantedAt,
      status: isActive === false ? "revoked" : "granted",
    };
  };

  walk(payload);
  return grantMap;
};

const extractActionMetadata = (
  payload: unknown,
  pipelineName: string,
): { grantedBy?: string; grantedAt?: string } => {
  const metadata = normalizeGrantedPipelineMap(payload);
  return metadata[pipelineName] ?? Object.values(metadata)[0] ?? {};
};

export function PipelineAccessDialog({
  user,
  open,
  onOpenChange,
}: {
  user: UserItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const [entries, setEntries] = useState<
    Array<{
      name: string;
      status: "granted" | "revoked" | "not-granted";
      grantedBy?: string;
      grantedAt?: string;
    }>
  >([]);
  // Deployed instances per template (trigger-grant-picker-api): the grant is
  // per template, so instances are secondary text, never their own rows.
  const [instancesByTemplate, setInstancesByTemplate] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [columnWidths, setColumnWidths] = useState(DEFAULT_COLUMN_WIDTHS);
  const [isTableResized, setIsTableResized] = useState(false);
  const activeUserIdRef = useRef<number | string | null>(null);
  const loadRequestIdRef = useRef(0);
  const actionRequestIdRef = useRef(0);

  useEffect(() => {
    if (!open || !user) {
      activeUserIdRef.current = null;
      setEntries([]);
      setError("");
      setPendingName(null);
      setColumnWidths(DEFAULT_COLUMN_WIDTHS);
      setIsTableResized(false);
      return;
    }

    const currentUserId = user.user_id;
    activeUserIdRef.current = currentUserId;
    const requestId = ++loadRequestIdRef.current;
    let isMounted = true;

    const loadPipelineAccess = async () => {
      setLoading(true);
      setError("");
      const eligibleUrl = `${buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.TRIGGER_GRANTS.ELIGIBLE)}?user_id=${encodeURIComponent(String(currentUserId))}`;

      try {
        const [activeResponse, grantedResponse] = await Promise.all([
          fetch(eligibleUrl, {
            method: "GET",
            headers: { "Content-Type": "application/json", accept: "application/json" },
          }),
          fetch(
            `${buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.TRIGGER_GRANTS.LIST)}?user_id=${encodeURIComponent(String(currentUserId))}`,
            {
              method: "GET",
              headers: { "Content-Type": "application/json", accept: "application/json" },
            },
          ),
        ]);

        if (!activeResponse.ok) {
          throw new Error(`Unable to load active pipelines (${activeResponse.status}).`);
        }

        if (!grantedResponse.ok) {
          throw new Error(`Unable to load granted pipelines (${grantedResponse.status}).`);
        }

        const activeJson = await activeResponse.json();
        const grantedJson = await grantedResponse.json();

        const activeNames = normalizePipelineNames(activeJson);
        const instances: Record<string, string[]> = {};
        for (const t of Array.isArray(activeJson?.templates) ? activeJson.templates : []) {
          if (t && typeof t.template_name === "string") {
            instances[t.template_name] = Array.isArray(t.pipeline_names) ? t.pipeline_names : [];
          }
        }
        const grantedMeta = normalizeGrantedPipelineMap(grantedJson);
        const revokedNames = Object.entries(grantedMeta)
          .filter(([, meta]) => meta.status === "revoked")
          .map(([name]) => name);
        const combinedNames = Array.from(
          new Set([...activeNames, ...revokedNames]),
        ).sort((a, b) => a.localeCompare(b));

        if (isMounted && activeUserIdRef.current === currentUserId && requestId === loadRequestIdRef.current) {
          setInstancesByTemplate(instances);
          setEntries(
            combinedNames.map((name) => {
              const meta = grantedMeta[name];
              return {
                name,
                status: meta ? meta.status : "not-granted",
                grantedBy: meta?.grantedBy,
                grantedAt: meta?.grantedAt,
              };
            }),
          );
        }
      } catch (loadError) {
        const message =
          loadError instanceof Error ? loadError.message : "Failed to load pipeline access.";
        if (isMounted && activeUserIdRef.current === currentUserId && requestId === loadRequestIdRef.current) {
          setError(message);
        }
      } finally {
        if (isMounted && activeUserIdRef.current === currentUserId && requestId === loadRequestIdRef.current) {
          setLoading(false);
        }
      }
    };

    void loadPipelineAccess();

    return () => {
      isMounted = false;
    };
  }, [open, user]);

  const togglePipelineAccess = async (nextName: string, shouldGrant: boolean) => {
    if (!user) return;

    const currentUserId = user.user_id;
    const requestId = ++actionRequestIdRef.current;
    activeUserIdRef.current = currentUserId;

    const url = buildApiUrl(
      shouldGrant
        ? API_CONFIG.ENDPOINTS.PIPELINE.TRIGGER_GRANTS.GRANT
        : API_CONFIG.ENDPOINTS.PIPELINE.TRIGGER_GRANTS.REVOKE,
    );

    const payload = {
      user_id: currentUserId,
      template_name: nextName,
    };

    setPendingName(nextName);
    setError("");

    try {
      const response = await fetch(url, {
        method: shouldGrant ? "POST" : "DELETE",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const responseText = await response.text();

      if (!response.ok) {
        const parsed = JSON.parse(responseText || "{}") as Record<string, unknown>;
        throw new Error(
          getErrorMessage(parsed, `Unable to ${shouldGrant ? "grant" : "revoke"} pipeline access.`),
        );
      }

      let actionResponse: unknown = {};
      try {
        actionResponse = responseText ? JSON.parse(responseText) : {};
      } catch {
        actionResponse = {};
      }

      const actionMetadata = extractActionMetadata(actionResponse, nextName);
      const changedAt = actionMetadata.grantedAt ?? new Date().toISOString();

      setEntries((current) =>
        current.map((entry) => {
          if (entry.name !== nextName) {
            return entry;
          }

          return {
            ...entry,
            status: shouldGrant ? "granted" : "revoked",
            grantedBy: actionMetadata.grantedBy ?? "Admin",
            grantedAt: changedAt,
          };
        }),
      );

      if (activeUserIdRef.current === currentUserId && requestId === actionRequestIdRef.current) {
        toast({
          title: shouldGrant ? "Pipeline granted" : "Pipeline revoked",
          description: `${nextName} was ${shouldGrant ? "granted to" : "removed from"} ${user.username}.`,
        });
      }
    } catch (toggleError) {
      if (activeUserIdRef.current !== currentUserId || requestId !== actionRequestIdRef.current) {
        return;
      }

      const message =
        toggleError instanceof Error ? toggleError.message : "Unable to update pipeline access.";
      setError(message);
    } finally {
      if (activeUserIdRef.current === currentUserId && requestId === actionRequestIdRef.current) {
        setPendingName(null);
      }
    }
  };

  const handleColumnResize = (column: keyof typeof columnWidths, width: number) => {
    setIsTableResized(true);
    setColumnWidths((previous) => ({ ...previous, [column]: width }));
  };

  return (
    <Dialog open={open && !!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[820px]">
        <DialogHeader>
          <DialogTitle>Pipeline Access</DialogTitle>
          <DialogDescription>
            Manage active pipeline access for <span className="font-bold">{user?.username ?? "this user"}</span>
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-8 text-sm text-muted-foreground">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Loading active pipelines…
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-md border border-border bg-muted/20 px-3 py-8 text-sm text-muted-foreground">
            No API-trigger-enabled pipeline is deployed in this environment yet. Deploy a pipeline
            with API triggers enabled, then grant it here.
          </div>
        ) : (
          <div
            className={`max-h-[420px] overflow-y-auto rounded-md border border-border bg-background ${
              isTableResized ? "overflow-x-auto" : "overflow-x-hidden"
            }`}
          >
            <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
                <tr className="text-left text-muted-foreground">
                  <ResizableTableHead
                    width={columnWidths.name}
                    onResize={(width) => handleColumnResize("name", width)}
                    minWidth={180}
                  >
                    Pipeline
                  </ResizableTableHead>
                  <ResizableTableHead
                    width={columnWidths.status}
                    onResize={(width) => handleColumnResize("status", width)}
                    minWidth={110}
                  >
                    Status
                  </ResizableTableHead>
                  <ResizableTableHead
                    width={columnWidths.changedBy}
                    onResize={(width) => handleColumnResize("changedBy", width)}
                    minWidth={140}
                  >
                    Last changed by
                  </ResizableTableHead>
                  <ResizableTableHead
                    width={columnWidths.changedAt}
                    onResize={(width) => handleColumnResize("changedAt", width)}
                    minWidth={180}
                  >
                    Last changed at
                  </ResizableTableHead>
                  <ResizableTableHead
                    className="text-left"
                    width={columnWidths.action}
                    onResize={(width) => handleColumnResize("action", width)}
                    minWidth={100}
                  >
                    Action
                  </ResizableTableHead>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.name}
                    className={
                      entry.status === "granted"
                        ? "bg-emerald-50/30 align-top text-foreground"
                        : entry.status === "revoked"
                          ? "bg-amber-50/40 align-top text-foreground"
                          : "bg-background align-top text-foreground"
                    }
                  >
                    <td className="border-b border-border px-3 py-2.5 align-middle">
                      <span
                        className="block w-full truncate leading-snug font-medium"
                        title={entry.name}
                      >
                        {entry.name}
                      </span>
                      
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle">
                      <span
                        className={
                          entry.status === "granted"
                            ? "inline-flex w-fit whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700"
                            : entry.status === "revoked"
                              ? "inline-flex w-fit whitespace-nowrap rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800"
                              : "inline-flex w-fit whitespace-nowrap rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600"
                        }
                      >
                        {entry.status === "granted"
                          ? "Granted"
                          : entry.status === "revoked"
                            ? "Revoked"
                            : "Not granted"}
                      </span>
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle text-muted-foreground">
                      {entry.grantedBy ? (
                        <span className="block">{entry.grantedBy}</span>
                      ) : (
                        <span className="text-muted-foreground/80">—</span>
                      )}
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle text-muted-foreground">
                      {entry.grantedAt ? (
                        <span className="block whitespace-nowrap">{formatGrantedAt(entry.grantedAt)}</span>
                      ) : (
                        <span className="text-muted-foreground/80">—</span>
                      )}
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle text-left">
                      <Button
                        type="button"
                        variant={entry.status === "granted" ? "outline" : "default"}
                        size="sm"
                        className={
                          "h-8 w-[86px] justify-center px-3 " +
                          (entry.status === "granted"
                            ? "border border-red-500 bg-white text-red-600 hover:bg-red-50"
                            : "bg-blue-600 text-white hover:bg-blue-700")
                        }
                        onClick={() => togglePipelineAccess(entry.name, entry.status !== "granted")}
                        disabled={pendingName === entry.name}
                      >
                        {pendingName === entry.name
                          ? "Working..."
                          : entry.status === "granted"
                            ? "Revoke"
                            : "Grant"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
