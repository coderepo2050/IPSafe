import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { isV1Strategy } from '../lib/features';
import { COST_BADGE_CLASS, strategyMeta, type CostTier } from '../lib/strategyMeta';
import type { ClassificationCatalog } from '../lib/types';

export function CostBadge({ cost }: { cost: CostTier }) {
  return (
    <Badge variant="outline" className={cn('text-[10px] font-semibold uppercase tracking-wide', COST_BADGE_CLASS[cost])}>
      {cost}
    </Badge>
  );
}

/** CLF-17: "Available strategies" from the backend catalog, collapsible. */
export function StrategyCatalogCards({ catalog }: { catalog: ClassificationCatalog }) {
  const [open, setOpen] = useState(false);
  // V1 offers three strategies (lib/features.ts); the rest stay hidden until V2.
  const strategies = catalog.strategies.filter((s) => isV1Strategy(s.type));

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-xl border bg-card shadow-sm">
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:px-5">
        <span>
          <span className="text-sm font-semibold">Available strategies</span>
          <span className="ml-2 text-xs text-muted-foreground">
            {strategies.length} available
          </span>
        </span>
        {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-3 border-t p-4 sm:grid-cols-2 md:p-5 xl:grid-cols-3">
          {strategies.map((s) => {
            const meta = strategyMeta(s.type);
            const Icon = meta.icon;
            return (
              <div key={s.type} className="flex flex-col gap-1.5 rounded-lg border bg-background p-3">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span className="text-sm font-medium">{meta.label}</span>
                  <span className="ml-auto">
                    <CostBadge cost={meta.cost} />
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{meta.description}</p>
                {s.needs_connection && s.connection_category && (
                  <p className="text-[11px] text-muted-foreground">
                    Connection: <code>{s.connection_category.split('|').join(' / ')}</code>
                  </p>
                )}
                {s.providers && s.providers.length > 0 && (
                  <p className="text-[11px] text-muted-foreground">Providers: {s.providers.join(', ')}</p>
                )}
              </div>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
