import { Loader2, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { FieldIssues, fieldInvalid } from '../components/FieldIssues';
import type { ProfileDraft } from '../lib/profileDraft';
import type { Issue } from '../lib/validation';

interface ThresholdTileProps {
  id: string;
  label: string;
  hint: React.ReactNode;
  value: number;
  onChange: (v: number) => void;
  field: string;
  issues: Issue[];
  showErrors: boolean;
}

/** Label + value box on one line, slider below, hint last (CLF-33/34). */
function ThresholdTile({ id, label, hint, value, onChange, field, issues, showErrors }: ThresholdTileProps) {
  const safe = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        {/* The shared number Input fills its wrapper — the wrapper sets the width. */}
        <div className="w-24 shrink-0">
          <Input
            id={id}
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={Number.isFinite(value) ? value : ''}
            onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
            className="h-9 text-right tabular-nums"
            aria-invalid={fieldInvalid(issues, field, showErrors) || undefined}
            aria-describedby={`${id}-hint`}
          />
        </div>
      </div>
      <Slider
        value={[safe]}
        min={0}
        max={1}
        step={0.05}
        onValueChange={([v]) => onChange(Math.round(v * 100) / 100)}
        aria-label={label}
        className="py-1"
      />
      <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted-foreground">
        {hint}
      </p>
      <FieldIssues issues={issues} field={field} showErrors={showErrors} />
    </div>
  );
}

interface BasicsFieldsProps {
  draft: ProfileDraft;
  patch: (p: Partial<ProfileDraft>) => void;
  issues: Issue[];
  showErrors: boolean;
  isEdit: boolean;
  checkingName: boolean;
  onNameBlur: () => void;
}

/** Name, description, fallback, position boost, thresholds (CLF-30 … CLF-35). */
export function BasicsFields({ draft, patch, issues, showErrors, isEdit, checkingName, onNameBlur }: BasicsFieldsProps) {
  return (
    <div className="space-y-6">
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="clf-name">
            Profile name <span className="text-destructive">*</span>
          </Label>
          <div className="relative">
            {/* Edit mode: read-only, not disabled — a disabled field greys the saved name out
                until it looks like an empty placeholder. */}
            <Input
              id="clf-name"
              value={draft.name}
              placeholder="e.g. enterprise_content_audit"
              readOnly={isEdit}
              onChange={(e) => patch({ name: e.target.value })}
              onBlur={onNameBlur}
              aria-invalid={fieldInvalid(issues, 'name', showErrors) || undefined}
              aria-describedby="clf-name-hint"
              className={cn('h-10', isEdit && 'cursor-default bg-muted/60 pr-9 font-medium focus-visible:ring-0')}
            />
            {isEdit && <Lock className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />}
            {checkingName && (
              <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" aria-label="Checking name" />
            )}
          </div>
          <p id="clf-name-hint" className="text-xs text-muted-foreground">
            {isEdit ? 'The name cannot be changed after a profile is created.' : 'Must be unique. Names of deleted profiles cannot be reused.'}
          </p>
          <FieldIssues issues={issues} field="name" showErrors={showErrors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="clf-description">Description</Label>
          <Input
            id="clf-description"
            value={draft.description}
            placeholder="What this profile classifies, and for which pipelines"
            onChange={(e) => patch({ description: e.target.value })}
            className="h-10"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="clf-fallback">
            Fallback label <span className="text-destructive">*</span>
          </Label>
          <Input
            id="clf-fallback"
            value={draft.fallbackLabel}
            onChange={(e) => patch({ fallbackLabel: e.target.value })}
            aria-invalid={fieldInvalid(issues, 'fallbackLabel', showErrors) || undefined}
            aria-describedby="clf-fallback-hint"
            className="h-10"
          />
          <p id="clf-fallback-hint" className="text-xs text-muted-foreground">
            Written when no strategy is confident enough.
          </p>
          <FieldIssues issues={issues} field="fallbackLabel" showErrors={showErrors} />
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium" aria-hidden>
            Scoring
          </span>
          <label
            htmlFor="clf-position-boost"
            className="flex h-10 cursor-pointer items-center justify-between gap-3 rounded-md border bg-background px-3"
          >
            <span className="text-sm">Position boost</span>
            <Switch
              id="clf-position-boost"
              checked={draft.positionBoost}
              onCheckedChange={(v) => patch({ positionBoost: v })}
              aria-describedby="clf-position-boost-hint"
            />
          </label>
          <p id="clf-position-boost-hint" className="text-xs text-muted-foreground">
            Match score × 1.0 on the first page, × 0.9 on later pages.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <ThresholdTile
          id="clf-confidence"
          label="Confidence threshold"
          hint="Below this, the fallback label is used."
          value={draft.confidenceThreshold}
          onChange={(v) => patch({ confidenceThreshold: v })}
          field="confidenceThreshold"
          issues={issues}
          showErrors={showErrors}
        />
        <ThresholdTile
          id="clf-review"
          label="Human review threshold"
          hint={
            <>
              Below this, the result is flagged <code>requires_review = true</code>.
            </>
          }
          value={draft.humanReviewThreshold}
          onChange={(v) => patch({ humanReviewThreshold: v })}
          field="humanReviewThreshold"
          issues={issues}
          showErrors={showErrors}
        />
      </div>
    </div>
  );
}
