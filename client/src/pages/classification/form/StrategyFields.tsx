import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Callout } from '../components/Callout';
import { FieldIssues } from '../components/FieldIssues';
import { CostBadge } from '../components/StrategyCatalogCards';
import { HybridEditor } from '../components/editors/HybridEditor';
import { LlmEditor } from '../components/editors/LlmEditor';
import { RuleListEditor } from '../components/editors/RuleListEditor';
import { SaasEditor } from '../components/editors/SaasEditor';
import { TemplateMatchEditor } from '../components/editors/TemplateMatchEditor';
import { findStrategy } from '../lib/catalogFields';
import { isV1Strategy, SHOW_V2_STRATEGY_NOTES, V2_STRATEGY_EDITORS_ENABLED } from '../lib/features';
import { usesStrategy, type ProfileDraft } from '../lib/profileDraft';
import { HYBRID, strategyMeta } from '../lib/strategyMeta';
import type { ClassificationCatalog, KeywordPattern, MetadataPattern } from '../lib/types';
import type { Issue } from '../lib/validation';

interface StrategyFieldsProps {
  draft: ProfileDraft;
  patch: (p: Partial<ProfileDraft>) => void;
  onStrategyChange: (strategy: string) => void;
  catalog: ClassificationCatalog;
  issues: Issue[];
  showErrors: boolean;
}

function SubHeading({ type }: { type: string }) {
  const meta = strategyMeta(type);
  const Icon = meta.icon;
  return (
    <h3 className="flex items-center gap-2 border-t pt-4 text-sm font-semibold">
      <Icon className="h-4 w-4 text-primary" aria-hidden />
      {meta.label}
    </h3>
  );
}

/** Strategy picker (CLF-41/42) and the chosen strategy's editor (CLF-50 … 56). Rendered in the Strategy modal. */
export function StrategyFields({ draft, patch, onStrategyChange, catalog, issues, showErrors }: StrategyFieldsProps) {
  const catalogTypes = catalog.strategies.map((s) => s.type);
  // V1 offers three strategies — the only ones the backend accepts since
  // 2026-10-07. A saved profile with a removed (V2) strategy is not offered it
  // again: validation shows an error on the strategy until a V1 one is chosen.
  const all = [...catalogTypes, HYBRID];
  const selectable = all.filter((t) => isV1Strategy(t));
  const later = all.filter((t) => !selectable.includes(t));
  const legacy = !isV1Strategy(draft.strategy);
  // V2: a hybrid cascade's steps also show their editors. Off, only the chosen strategy does.
  const show = (type: string) => (V2_STRATEGY_EDITORS_ENABLED ? usesStrategy(draft, type) : draft.strategy === type);
  // V2: editors of the removed strategies stay in the repo, unreachable.
  const showV2 = (type: string) => V2_STRATEGY_EDITORS_ENABLED && usesStrategy(draft, type);

  return (
    <div className="space-y-5">
      <RadioGroup value={draft.strategy} onValueChange={onStrategyChange} className="grid gap-2 md:grid-cols-3" aria-label="Strategy">
        {selectable.map((type) => {
          const meta = strategyMeta(type);
          const Icon = meta.icon;
          const id = `clf-strategy-${type}`;
          const selected = draft.strategy === type;
          return (
            <Label
              key={type}
              htmlFor={id}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg border bg-background p-3 font-normal transition-colors hover:bg-muted/40',
                selected && 'border-primary bg-primary/5 ring-1 ring-primary',
              )}
            >
              <RadioGroupItem id={id} value={type} className="mt-0.5" />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span className="text-sm font-medium">{meta.label}</span>
                  <span className="ml-auto">
                    <CostBadge cost={meta.cost} />
                  </span>
                </span>
                <span className="block text-xs leading-relaxed text-muted-foreground">{meta.description}</span>
              </span>
            </Label>
          );
        })}
      </RadioGroup>

      {SHOW_V2_STRATEGY_NOTES && later.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>Coming in V2:</span>
          {later.map((type) => {
            const meta = strategyMeta(type);
            const Icon = meta.icon;
            return (
              <Tooltip key={type}>
                <TooltipTrigger asChild>
                  <Badge variant="outline" tabIndex={0} aria-disabled="true" className="cursor-not-allowed gap-1 font-normal opacity-60">
                    <Icon className="h-3 w-3" aria-hidden />
                    {meta.label}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">{meta.description}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}
      <FieldIssues issues={issues} field="strategy" showErrors={showErrors} />

      {legacy && (
        <Callout tone="warning" title={`${strategyMeta(draft.strategy).label} is no longer supported`}>
          This profile was saved with a strategy the platform no longer runs. Choose Metadata rules, Keyword rules or
          Zero-shot LLM above, then save — until then it cannot be saved or tested.
        </Callout>
      )}

      {showV2(HYBRID) && (
        <div className="space-y-3">
          <SubHeading type={HYBRID} />
          <HybridEditor cascade={draft.cascade} onChange={(cascade) => patch({ cascade })} catalogTypes={catalogTypes} defaultCascade={catalog.default_cascade} />
          <FieldIssues issues={issues} field="cascade" showErrors={showErrors} />
        </div>
      )}

      {show('metadata_rules') && (
        <div className="space-y-3">
          <SubHeading type="metadata_rules" />
          <RuleListEditor<MetadataPattern>
            kind="metadata"
            taxonomy={draft.taxonomy}
            rules={draft.metadataRules}
            onChange={(metadataRules) => patch({ metadataRules })}
            strategy={findStrategy(catalog, 'metadata_rules')}
          />
          <FieldIssues issues={issues} field="metadataRules" showErrors={showErrors} />
          <FieldIssues issues={issues} field="metadata_rules" showErrors={showErrors} />
        </div>
      )}

      {show('keyword_rules') && (
        <div className="space-y-3">
          <SubHeading type="keyword_rules" />
          <RuleListEditor<KeywordPattern>
            kind="keyword"
            taxonomy={draft.taxonomy}
            rules={draft.keywordRules}
            onChange={(keywordRules) => patch({ keywordRules })}
            strategy={findStrategy(catalog, 'keyword_rules')}
          />
          <FieldIssues issues={issues} field="keywordRules" showErrors={showErrors} />
          <FieldIssues issues={issues} field="keyword_rules" showErrors={showErrors} />
        </div>
      )}

      {showV2('template_match') && (
        <div className="space-y-3">
          <SubHeading type="template_match" />
          <TemplateMatchEditor taxonomy={draft.taxonomy} rules={draft.templateRules} onChange={(templateRules) => patch({ templateRules })} strategy={findStrategy(catalog, 'template_match')} />
          <FieldIssues issues={issues} field="template_match" showErrors={showErrors} />
        </div>
      )}

      {show('zero_shot_llm') && (
        <div className="space-y-3">
          <SubHeading type="zero_shot_llm" />
          <LlmEditor llm={draft.llm} onChange={(llm) => patch({ llm })} strategy={findStrategy(catalog, 'zero_shot_llm')} issues={issues} showErrors={showErrors} />
        </div>
      )}

      {showV2('saas_classifier') && (
        <div className="space-y-3">
          <SubHeading type="saas_classifier" />
          <SaasEditor
            saas={draft.saas}
            onChange={(saas) => patch({ saas })}
            taxonomy={draft.taxonomy}
            strategy={findStrategy(catalog, 'saas_classifier')}
            issues={issues}
            showErrors={showErrors}
          />
        </div>
      )}

      {showV2('document_profile') && (
        <div className="space-y-3">
          <SubHeading type="document_profile" />
          <Callout>
            Nothing to configure. The worker inspects the source file and answers <code>born_digital</code>, <code>scanned</code>{' '}
            or <code>mixed</code>.
          </Callout>
        </div>
      )}
    </div>
  );
}
