import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Callout } from '../components/Callout';
import { FieldIssues, fieldInvalid } from '../components/FieldIssues';
import { TagInput } from '../components/TagInput';
import { cleanDimensionKey, stateOutputs, type ProfileDraft } from '../lib/profileDraft';
import type { Issue } from '../lib/validation';

interface LabelsFieldsProps {
  draft: ProfileDraft;
  patch: (p: Partial<ProfileDraft>) => void;
  onTaxonomyChange: (taxonomy: string[]) => void;
  /** Set when removing labels also dropped their rules (CLF-48). */
  removedRulesNotice: string | null;
  issues: Issue[];
  showErrors: boolean;
}

/** Dimension key, taxonomy, multi-label, state outputs (CLF-40, 43–48, 62). Rendered in the Labels modal. */
export function LabelsFields({ draft, patch, onTaxonomyChange, removedRulesNotice, issues, showErrors }: LabelsFieldsProps) {
  const fixedLabels = draft.strategy === 'document_profile';

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="clf-taxonomy">
          Taxonomy labels <span className="text-destructive">*</span>
        </Label>
        <p className="text-xs text-muted-foreground">
          The labels this profile can assign. Hierarchical (parent → child) taxonomies are not supported.
        </p>
        {fixedLabels && (
          <Callout>
            Document profile uses a fixed label set — the backend accepts only <code>born_digital</code>, <code>scanned</code> and{' '}
            <code>mixed</code>.
          </Callout>
        )}
        <TagInput
          id="clf-taxonomy"
          tags={draft.taxonomy}
          onChange={onTaxonomyChange}
          readOnly={fixedLabels}
          invalid={fieldInvalid(issues, 'taxonomy', showErrors)}
          collectInto={(d, label) => ({ ...d, taxonomy: [...d.taxonomy, label] })}
        />
        {removedRulesNotice && <p className="text-xs text-amber-700 dark:text-amber-400">{removedRulesNotice}</p>}
        <FieldIssues issues={issues} field="taxonomy" showErrors={showErrors} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="clf-dimension">
            Dimension key <span className="text-destructive">*</span>
          </Label>
          <Input
            id="clf-dimension"
            value={draft.dimensionKey}
            onChange={(e) => patch({ dimensionKey: cleanDimensionKey(e.target.value) })}
            aria-invalid={fieldInvalid(issues, 'dimensionKey', showErrors) || undefined}
            aria-describedby="clf-dimension-hint"
            className="font-mono"
          />
          <p id="clf-dimension-hint" className="text-xs text-muted-foreground">
            The state field IfElse / Switch nodes read: <code>state.&lt;step&gt;.{draft.dimensionKey || 'key'}</code>
          </p>
          <FieldIssues issues={issues} field="dimensionKey" showErrors={showErrors} />
        </div>
        <div className="flex items-start gap-3 sm:pt-7">
          <Switch id="clf-multilabel" checked={draft.multiLabel} onCheckedChange={(v) => patch({ multiLabel: v })} aria-describedby="clf-multilabel-hint" />
          <div>
            <Label htmlFor="clf-multilabel">Multi-label</Label>
            <p id="clf-multilabel-hint" className="text-xs text-muted-foreground">
              Also write every label above the threshold to <code>{draft.dimensionKey}__multi_label</code>.
            </p>
          </div>
        </div>
      </div>

      {/* CLF-46 / CLF-62 */}
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">State fields this step will write</p>
        <div className="flex flex-wrap gap-1.5">
          {stateOutputs(draft).map((f) => (
            <code key={f} className="rounded bg-background px-1.5 py-0.5 text-[11px]">
              {f}
            </code>
          ))}
        </div>
      </div>
    </div>
  );
}
