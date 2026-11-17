/**
 * Read-only facts about the pipeline backing this API, rendered as chips.
 *
 * Spec v2 delta: *"The read-only 'what was built' facts (index type, compression,
 * metric) arrive in the schema's `pipeline` block — render them as informational
 * chips. The Qdrant build-time options (Index type, Compression) live on the
 * **export profile** … not on the search form."*
 *
 * So everything here is display-only by design. Nothing is editable, nothing is
 * submitted, and the frontend draws no conclusions from the values — when
 * `compression` is `"none"` it is the *schema* that greys the rescore field and
 * supplies the reason, not this component.
 *
 * Every chip is omitted when its value is absent, so a backend that predates the
 * `index_facts` addition simply shows fewer chips rather than empty ones.
 */

import { Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { SearchPipelineInfo } from '@/types/searchFormSchema';

/** One chip: a caption and the value the backend reported. */
function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  const chip = (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-2.5 py-1 text-[11px] leading-none shadow-sm transition-colors hover:border-primary/30 hover:bg-primary/5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground font-mono">{value}</span>
    </span>
  );

  if (!title) return chip;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">{title}</TooltipContent>
    </Tooltip>
  );
}

export interface PipelineFactsStripProps {
  pipeline: SearchPipelineInfo;
}

export function PipelineFactsStrip({ pipeline }: PipelineFactsStripProps) {
  const facts = pipeline.index_facts;

  const chips: React.ReactNode[] = [];
  const push = (key: string, label: string, value?: string | number | null, title?: string) => {
    if (value === undefined || value === null || value === '') return;
    chips.push(<Fact key={key} label={label} value={String(value)} title={title} />);
  };

  // Where the data lives.
  push('vector_store', 'Vector store', pipeline.vector_store);
  push(
    'chunk_store',
    'Chunk store',
    pipeline.chunk_store,
    pipeline.use_separate_chunk_store ? 'Chunks are held in a separate store from the vectors.' : undefined,
  );

  // How it was embedded.
  push('embedding_model', 'Embedding', pipeline.embedding_model);
  push('embedding_dimensions', 'Dimensions', pipeline.embedding_dimensions);

  // What the collection was actually built with (spec v2 addendum §2).
  push('index_type', 'Index', facts?.index_type, 'How the vector index was built. Set on the export profile, not here.');
  push(
    'compression',
    'Compression',
    facts?.compression,
    facts?.compression === 'none'
      ? 'Vectors are stored uncompressed. Rescoring has nothing to refine, so the schema disables it.'
      : 'Vectors are stored compressed. Rescoring re-reads full vectors for the top candidates.',
  );
  push('metric', 'Metric', facts?.metric, 'The distance metric the collection was built with.');

  push('export_profile', 'Export profile', pipeline.export_profile_name);

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-sm">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground mr-1.5">
        <Info className="w-3.5 h-3.5" />
        Built with
      </span>
      {chips}
      {!facts && (
        <Badge variant="outline" className="h-5 px-2 text-[10px] font-normal text-muted-foreground rounded-full">
          index facts not reported
        </Badge>
      )}
    </div>
  );
}
