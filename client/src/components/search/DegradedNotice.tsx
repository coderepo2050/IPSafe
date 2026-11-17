import { AlertTriangle, Info } from "lucide-react";

import {
  degradedReasonText,
  readDegraded,
  splitDegraded,
  type DegradedEntry,
} from "@/lib/searchDegraded";

export { readDegraded, type DegradedEntry };

/**
 * Shown once, near the results — not as a toast. `confidence_threshold_filtered`
 * is the API working as configured (informational); the others are faults that
 * leave the answer usable but weaker than normal.
 */
export function DegradedNotice({ entries }: { entries: DegradedEntry[] }) {
  if (entries.length === 0) return null;
  const { faults, filtered } = splitDegraded(entries);

  return (
    <div className="space-y-2" data-testid="search-degraded-notice">
      {faults.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">These results are weaker than normal</p>
            <ul className="list-disc space-y-0.5 pl-4 text-xs">
              {faults.map((e, i) => (
                <li key={`${e.reason}-${i}`}>{degradedReasonText(e)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {filtered.map((e, i) => (
        <div
          key={`filtered-${i}`}
          className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
        >
          <Info className="h-3.5 w-3.5 shrink-0" />
          {typeof e.count === "number" ? e.count : "Some"} result{e.count === 1 ? "" : "s"} below your confidence threshold
          {e.count === 1 ? " was" : " were"} withheld.
        </div>
      ))}
    </div>
  );
}
