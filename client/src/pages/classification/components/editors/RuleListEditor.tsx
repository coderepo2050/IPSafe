import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  metadataFieldOptions,
  modeOptions,
  supportsFuzzyThreshold,
} from '../../lib/catalogFields';
import type { CatalogStrategy, KeywordPattern, MatchMode, MetadataPattern } from '../../lib/types';
import { isValidRegex } from '../../lib/validation';
import { Callout } from '../Callout';
import { withPendingRules } from '../../lib/profileDraft';
import { useRegisterPending } from './pendingRules';

const MODE_CLASS: Record<string, string> = {
  exact: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  fuzzy: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  regex: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400',
};

type Rule = KeywordPattern | MetadataPattern;

interface RuleListEditorProps<R extends Rule> {
  kind: 'metadata' | 'keyword';
  taxonomy: string[];
  rules: Record<string, R[]>;
  onChange: (rules: Record<string, R[]>) => void;
  /** The catalog entry — supplies modes, fields and fuzzy support (Q5). */
  strategy: CatalogStrategy | undefined;
}

interface NewRule {
  field: string;
  pattern: string;
  mode: string;
  fuzzy: string;
}

/**
 * Per-label rules for Metadata rules (CLF-50) and Keyword rules (CLF-51).
 * Each label has its own list; each rule has its own mode.
 */
export function RuleListEditor<R extends Rule>({ kind, taxonomy, rules, onChange, strategy }: RuleListEditorProps<R>) {
  const modes = modeOptions(strategy, kind === 'metadata' ? ['exact', 'regex'] : ['exact', 'fuzzy', 'regex']);
  const fields = metadataFieldOptions(strategy);
  const fuzzySupported = kind === 'keyword' && supportsFuzzyThreshold(strategy);

  const blank = (): NewRule => ({ field: fields.includes('filename') ? 'filename' : fields[0], pattern: '', mode: modes[0] ?? 'exact', fuzzy: '' });
  const [pending, setPending] = useState<Record<string, NewRule>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const draftFor = (label: string) => pending[label] ?? blank();

  /** Turn a typed row into a rule, or say why it cannot be one. Shared by "+ Add" and Apply. */
  const buildRule = (label: string, d: NewRule): { rule?: Rule; error?: string } => {
    const pattern = d.pattern.trim();
    if (!pattern) return {};
    if (d.mode === 'regex') {
      const problem = isValidRegex(pattern);
      if (problem) return { error: `Regex not allowed: ${problem}` };
    }
    let rule: Rule;
    if (kind === 'metadata') {
      rule = { field: d.field, pattern, mode: d.mode as MatchMode };
    } else {
      const keyword: KeywordPattern = { pattern, mode: d.mode as MatchMode };
      if (d.mode === 'fuzzy' && d.fuzzy.trim() !== '') {
        const t = Number(d.fuzzy);
        if (!Number.isFinite(t) || t < 0 || t > 1) return { error: 'Fuzzy threshold must be between 0 and 1.' };
        keyword.fuzzy_threshold = t;
      }
      rule = keyword;
    }
    if ((rules[label] ?? []).some((r) => JSON.stringify(r) === JSON.stringify(rule))) {
      return { error: 'That rule is already in the list.' };
    }
    return { rule };
  };

  // On the modal's Apply: hand over every typed-but-not-added row, so nothing
  // the user typed is silently lost. Invalid rows stop Apply and show their error.
  useRegisterPending({
    hasPending: () => taxonomy.some((label) => Boolean(pending[label]?.pattern.trim())),
    collect: (draft) => {
      const collected: Record<string, KeywordPattern | MetadataPattern> = {};
      const messages: string[] = [];
      const rowErrors: Record<string, string> = {};
      for (const label of taxonomy) {
        const d = pending[label];
        if (!d?.pattern.trim()) continue;
        const { rule, error } = buildRule(label, d);
        if (error) {
          rowErrors[label] = error;
          // A duplicate is harmless — it is already in the list.
          if (error !== 'That rule is already in the list.') messages.push(`${label}: ${error}`);
        } else if (rule) collected[label] = rule;
      }
      if (Object.keys(rowErrors).length) setErrors((e) => ({ ...e, ...rowErrors }));
      return { draft: withPendingRules(draft, kind, collected), errors: messages };
    },
    clear: () => setPending({}),
  });

  if (taxonomy.length === 0) {
    return <Callout tone="warning">Add taxonomy labels in step 2 first.</Callout>;
  }

  const setDraft = (label: string, patch: Partial<NewRule>) => {
    setPending((p) => ({ ...p, [label]: { ...draftFor(label), ...patch } }));
    setErrors((e) => ({ ...e, [label]: '' }));
  };

  const add = (label: string) => {
    const { rule, error } = buildRule(label, draftFor(label));
    if (error) {
      setErrors((e) => ({ ...e, [label]: error }));
      return;
    }
    if (!rule) return;
    onChange({ ...rules, [label]: [...(rules[label] ?? []), rule as R] });
    setPending((p) => ({ ...p, [label]: { ...draftFor(label), pattern: '', fuzzy: '' } }));
  };

  const remove = (label: string, index: number) => {
    onChange({ ...rules, [label]: (rules[label] ?? []).filter((_, i) => i !== index) });
  };

  return (
    <div className="space-y-3">
      {kind === 'metadata' ? (
        <Callout>
          Reads source metadata only — source path, filename, extension. No document text is read, so it runs
          even on documents without parser output. A rule on <strong>Source path</strong> sees the full path, which
          ends with the filename; use <strong>Filename</strong> for a rule that must match the start of the name.
        </Callout>
      ) : (
        <p className="text-xs text-muted-foreground">
          Each pattern has its own mode — mix <strong>exact</strong>, <strong>fuzzy</strong> and{' '}
          <strong>regex</strong>. The best-scoring label wins; first-page matches score higher when position
          boost is on.
        </p>
      )}

      {taxonomy.map((label) => {
        const list = rules[label] ?? [];
        const d = draftFor(label);
        const inputId = `${kind}-rule-${label}`;
        return (
          <fieldset key={label} className="rounded-lg border bg-background p-3">
            <legend className="px-1 text-sm font-medium">{label}</legend>

            <ul className="mb-2 space-y-1">
              {list.map((r, i) => (
                <li
                  key={`${i}-${r.pattern}`}
                  className="flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1 text-sm"
                >
                  {'field' in r && (
                    <span className="text-xs font-medium text-primary">{r.field}</span>
                  )}
                  <code className="min-w-0 flex-1 truncate text-xs">{r.pattern}</code>
                  <Badge variant="outline" className={cn('text-[10px]', MODE_CLASS[r.mode] ?? '')}>
                    {r.mode}
                    {'fuzzy_threshold' in r && r.fuzzy_threshold !== undefined ? ` ≥ ${r.fuzzy_threshold}` : ''}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => remove(label, i)}
                    className="rounded-sm p-0.5 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Remove rule ${r.pattern} from ${label}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="text-xs text-muted-foreground">No rules yet.</li>}
            </ul>

            <div className="flex flex-wrap items-center gap-2">
              {kind === 'metadata' && (
                <Select value={d.field} onValueChange={(v) => setDraft(label, { field: v })}>
                  <SelectTrigger className="h-8 w-[130px] text-xs" aria-label={`Metadata field for ${label}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fields.map((f) => (
                      <SelectItem key={f} value={f} className="text-xs">
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <label htmlFor={inputId} className="sr-only">
                New pattern for {label}
              </label>
              <Input
                id={inputId}
                value={d.pattern}
                placeholder={kind === 'metadata' ? 'e.g. invoices/ or \\.pdf$' : `Pattern for "${label}"…`}
                className="h-8 min-w-[140px] flex-1 text-xs"
                aria-invalid={Boolean(errors[label]) || undefined}
                onChange={(e) => setDraft(label, { pattern: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    add(label);
                  }
                }}
              />
              <Select value={d.mode} onValueChange={(v) => setDraft(label, { mode: v })}>
                <SelectTrigger className="h-8 w-[96px] text-xs" aria-label={`Match mode for ${label}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {modes.map((m) => (
                    <SelectItem key={m} value={m} className="text-xs capitalize">
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fuzzySupported && d.mode === 'fuzzy' && (
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={d.fuzzy}
                  placeholder="Threshold"
                  aria-label={`Fuzzy threshold for ${label} (optional, 0–1)`}
                  className="h-8 w-[104px] text-xs"
                  onChange={(e) => setDraft(label, { fuzzy: e.target.value })}
                />
              )}
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => add(label)} disabled={!d.pattern.trim()}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add
              </Button>
            </div>
            {errors[label] && <p className="mt-1 text-xs text-destructive">{errors[label]}</p>}
          </fieldset>
        );
      })}
    </div>
  );
}
