import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { gatingToggle, humanizeField, scalarFields } from '../../lib/catalogFields';
import type { CatalogConfigField, CatalogStrategy, TemplateSignals } from '../../lib/types';
import { Callout } from '../Callout';

// Used when the catalog is older than the 2026-09-30 field set.
const FALLBACK_FIELDS: CatalogConfigField[] = [
  { name: 'has_kv_pairs', type: 'bool' },
  { name: 'min_kv_pairs', type: 'int' },
  { name: 'has_tables', type: 'bool' },
  { name: 'min_tables', type: 'int' },
  { name: 'min_pages', type: 'int' },
];

/** Starting values for a label's signals — the prototype's defaults. */
function defaultsFor(fields: CatalogConfigField[]): TemplateSignals {
  const d: TemplateSignals = {};
  for (const f of fields) {
    if (f.type === 'bool') d[f.name] = false;
    else d[f.name] = f.name === 'min_kv_pairs' ? 3 : 1;
  }
  return d;
}

interface TemplateMatchEditorProps {
  taxonomy: string[];
  rules: Record<string, TemplateSignals>;
  onChange: (rules: Record<string, TemplateSignals>) => void;
  strategy: CatalogStrategy | undefined;
}

/** CLF-52 — fields come from the catalog's `config_fields` (Q5). */
export function TemplateMatchEditor({ taxonomy, rules, onChange, strategy }: TemplateMatchEditorProps) {
  const fromCatalog = scalarFields(strategy);
  const fields = fromCatalog.length ? fromCatalog : FALLBACK_FIELDS;

  if (taxonomy.length === 0) {
    return <Callout tone="warning">Add taxonomy labels in step 2 first.</Callout>;
  }

  const set = (label: string, name: string, value: unknown) => {
    const current = rules[label] ?? defaultsFor(fields);
    onChange({ ...rules, [label]: { ...current, [name]: value } });
  };

  return (
    <div className="space-y-3">
      <Callout>
        Structural signals from the parser output. Score = signals matched ÷ signals configured. Needs parser
        output — it works inside a pipeline; the Test page can only exercise it with sample elements.
      </Callout>

      {taxonomy.map((label) => {
        const values = rules[label] ?? defaultsFor(fields);
        const configured = Boolean(rules[label]);
        return (
          <fieldset key={label} className="rounded-lg border bg-background p-3">
            <legend className="px-1 text-sm font-medium">
              {label}
              {!configured && <span className="ml-2 text-xs font-normal text-muted-foreground">not configured</span>}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => {
                const id = `tmpl-${label}-${f.name}`;
                const toggle = gatingToggle(f.name, fields);
                if (toggle && !values[toggle]) return null;
                if (f.type === 'bool') {
                  return (
                    <div key={f.name} className="flex items-center gap-2">
                      <Switch
                        id={id}
                        checked={Boolean(values[f.name])}
                        onCheckedChange={(v) => set(label, f.name, v)}
                      />
                      <Label htmlFor={id} className="text-sm font-normal">
                        {humanizeField(f.name).replace(/^Has /, 'Requires ')}
                      </Label>
                    </div>
                  );
                }
                return (
                  <div key={f.name} className="space-y-1">
                    <Label htmlFor={id} className="text-xs">
                      {humanizeField(f.name)}
                    </Label>
                    <Input
                      id={id}
                      type="number"
                      min={1}
                      step={1}
                      className="h-8"
                      value={Number(values[f.name] ?? 1)}
                      onChange={(e) => set(label, f.name, Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    />
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
