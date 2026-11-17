import { ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CostBadge } from '../components/StrategyCatalogCards';
import { usesStrategy, type ProfileDraft } from '../lib/profileDraft';
import { HYBRID, strategyMeta } from '../lib/strategyMeta';

const MAX_LABELS = 12;

/** Labels card body: dimension key, multi-label, label chips. */
export function LabelsSummary({ draft }: { draft: ProfileDraft }) {
  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Writes</span>
        <code className="rounded bg-background px-1.5 py-0.5 text-xs">state.&lt;step&gt;.{draft.dimensionKey}</code>
        {draft.multiLabel && <Badge variant="secondary">multi-label</Badge>}
        <span className="ml-auto text-xs text-muted-foreground">
          {draft.taxonomy.length} label{draft.taxonomy.length === 1 ? '' : 's'}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {draft.taxonomy.slice(0, MAX_LABELS).map((t) => (
          <Badge key={t} variant="outline" className="bg-background text-xs font-normal">
            {t}
          </Badge>
        ))}
        {draft.taxonomy.length > MAX_LABELS && (
          <span className="self-center text-xs text-muted-foreground">+{draft.taxonomy.length - MAX_LABELS} more</span>
        )}
      </div>
    </div>
  );
}

function ruleCount(draft: ProfileDraft, label: string): number {
  let n = 0;
  if (usesStrategy(draft, 'keyword_rules')) n += draft.keywordRules[label]?.length ?? 0;
  if (usesStrategy(draft, 'metadata_rules')) n += draft.metadataRules[label]?.length ?? 0;
  if (usesStrategy(draft, 'template_match') && draft.templateRules[label]) n += 1;
  return n;
}

/** Strategy card body: the strategy, then rules per label or the LLM / SaaS binding. */
export function StrategySummary({ draft }: { draft: ProfileDraft }) {
  const meta = strategyMeta(draft.strategy);
  const Icon = meta.icon;
  const ruleBased = ['keyword_rules', 'metadata_rules', 'template_match'].some((t) => usesStrategy(draft, t));
  const configured = draft.taxonomy.filter((l) => ruleCount(draft, l) > 0).length;

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Icon className="h-4 w-4 text-primary" aria-hidden />
        <span className="text-sm font-medium">{meta.label}</span>
        <CostBadge cost={meta.cost} />
        {ruleBased && (
          <span className="ml-auto text-xs text-muted-foreground">
            Rules for {configured} of {draft.taxonomy.length} label{draft.taxonomy.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {draft.strategy === HYBRID && (
        <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {draft.cascade.map((t, i) => (
            <span key={t} className="flex items-center gap-1">
              {i > 0 && <ArrowRight className="h-3 w-3" aria-hidden />}
              {strategyMeta(t).label}
            </span>
          ))}
        </p>
      )}

      {ruleBased && (
        <div className="flex flex-wrap gap-1.5">
          {draft.taxonomy.slice(0, MAX_LABELS).map((l) => {
            const n = ruleCount(draft, l);
            return (
              <Badge key={l} variant="outline" className={n ? 'bg-background text-xs font-normal' : 'text-xs font-normal text-muted-foreground'}>
                {l} · {n ? `${n} rule${n === 1 ? '' : 's'}` : 'no rules'}
              </Badge>
            );
          })}
        </div>
      )}

      {usesStrategy(draft, 'zero_shot_llm') && (
        <dl className="grid gap-1 text-xs sm:grid-cols-2">
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Connection</dt>
            <dd className="font-medium">{draft.llm.connection || '—'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Model</dt>
            <dd className="font-medium">{draft.llm.model || 'connection default'}</dd>
          </div>
        </dl>
      )}

      {draft.strategy === 'saas_classifier' && (
        <p className="text-xs text-muted-foreground">
          {draft.saas.provider || 'No provider'} · {draft.saas.providerRef || 'no classifier id'} · {draft.saas.labelMap.length} mapping
          {draft.saas.labelMap.length === 1 ? '' : 's'}
        </p>
      )}
    </div>
  );
}
