/**
 * Costing — page state kept in the URL (COST-04 tab, COST-94 kind).
 * `?tab=details&kind=search`; defaults (Overview, Pipeline) are left out of the URL.
 */
import type { Kind } from "./api";

export const TABS = [
  { id: "overview", label: "Overview" },
  { id: "details", label: "Details" },
] as const;

export type TabId = (typeof TABS)[number]["id"];

export const isTab = (v: string | null): v is TabId => v === "overview" || v === "details";
export const isKind = (v: string | null): v is Kind => v === "pipeline" || v === "search";

/** Tab and kind from a query string; anything unknown falls back to the default. */
export function readUrlState(search: string): { tab: TabId; kind: Kind } {
  const url = new URLSearchParams(search);
  const tab = url.get("tab");
  const kind = url.get("kind");
  return { tab: isTab(tab) ? tab : "overview", kind: isKind(kind) ? kind : "pipeline" };
}

/** Apply a patch to a query string; `null` / empty removes the key. Returns "" or "?a=b". */
export function patchSearch(search: string, patch: Record<string, string | null>): string {
  const p = new URLSearchParams(search);
  Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
  const s = p.toString();
  return s ? `?${s}` : "";
}
