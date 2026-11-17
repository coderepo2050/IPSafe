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
import { DocumentSecurityBadge } from "@/components/search/DocumentSecurityBadge";
import { isDocumentSecurity, type DocumentSecurity } from "@/lib/documentSecurity";
import { ConsumerCredentialWarning } from "./ConsumerCredentialWarning";

const DEFAULT_COLUMN_WIDTHS = {
  name: 250,
  security: 190,
  status: 110,
  changedBy: 140,
  changedAt: 180,
  action: 100,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const extractApiName = (item: unknown): string => {
  if (typeof item === "string") {
    return item.trim();
  }

  if (!isRecord(item)) {
    return "";
  }

  const candidates = [
    item.search_api_name,
    item.searchApiName,
    item.api_name,
    item.apiName,
    item.name,
    item.search_api,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return "";
};

const normalizeApiEntries = (payload: unknown): Array<{
  name: string;
  status: "granted" | "revoked" | "not-granted";
  grantedBy?: string;
  grantedAt?: string;
  documentSecurity?: DocumentSecurity;
}> => {
  const entries: Array<{
    name: string;
    status: "granted" | "revoked" | "not-granted";
    grantedBy?: string;
    grantedAt?: string;
    documentSecurity?: DocumentSecurity;
  }> = [];

  const walk = (current: unknown): void => {
    if (Array.isArray(current)) {
      current.forEach(walk);
      return;
    }

    if (!isRecord(current)) {
      return;
    }

    const name = extractApiName(current);
    if (name) {
      const grantedValue =
        current.granted === true ||
        current.is_granted === true ||
        current.isGranted === true;

      const lastChangedBy =
        (typeof current.last_changed_by === "string" && current.last_changed_by.trim()) ||
        (typeof current.lastChangedBy === "string" && current.lastChangedBy.trim()) ||
        (typeof current.granted_by === "string" && current.granted_by.trim()) ||
        (typeof current.grantedBy === "string" && current.grantedBy.trim()) ||
        (typeof current.changed_by === "string" && current.changed_by.trim()) ||
        undefined;

      const lastChangedAt =
        (typeof current.last_changed_at === "string" && current.last_changed_at.trim()) ||
        (typeof current.lastChangedAt === "string" && current.lastChangedAt.trim()) ||
        (typeof current.granted_at === "string" && current.granted_at.trim()) ||
        (typeof current.grantedAt === "string" && current.grantedAt.trim()) ||
        (typeof current.changed_at === "string" && current.changed_at.trim()) ||
        undefined;

      const hasLastChangedMetadata = Boolean(lastChangedBy || lastChangedAt);

      let status: "granted" | "revoked" | "not-granted" = "not-granted";
      if (grantedValue === true) {
        status = "granted";
      } else if (grantedValue === false && hasLastChangedMetadata) {
        status = "revoked";
      }

      entries.push({
        name,
        status,
        grantedBy: hasLastChangedMetadata ? lastChangedBy : undefined,
        grantedAt: hasLastChangedMetadata ? lastChangedAt : undefined,
        // document-security-api-indicator: computed by the backend per API.
        documentSecurity: isDocumentSecurity(current.document_security)
          ? current.document_security
          : undefined,
      });
      return;
    }

    const nestedSources = [
      current.apis,
      current.search_apis,
      current.searchApis,
      current.data,
      current.items,
      current.results,
      current.grants,
    ];

    for (const source of nestedSources) {
      if (Array.isArray(source)) {
        source.forEach(walk);
      }
    }
  };

  walk(payload);

  return Array.from(
    new Map(entries.map((entry) => [entry.name, entry])).values(),
  ).sort((a, b) => a.name.localeCompare(b.name));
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

export function ApiAccessDialog({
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
      documentSecurity?: DocumentSecurity;
    }>
  >([]);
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

    const loadApiAccess = async () => {
      const eligibleUrl = `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.CONSUMER_GRANTS.ELIGIBLE)}?user_id=${encodeURIComponent(String(currentUserId))}`;
      setLoading(true);
      setError("");

      try {
        const response = await fetch(eligibleUrl, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            accept: "application/json",
          },
        });

        if (!response.ok) {
          throw new Error(`Unable to load API access (${response.status}).`);
        }

        const payload = await response.json();
        const nextEntries = normalizeApiEntries(payload);

        if (isMounted && activeUserIdRef.current === currentUserId && requestId === loadRequestIdRef.current) {
          setEntries(nextEntries);
        }
      } catch (loadError) {
        const message =
          loadError instanceof Error ? loadError.message : "Failed to load API access.";
        if (isMounted && activeUserIdRef.current === currentUserId && requestId === loadRequestIdRef.current) {
          setError(message);
        }
      } finally {
        if (isMounted && activeUserIdRef.current === currentUserId && requestId === loadRequestIdRef.current) {
          setLoading(false);
        }
      }
    };

    void loadApiAccess();

    return () => {
      isMounted = false;
    };
  }, [open, user]);

  const toggleApiAccess = async (nextName: string, shouldGrant: boolean) => {
    if (!user) return;

    const currentUserId = user.user_id;
    const requestId = ++actionRequestIdRef.current;
    activeUserIdRef.current = currentUserId;

    const url = buildApiUrl(
      shouldGrant
        ? API_CONFIG.ENDPOINTS.SEARCH_API.CONSUMER_GRANTS.GRANT
        : API_CONFIG.ENDPOINTS.SEARCH_API.CONSUMER_GRANTS.REVOKE,
    );

    const eligibleUrl = `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.CONSUMER_GRANTS.ELIGIBLE)}?user_id=${encodeURIComponent(String(currentUserId))}`;
    const payload = {
      user_id: currentUserId,
      search_api_name: nextName,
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
          getErrorMessage(parsed, `Unable to ${shouldGrant ? "grant" : "revoke"} API access.`),
        );
      }

      setEntries((previous) =>
        previous.map((entry) =>
          entry.name === nextName
            ? {
                ...entry,
                status: shouldGrant ? "granted" : "not-granted",
                grantedBy: shouldGrant ? entry.grantedBy ?? "Admin" : undefined,
                grantedAt: shouldGrant ? entry.grantedAt ?? new Date().toISOString() : undefined,
              }
            : entry,
        ),
      );

      try {
        const refreshed = await fetch(eligibleUrl, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            accept: "application/json",
          },
        });

        if (!refreshed.ok) {
          const parsed = await refreshed.json().catch(() => ({}));
          const message = getErrorMessage(parsed, "Unable to refresh API permission metadata.");
          throw new Error(message);
        }

        const refreshedPayload = await refreshed.json();

        if (activeUserIdRef.current === currentUserId && requestId === actionRequestIdRef.current) {
          setEntries(normalizeApiEntries(refreshedPayload));
        }
      } catch (refreshError) {
        if (activeUserIdRef.current !== currentUserId || requestId !== actionRequestIdRef.current) {
          return;
        }

        const message =
          refreshError instanceof Error ? refreshError.message : "Unable to refresh API permission metadata.";
        if (message && message !== "Unable to refresh API permission metadata.") {
          setError(message);
        }
      }

      if (activeUserIdRef.current === currentUserId && requestId === actionRequestIdRef.current) {
        toast({
          title: shouldGrant ? "API granted" : "API revoked",
          description: `${nextName} was ${shouldGrant ? "granted to" : "removed from"} ${user.username}.`,
        });
      }
    } catch (toggleError) {
      if (activeUserIdRef.current !== currentUserId || requestId !== actionRequestIdRef.current) {
        return;
      }

      const message =
        toggleError instanceof Error ? toggleError.message : "Unable to update API access.";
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
      <DialogContent className="w-[96vw] max-w-[1080px]">
        <DialogHeader>
          <DialogTitle>API Access</DialogTitle>
          <DialogDescription>
            Manage API access for <span className="font-bold">{user?.username ?? "this user"}</span>
          </DialogDescription>
        </DialogHeader>

        {/* Required verbatim (consumer-app-access-ui Ask 3): granting a
            non-enforcing API hands over its entire corpus. */}
        <ConsumerCredentialWarning />

        {error && (
          <div className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-8 text-sm text-muted-foreground">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Loading search APIs…
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-md border border-border bg-muted/20 px-3 py-8 text-sm text-muted-foreground">
            No APIs are available for this user.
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
                    minWidth={240}
                  >
                    API name
                  </ResizableTableHead>
                  <ResizableTableHead
                    width={columnWidths.security}
                    onResize={(width) => handleColumnResize("security", width)}
                    minWidth={120}
                  >
                    Document security
                  </ResizableTableHead>
                  <ResizableTableHead
                    width={columnWidths.status}
                    onResize={(width) => handleColumnResize("status", width)}
                    minWidth={120}
                  >
                    Status
                  </ResizableTableHead>
                  <ResizableTableHead
                    width={columnWidths.changedBy}
                    onResize={(width) => handleColumnResize("changedBy", width)}
                    minWidth={120}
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
                    <td className="border-b border-border px-3 py-2.5 align-middle whitespace-nowrap overflow-visible">
                      <span
                        className="block w-full truncate leading-snug font-medium"
                        title={entry.name}
                      >
                        {entry.name}
                      </span>
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle whitespace-nowrap overflow-visible">
                      {entry.documentSecurity ? (
                        <DocumentSecurityBadge state={entry.documentSecurity} />
                      ) : (
                        <span className="text-muted-foreground/80">—</span>
                      )}
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle whitespace-nowrap overflow-visible">
                      <span
                        className={
                          entry.status === "granted"
                            ? "inline-flex w-fit max-w-full whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700"
                            : entry.status === "revoked"
                              ? "inline-flex w-fit max-w-full whitespace-nowrap rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800"
                              : "inline-flex w-fit max-w-full whitespace-nowrap rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600"
                        }
                      >
                        {entry.status === "granted"
                          ? "Granted"
                          : entry.status === "revoked"
                            ? "Revoked"
                            : "Not granted"}
                      </span>
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle text-muted-foreground whitespace-nowrap overflow-visible">
                      {entry.grantedBy ? (
                        <span className="block leading-snug">{entry.grantedBy}</span>
                      ) : (
                        <span className="text-muted-foreground/80">—</span>
                      )}
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle text-muted-foreground whitespace-nowrap overflow-visible">
                      {entry.grantedAt ? (
                        <span className="block leading-snug">
                          {formatGrantedAt(entry.grantedAt)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/80">—</span>
                      )}
                    </td>

                    <td className="border-b border-border px-3 py-2.5 align-middle text-left whitespace-nowrap overflow-visible">
                      <Button
                        type="button"
                        variant={entry.status === "granted" ? "outline" : "default"}
                        size="sm"
                        className={
                          "h-8 w-[92px] justify-center px-3 " +
                          (entry.status === "granted"
                            ? "border-red-500 bg-white text-red-600 hover:bg-red-50"
                            : "bg-blue-600 text-white hover:bg-blue-700")
                        }
                        onClick={() => toggleApiAccess(entry.name, entry.status !== "granted")}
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
