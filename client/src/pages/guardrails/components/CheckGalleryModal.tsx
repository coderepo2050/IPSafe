/**
 * CheckGalleryModal — grouped catalog check selector.
 * Fully headless: groups and engines come from the backend catalog.
 */
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IconSearch, IconWarning } from "@/lib/icons";
import type { CatalogEngine, GuardrailCatalog } from "../types";
import { groupEngines } from "../guardrailsCatalog";
import { Hint } from "./Hint";

interface CheckGalleryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: GuardrailCatalog | null;
  onSelect: (engine: CatalogEngine) => void;
  title?: string;
}

export function CheckGalleryModal({
  open,
  onOpenChange,
  catalog,
  onSelect,
  title = "Add check",
}: CheckGalleryModalProps) {
  const [search, setSearch] = useState("");

  const groups = useMemo(() => groupEngines(catalog), [catalog]);

  const filtered = useMemo(() => {
    if (!search.trim()) return groups;
    const q = search.toLowerCase();
    return groups
      .map((g) => ({
        ...g,
        engines: g.engines.filter(
          (e) =>
            e.check_type.toLowerCase().includes(q) ||
            (e.label || "").toLowerCase().includes(q) ||
            (e.summary || "").toLowerCase().includes(q) ||
            (e.technique || "").toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.engines.length > 0);
  }, [groups, search]);

  const isEmpty = !catalog?.enabled;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] flex flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b p-5 pb-4">
          <DialogTitle>{title}</DialogTitle>
          <div className="relative mt-3">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search checks…"
              className="pl-9"
              autoFocus
            />
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {isEmpty && (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center">
              <IconWarning className="h-8 w-8 text-muted-foreground" />
              <p className="font-medium">Guardrail service unavailable</p>
              <p className="text-sm text-muted-foreground">
                The catalog requires the live service. Check your configuration.
              </p>
            </div>
          )}

          {!isEmpty && filtered.length === 0 && (
            <p className="text-center text-sm text-muted-foreground">No checks match "{search}"</p>
          )}

          {filtered.map((group) => (
            <div key={group.label} className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {group.engines.map((engine) => (
                  <GalleryCard
                    key={engine.check_type}
                    engine={engine}
                    onSelect={() => {
                      onSelect(engine);
                      onOpenChange(false);
                      setSearch("");
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GalleryCard({
  engine,
  onSelect,
}: {
  engine: CatalogEngine;
  onSelect: () => void;
}) {
  // Full description from the catalog API; the card only has room for the
  // two-line summary.
  const tip = engine.description?.trim() || engine.summary?.trim();
  return (
    <Hint content={tip} delay={150}>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "group relative flex flex-col items-start gap-2 rounded-lg border bg-card p-3 text-left transition-colors",
          "hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          engine.ready === false && "opacity-60",
        )}
      >
        <div className="flex w-full items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-semibold">
              {engine.label || engine.check_type}
            </span>
            {engine.requires_llm && (
              <span aria-label="Requires LLM connection" className="text-base leading-none">🧠</span>
            )}
            {engine.ready === false && (
              <Badge variant="outline" className="text-xs text-muted-foreground">not ready</Badge>
            )}
          </div>
          <LatencyBadge latency={engine.latency_class} />
        </div>

        {engine.summary && (
          <p className="line-clamp-2 text-xs text-muted-foreground">{engine.summary}</p>
        )}

        <div className="flex flex-wrap gap-1 mt-auto pt-1">
          {engine.technique && (
            <span className="text-xs text-muted-foreground">{engine.technique}</span>
          )}
          <EgressBadge egress={engine.egress} />
        </div>
      </button>
    </Hint>
  );
}

export function LatencyBadge({ latency }: { latency?: string }) {
  if (!latency) return null;
  const map: Record<string, { icon: string; label: string; cls: string }> = {
    instant: { icon: "⚡", label: "<1 ms", cls: "text-emerald-600 bg-emerald-50 border-emerald-200" },
    fast:    { icon: "🟢", label: "~5–30 ms", cls: "text-green-700 bg-green-50 border-green-200" },
    slow:    { icon: "🔴", label: "LLM call", cls: "text-red-700 bg-red-50 border-red-200" },
  };
  const m = map[latency];
  if (!m) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium", m.cls)}>
      {m.icon} {m.label}
    </span>
  );
}

export function EgressBadge({ egress }: { egress?: string }) {
  if (!egress) return null;
  if (egress === "external_llm") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700">
        ⚠️ external LLM
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs font-medium text-slate-600">
      🔒 local
    </span>
  );
}
