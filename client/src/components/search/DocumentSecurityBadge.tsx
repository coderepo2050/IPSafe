import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import {
  DOCUMENT_SECURITY_TEXT,
  isDocumentSecurity,
  readDocumentSecurity,
  type DocumentSecurity,
} from "@/lib/documentSecurity";

export { isDocumentSecurity, type DocumentSecurity };

/**
 * Three distinct looks. `unknown` behaves like enforced on the backend, so it is
 * never drawn as "not enforced" — and kept visually distinct from both. On dev
 * most APIs are `unknown`, so it is a normal state, not an edge case.
 */
const STATE_CLASS: Record<DocumentSecurity, string> = {
  enforced: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
  not_enforced: "border-red-300 bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300",
  unknown: "border-slate-300 bg-slate-50 text-slate-700 dark:bg-slate-500/10 dark:text-slate-300",
};

export function DocumentSecurityBadge({
  state,
  className,
}: {
  state: DocumentSecurity;
  className?: string;
}) {
  const s = { ...DOCUMENT_SECURITY_TEXT[state], className: STATE_CLASS[state] };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          className={cn("whitespace-nowrap text-[11px] font-medium", s.className, className)}
          data-testid={`doc-security-${state}`}
        >
          {s.label}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">{s.meaning}</TooltipContent>
    </Tooltip>
  );
}

/** Placement 2 — the stored value of a published API. Renders nothing on 404 / error. */
export function ApiDocumentSecurityBadge({ apiName, className }: { apiName: string; className?: string }) {
  const { data } = useQuery({
    queryKey: ["search-api", "document-security", apiName],
    queryFn: async (): Promise<DocumentSecurity | null> => {
      const res = await fetch(`/api/search-api/${encodeURIComponent(apiName)}/document-security`);
      if (!res.ok) return null;
      return readDocumentSecurity(await res.json());
    },
    enabled: Boolean(apiName),
    staleTime: 5 * 60 * 1000,
  });
  if (!data) return null;
  return <DocumentSecurityBadge state={data} className={className} />;
}

/**
 * Placement 1 — the create form, once a pipeline is chosen. The backend
 * guarantees the saved API reports the same value stated here.
 */
export function PipelineDocumentSecurityNotice({ pipelineName }: { pipelineName: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["search-api", "pipeline-document-security", pipelineName],
    queryFn: async (): Promise<DocumentSecurity | null> => {
      const res = await fetch(
        `/api/search-api/pipeline-document-security?pipeline_name=${encodeURIComponent(pipelineName)}`,
      );
      if (!res.ok) return null;
      return readDocumentSecurity(await res.json());
    },
    enabled: Boolean(pipelineName),
    staleTime: 60 * 1000,
  });
  if (!pipelineName || isLoading || !data) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <DocumentSecurityBadge state={data} />
      <span>{DOCUMENT_SECURITY_TEXT[data].meaning}</span>
    </div>
  );
}
