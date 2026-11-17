import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { cascadableTypes, strategyMeta } from '../../lib/strategyMeta';
import { Callout } from '../Callout';

interface HybridEditorProps {
  cascade: string[];
  onChange: (cascade: string[]) => void;
  catalogTypes: string[];
  /** `catalog.default_cascade` — offered as a one-click reset (CLF-55). */
  defaultCascade?: string[];
}

/** CLF-55 — order of strategies; add, remove, reorder by drag or buttons. */
export function HybridEditor({ cascade, onChange, catalogTypes, defaultCascade }: HybridEditorProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const available = cascadableTypes(catalogTypes).filter((t) => !cascade.includes(t));

  const move = (from: number, to: number) => {
    if (to < 0 || to >= cascade.length || from === to) return;
    const next = [...cascade];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <Callout>
        Steps run top to bottom and stop at the first one that reaches the confidence threshold. Steps that
        cannot apply to a document (e.g. no text) are skipped.
      </Callout>

      <ol className="space-y-1.5" aria-label="Cascade order">
        {cascade.map((type, i) => {
          const meta = strategyMeta(type);
          const Icon = meta.icon;
          return (
            <li
              key={type}
              draggable
              onDragStart={(e) => {
                setDragIndex(i);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIndex(i);
              }}
              onDragLeave={() => setOverIndex((o) => (o === i ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) move(dragIndex, i);
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={cn(
                'flex items-center gap-2 rounded-lg border bg-background px-2 py-2 text-sm',
                dragIndex === i && 'opacity-50',
                overIndex === i && dragIndex !== i && 'border-primary ring-1 ring-primary',
              )}
            >
              <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="flex-1 font-medium">{meta.label}</span>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${meta.label} up`}>
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={i === cascade.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${meta.label} down`}>
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 hover:text-destructive" onClick={() => onChange(cascade.filter((t) => t !== type))} aria-label={`Remove ${meta.label} from the cascade`}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </li>
          );
        })}
        {cascade.length === 0 && <li className="text-xs text-muted-foreground">No steps — add at least one.</li>}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        {available.length > 0 && <span className="text-xs text-muted-foreground">Add:</span>}
        {available.map((type) => {
          const meta = strategyMeta(type);
          const Icon = meta.icon;
          return (
            <Button key={type} type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange([...cascade, type])}>
              <Plus className="mr-1 h-3 w-3" />
              <Icon className="mr-1 h-3 w-3" aria-hidden />
              {meta.label}
            </Button>
          );
        })}
        {defaultCascade && defaultCascade.length > 0 && cascade.join() !== defaultCascade.join() && (
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onChange([...defaultCascade])}>
            Reset to default order
          </Button>
        )}
      </div>
    </div>
  );
}
