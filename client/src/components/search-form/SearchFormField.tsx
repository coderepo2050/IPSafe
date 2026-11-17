/**
 * Dispatches one schema field to its control.
 *
 * This is the only place that maps `control` → widget, and it contains no field
 * names, no option lists and no ranges. Everything it needs arrives on the field.
 */

import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useOptionsSource } from '@/hooks/useOptionsSource';
import type { SearchFieldError } from '@/lib/searchFormErrors';
import { normalizePath } from '@/lib/payloadPath';
import {
  canClear,
  isDisabledByCondition,
  isFieldEnabled,
  isKeyedGroup,
  isPresenceToggle,
  shouldShowNote,
  type SearchField,
  type SearchFormSchema,
  type SearchFormValues,
  type SearchOption,
} from '@/types/searchFormSchema';
import { SearchFieldShell } from './SearchFieldShell';
import { SelectControl } from './controls/SelectControl';
import { NumberControl, SliderControl, ValueChip } from './controls/SliderControl';
import {
  ArrayGroupControl,
  KeyedGroupControl,
  type GroupRowCatalogEntry,
} from './controls/GroupControl';

export interface SearchFormFieldProps {
  field: SearchField;
  schema: SearchFormSchema;
  values: SearchFormValues;
  errors: SearchFieldError[];
  onChange: (key: string, value: unknown) => void;
  /** Fired when an edit settles — drives the debounced dry-run. */
  onCommit?: () => void;
  disabled?: boolean;
  /** Rows an array `group` may expose (for scope, the schema's `scope_fields`). */
  groupCatalog?: GroupRowCatalogEntry[];
}

/**
 * Keys for a `keyed_by` group.
 *
 * The schema does not declare which field supplies them, so we infer: the sibling
 * field writing into the same parent object whose value is a list (an array, or a
 * comma-separated string). That is exactly how the adaptive router's categories
 * relate to its routes, without naming either field. Falls back to the keys the
 * value already has, which is what `default` seeds.
 *
 * Logged as defect BE-4 — a `key_source` on the field would remove this inference.
 */
function deriveKeyedGroupKeys(
  field: SearchField,
  schema: SearchFormSchema,
  values: SearchFormValues,
): string[] {
  const path = normalizePath(field.payload_path);
  const parent = path.slice(0, path.lastIndexOf('.'));

  for (const sibling of schema.fields) {
    if (sibling.key === field.key) continue;
    const siblingPath = normalizePath(sibling.payload_path);
    if (siblingPath.slice(0, siblingPath.lastIndexOf('.')) !== parent) continue;

    const value = values[sibling.key];
    if (Array.isArray(value)) return value.map(String).filter(Boolean);
    if (typeof value === 'string' && value.includes(',')) {
      return value.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  const current = values[field.key];
  return current && typeof current === 'object' && !Array.isArray(current)
    ? Object.keys(current as Record<string, unknown>)
    : [];
}

export function SearchFormField({
  field,
  schema,
  values,
  errors,
  onChange,
  onCommit,
  disabled,
  groupCatalog,
}: SearchFormFieldProps) {
  const value = values[field.key];
  const invalid = errors.length > 0;
  // Two independent gates: the server's pre-resolved one, and the schema's own
  // condition over values only the browser knows.
  const isDisabled =
    disabled || !isFieldEnabled(field) || isDisabledByCondition(field, values);
  const showNote = shouldShowNote(field, values);
  const set = (next: unknown) => onChange(field.key, next);

  // Dynamic options are fetched only when the field declares a source; a field
  // with a static list never issues a request.
  const dynamic = useOptionsSource(
    field.options_source,
    values,
    field.key,
    typeof values['identity.name'] === 'string' ? (values['identity.name'] as string) : undefined,
  );

  const options: SearchOption[] = field.options_source
    ? dynamic.options
    : (field.options ?? field.allowed?.options ?? []);

  switch (field.control) {
    case 'toggle': {
      // A presence toggle carries no value of its own — see payloadPath.ts.
      const label = isPresenceToggle(field) ? field.label : field.label;
      return (
        <div data-field-key={field.key}>
          <label
            className={cn(
              'flex items-start gap-3 py-2.5 px-3.5 rounded-lg border transition-all duration-150',
              value ? 'border-primary/40 bg-primary/5 shadow-sm' : 'bg-muted/20',
              isDisabled
                ? 'opacity-60 cursor-not-allowed'
                : 'cursor-pointer hover:border-primary/40 hover:bg-primary/5',
              invalid && 'border-destructive',
            )}
          >
            <Checkbox
              className="mt-0.5"
              checked={!!value}
              disabled={isDisabled}
              onCheckedChange={(checked) => {
                set(!!checked);
                onCommit?.();
              }}
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">{label}</p>
              {field.help && (
                <p className="text-xs text-muted-foreground leading-snug">{field.help}</p>
              )}
              {showNote && (
                <p className="text-[11px] text-muted-foreground mt-0.5">{field.note}</p>
              )}
              {errors.map((error, i) => (
                <p key={i} className="text-xs text-destructive mt-1">
                  {error.message}
                </p>
              ))}
            </div>
          </label>
        </div>
      );
    }

    case 'slider': {
      // A slider without bounds cannot be drawn — fall back to a number box so the
      // field is still editable rather than silently missing.
      if (!field.bounds) {
        return (
          <SearchFieldShell field={field} errors={errors} showNote={showNote}>
            <NumberControl
              id={field.key}
              value={value}
              onChange={set}
              onBlur={onCommit}
              disabled={isDisabled}
              invalid={invalid}
            />
          </SearchFieldShell>
        );
      }
      return (
        <SearchFieldShell
          field={field}
          errors={errors}
          showNote={showNote}
          valueChip={<ValueChip value={value} />}
        >
          <SliderControl
            id={field.key}
            bounds={field.bounds}
            presets={field.presets}
            value={value}
            onChange={set}
            onCommit={onCommit}
            disabled={isDisabled}
          />
        </SearchFieldShell>
      );
    }

    case 'int':
    case 'float':
      return (
        <SearchFieldShell field={field} errors={errors} showNote={showNote}>
          <NumberControl
            id={field.key}
            bounds={field.bounds}
            value={value}
            onChange={set}
            onBlur={onCommit}
            disabled={isDisabled}
            invalid={invalid}
            isFloat={field.control === 'float'}
          />
        </SearchFieldShell>
      );

    case 'select':
      return (
        <SearchFieldShell field={field} errors={errors} showNote={showNote}>
          <SelectControl
            id={field.key}
            options={options}
            value={value}
            onChange={(next) => {
              set(next);
              onCommit?.();
            }}
            onBlur={onCommit}
            disabled={isDisabled}
            multiple={field.allowed?.multiple}
            allowCustom={field.allowed?.allow_custom}
            clearable={canClear(field)}
            isLoading={dynamic.isLoading}
            waitingMessage={dynamic.isWaiting ? 'Select the field above first' : undefined}
            invalid={invalid}
          />
          {dynamic.error && (
            <p className="text-xs text-destructive mt-1">
              Could not load options: {dynamic.error}
            </p>
          )}
        </SearchFieldShell>
      );

    case 'textarea':
      return (
        <SearchFieldShell field={field} errors={errors} showNote={showNote}>
          <Textarea
            id={field.key}
            rows={3}
            className={cn('text-sm resize-y', invalid && 'border-destructive')}
            maxLength={field.allowed?.max_length}
            value={value == null ? '' : String(value)}
            disabled={isDisabled}
            onChange={(e) => set(e.target.value)}
            onBlur={onCommit}
          />
        </SearchFieldShell>
      );

    case 'group': {
      const itemFields = field.allowed?.item_fields ?? [];
      return (
        <SearchFieldShell field={field} errors={errors} showNote={showNote}>
          {isKeyedGroup(field) ? (
            <KeyedGroupControl
              itemFields={itemFields}
              keys={deriveKeyedGroupKeys(field, schema, values)}
              value={value}
              onChange={(map) => {
                set(map);
                onCommit?.();
              }}
              disabled={isDisabled}
            />
          ) : (
            <ArrayGroupControl
              itemFields={itemFields}
              catalog={groupCatalog ?? []}
              value={value}
              onChange={(rows) => {
                set(rows);
                onCommit?.();
              }}
              disabled={isDisabled}
            />
          )}
        </SearchFieldShell>
      );
    }

    case 'text':
    default:
      return (
        <SearchFieldShell field={field} errors={errors} showNote={showNote}>
          <Input
            id={field.key}
            className={cn('h-9 text-sm', invalid && 'border-destructive')}
            // Cosmetic hints only — the backend still owns the rule.
            maxLength={field.allowed?.max_length}
            value={value == null ? '' : String(value)}
            disabled={isDisabled}
            onChange={(e) => set(e.target.value)}
            onBlur={onCommit}
          />
        </SearchFieldShell>
      );
  }
}
