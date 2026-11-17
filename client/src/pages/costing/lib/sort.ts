/**
 * Costing — Details table sorting (COST-35). Empty (`null`) groups always sink
 * to the bottom, whatever the direction.
 */
import type { GroupedRow } from "./api";
import { dimValueLabel, isEmptyValue } from "./format";

export type SortKey = string; // a dim, "events" or "last_seen"

export interface Sort {
  key: SortKey;
  dir: "asc" | "desc";
}

export function sortRows(rows: GroupedRow[], sort: Sort): GroupedRow[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sort.key === "events") return (a.events - b.events) * sign;
    if (sort.key === "last_seen") return String(a.last_seen ?? "").localeCompare(String(b.last_seen ?? "")) * sign;
    const ea = isEmptyValue(a[sort.key]);
    const eb = isEmptyValue(b[sort.key]);
    if (ea !== eb) return ea ? 1 : -1;
    return dimValueLabel(sort.key, a[sort.key]).localeCompare(dimValueLabel(sort.key, b[sort.key])) * sign;
  });
}
