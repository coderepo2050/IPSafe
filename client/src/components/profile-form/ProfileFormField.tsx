/**
 * One field of a headless profile form (FE-3).
 *
 * The render map here is exactly the table in the frontend requirements §FE-3:
 *
 *   string              -> text input
 *   text                -> textarea
 *   integer / number    -> numeric input
 *   boolean             -> switch
 *   select              -> dropdown from static `options`
 *   multiselect         -> checkbox set over a fixed option list, saved as an
 *                          array; options may be resolved from a sibling field
 *                          via `options_from`
 *   db_identifier       -> text input (renders like `string`; the naming rule is
 *                          enforced backend-side and arrives as a 422)
 *   connection_profile  -> <ConnectionProfileSelect category>
 *   model               -> <ModelSelect connection>
 *   secondary_option    -> dropdown from the variant's `capability_options`
 *   object              -> sub-form built from `properties`
 *   array               -> repeatable sub-form built from `item_schema`
 *
 * Every field owns an error slot fed by the backend's 422 body. The messages are
 * rendered verbatim — this component never composes validation wording, and it
 * never blocks a save. Enforcement is entirely the backend's.
 */

import { Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  effectiveFieldType,
  fieldHelp,
  fieldLabel,
  fieldOptions,
  fieldRequired,
  evaluateWhen,
  resolveFields,
  groupFields,
  type ProfileFieldOption,
  type ProfileFieldSpec,
  type ResolvedProfileField,
} from '@/types/profileSchema';
import { errorsForField, type DistributedErrors } from '@/lib/profileErrors';
import { ConnectionProfileSelect } from './ConnectionProfileSelect';
import { ModelSelect } from './ModelSelect';

export interface ProfileFormFieldProps {
  field: ResolvedProfileField;
  /** Current value for this field. */
  value: unknown;
  /** Sibling values, for `when` conditions and `model`'s connection lookup. */
  siblings: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  /** Backend 422 errors, bucketed per field path. */
  errors: DistributedErrors;
  /** Static option lists a `secondary_option` field draws from. */
  capabilityOptions?: Record<string, unknown>;
  disabled?: boolean;
  /** Fired on blur so the page can trigger a dry-run. */
  onBlur?: () => void;
}

/** Normalise the two option spellings the backend uses. */
function optionEntries(options: ProfileFieldOption[] | undefined) {
  if (!Array.isArray(options)) return [];
  return options
    .map((option) => {
      if (option !== null && typeof option === 'object') {
        return {
          value: String(option.value),
          label: String(option.label ?? option.value),
          description: option.description,
        };
      }
      return { value: String(option), label: String(option), description: undefined };
    })
    // A Radix <SelectItem> may not carry an empty value.
    .filter((o) => o.value !== '');
}

/**
 * The options a `select` / `multiselect` should offer right now.
 *
 * `options_from` lets one field's choices depend on another's current value
 * without either field knowing what the other means — the map is plain data
 * supplied by whoever built the schema. Falls back to the static `options` when
 * the sibling is unset or the map has no entry for its value.
 */
function resolveOptions(
  spec: ProfileFieldSpec,
  siblings: Record<string, unknown>,
): ProfileFieldOption[] | undefined {
  // `fieldOptions` accepts either spelling the backend uses (`options` / `allowed`).
  const staticOptions = fieldOptions(spec);
  const from = spec.options_from;
  if (!from) return staticOptions;

  const key = siblings[from.field];
  if (key == null || key === '') return staticOptions;

  return from.map[String(key)] ?? staticOptions;
}

/** Label + required marker + help text + error slot around any control. */
function FieldShell({
  id,
  field,
  errors,
  children,
  inline,
}: {
  id: string;
  field: ResolvedProfileField;
  errors: DistributedErrors;
  children: React.ReactNode;
  inline?: boolean;
}) {
  const label = fieldLabel(field.key, field.spec);
  const help = fieldHelp(field.spec);
  const required = fieldRequired(field.spec);
  const fieldErrors = errorsForField(errors, field.path);

  const labelNode = (
    <Label htmlFor={id} className="text-sm font-medium">
      {label}
      {required === 'always' && <span className="ml-1 text-destructive">*</span>}
    </Label>
  );

  if (inline) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            {labelNode}
            {help && <p className="mt-0.5 text-xs leading-tight text-muted-foreground">{help}</p>}
          </div>
          <div className="shrink-0">{children}</div>
        </div>
        {fieldErrors.map((err, i) => (
          <p key={i} className="text-xs text-destructive">{err.message}</p>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {labelNode}
      {children}
      {help && <p className="text-xs leading-tight text-muted-foreground">{help}</p>}
      {fieldErrors.map((err, i) => (
        <p key={i} className="text-xs text-destructive">{err.message}</p>
      ))}
    </div>
  );
}

export function ProfileFormField({
  field,
  value,
  siblings,
  onChange,
  errors,
  capabilityOptions,
  disabled,
  onBlur,
}: ProfileFormFieldProps) {
  const { key, spec } = field;
  const id = `profile-field-${field.path.replace(/\./g, '-')}`;
  const invalid = errorsForField(errors, field.path).length > 0;
  const help = fieldHelp(spec);
  const placeholder = spec.placeholder;

  const set = (next: unknown) => onChange(key, next);

  // Cosmetic hints only — read from `validation`, never enforced here.
  const maxLength =
    typeof spec.validation?.max_length === 'number' ? spec.validation.max_length : undefined;

  // Not `spec.type` directly: a scalar field carrying an enum (`allowed` or
  // `options`) is a dropdown, not a text box. See `effectiveFieldType`.
  switch (effectiveFieldType(spec)) {
    // ── boolean → switch ────────────────────────────────────────────────────
    case 'boolean':
      return (
        <FieldShell id={id} field={field} errors={errors} inline>
          <Switch
            id={id}
            checked={Boolean(value)}
            onCheckedChange={(checked) => set(checked)}
            disabled={disabled}
          />
        </FieldShell>
      );

    // ── select → dropdown from static options ───────────────────────────────
    case 'select': {
      const options = optionEntries(resolveOptions(spec, siblings));
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <Select
            value={value != null && value !== '' ? String(value) : ''}
            onValueChange={set}
            disabled={disabled}
          >
            <SelectTrigger
              id={id}
              className={`h-9 text-sm ${invalid ? 'border-destructive focus:ring-destructive' : ''}`}
            >
              <SelectValue placeholder={placeholder || 'Select an option'} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value} className="text-sm">
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldShell>
      );
    }

    // ── multiselect → checkbox set over a fixed option list ─────────────────
    // Saved as an array of the chosen values. Options are either static or
    // resolved from a sibling field (`options_from`), which is how the pack-
    // scoped type filter narrows itself when the ontology pack changes.
    case 'multiselect': {
      const options = optionEntries(resolveOptions(spec, siblings));
      const selected = Array.isArray(value) ? value.map(String) : [];
      const selectedSet = new Set(selected);

      // A saved value whose option the current source no longer offers (the pack
      // was switched, or the backend dropped a type) stays visible and
      // deselectable rather than vanishing silently.
      const orphaned = selected.filter((v) => !options.some((o) => o.value === v));

      const toggle = (optionValue: string, checked: boolean) => {
        const next = checked
          ? [...selected, optionValue]
          : selected.filter((v) => v !== optionValue);
        // Preserve the option list's order so the saved array is stable across
        // edits rather than reflecting click order.
        const ordered = options.map((o) => o.value).filter((v) => next.includes(v));
        set([...ordered, ...orphaned.filter((v) => next.includes(v))]);
      };

      return (
        <FieldShell id={id} field={field} errors={errors}>
          {options.length === 0 && orphaned.length === 0 ? (
            <p className="text-xs italic text-muted-foreground">
              {placeholder || 'No options available yet.'}
            </p>
          ) : (
            <div
              className={`max-h-48 space-y-1.5 overflow-y-auto rounded-md border p-2.5 ${
                invalid ? 'border-destructive' : 'border-border'
              }`}
            >
              {[...options, ...orphaned.map((v) => ({ value: v, label: `${v} (not in current list)`, description: undefined }))].map(
                (option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={selectedSet.has(option.value)}
                      onCheckedChange={(checked) => toggle(option.value, checked === true)}
                      disabled={disabled}
                    />
                    <span className="min-w-0 truncate">{option.label}</span>
                  </label>
                ),
              )}
            </div>
          )}
          {/* A count, not an interpretation — this widget does not know what an
              empty selection means to any particular backend. */}
          {options.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {selected.length} of {options.length} selected
            </p>
          )}
        </FieldShell>
      );
    }

    // ── secondary_option → dropdown from the variant's capability_options ───
    case 'secondary_option': {
      const sourceKey = spec.options_source || key;
      const raw = capabilityOptions?.[sourceKey];
      const options = optionEntries(
        (Array.isArray(raw) ? raw : spec.options) as ProfileFieldOption[] | undefined,
      );
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <Select
            value={value != null && value !== '' ? String(value) : ''}
            onValueChange={set}
            disabled={disabled || options.length === 0}
          >
            <SelectTrigger
              id={id}
              className={`h-9 text-sm ${invalid ? 'border-destructive focus:ring-destructive' : ''}`}
            >
              <SelectValue
                placeholder={options.length === 0 ? 'No options available' : placeholder || 'Select an option'}
              />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value} className="text-sm">
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldShell>
      );
    }

    // ── connection_profile → shared picker, filtered by category ────────────
    case 'connection_profile':
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <ConnectionProfileSelect
            id={id}
            category={spec.connection_category}
            value={typeof value === 'string' ? value : ''}
            onChange={set}
            disabled={disabled}
            placeholder={placeholder}
            invalid={invalid}
            valueKey={spec.connection_value === 'connection_id' ? 'connection_id' : 'name'}
          />
        </FieldShell>
      );

    // ── model → shared picker, driven by the sibling connection field ───────
    case 'model': {
      const connectionField = spec.connection_field || 'ConnectionProfile';
      const connection = siblings[connectionField];
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <ModelSelect
            id={id}
            connection={typeof connection === 'string' ? connection : undefined}
            value={typeof value === 'string' ? value : ''}
            onChange={set}
            disabled={disabled}
            placeholder={placeholder}
            invalid={invalid}
          />
        </FieldShell>
      );
    }

    // ── integer / number → numeric input ────────────────────────────────────
    case 'integer':
    case 'number':
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <Input
            id={id}
            type="number"
            step={spec.type === 'number' ? 'any' : 1}
            value={value == null || value === '' ? '' : String(value)}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                set('');
                return;
              }
              const parsed = spec.type === 'integer' ? parseInt(raw, 10) : parseFloat(raw);
              // Keep the raw text when it is not yet a number (e.g. "-" mid-typing)
              // so the input never fights the user. The backend validates the value.
              set(Number.isNaN(parsed) ? raw : parsed);
            }}
            onBlur={onBlur}
            disabled={disabled}
            placeholder={placeholder || help}
            className={`h-9 text-sm ${invalid ? 'border-destructive focus-visible:ring-destructive' : ''}`}
          />
        </FieldShell>
      );

    // ── text → textarea ─────────────────────────────────────────────────────
    case 'text':
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <Textarea
            id={id}
            value={typeof value === 'string' ? value : value == null ? '' : String(value)}
            onChange={(e) => set(e.target.value)}
            onBlur={onBlur}
            disabled={disabled}
            placeholder={placeholder || help}
            maxLength={maxLength}
            className={`min-h-[72px] resize-y text-sm ${invalid ? 'border-destructive focus-visible:ring-destructive' : ''}`}
          />
        </FieldShell>
      );

    // ── json → raw object editor ────────────────────────────────────────────
    case 'json':
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <Textarea
            id={id}
            value={
              typeof value === 'object' && value !== null
                ? JSON.stringify(value, null, 2)
                : value == null
                  ? ''
                  : String(value)
            }
            onChange={(e) => {
              try {
                set(JSON.parse(e.target.value));
              } catch {
                // Hold the raw text while it is mid-edit and not yet valid JSON.
                set(e.target.value);
              }
            }}
            onBlur={onBlur}
            disabled={disabled}
            spellCheck={false}
            placeholder={placeholder || '{}'}
            className={`min-h-[72px] resize-y font-mono text-xs ${invalid ? 'border-destructive focus-visible:ring-destructive' : ''}`}
          />
        </FieldShell>
      );

    // ── object → sub-form built from `properties` ───────────────────────────
    case 'object': {
      const objectValue = (value && typeof value === 'object' && !Array.isArray(value)
        ? value
        : {}) as Record<string, unknown>;
      const subFields = resolveFields(spec.properties, field.path);
      const label = fieldLabel(key, spec);

      // No declared sub-shape yet (backend phase P3) — fall back to a raw JSON
      // editor rather than rendering an empty box.
      if (subFields.length === 0) {
        return (
          <FieldShell id={id} field={field} errors={errors}>
            <Textarea
              id={id}
              value={JSON.stringify(objectValue, null, 2)}
              onChange={(e) => {
                try {
                  set(JSON.parse(e.target.value));
                } catch {
                  /* keep the last valid object while the text is mid-edit */
                }
              }}
              onBlur={onBlur}
              disabled={disabled}
              spellCheck={false}
              className="min-h-[72px] resize-y font-mono text-xs"
            />
          </FieldShell>
        );
      }

      return (
        <div className="space-y-3 rounded-md border border-border p-3">
          <div>
            <p className="text-sm font-medium">{label}</p>
            {help && <p className="mt-0.5 text-xs text-muted-foreground">{help}</p>}
          </div>
          {errorsForField(errors, field.path).map((err, i) => (
            <p key={i} className="text-xs text-destructive">{err.message}</p>
          ))}
          <div className="space-y-3">
            {groupFields(subFields).map((group) => (
              <div key={group.name ?? '__ungrouped__'} className="space-y-3">
                {group.name && (
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.name}
                  </p>
                )}
                {group.fields
                  .filter((sub) => evaluateWhen(sub.spec.when, objectValue))
                  .map((sub) => (
                    <ProfileFormField
                      key={sub.path}
                      field={sub}
                      value={objectValue[sub.key]}
                      siblings={objectValue}
                      onChange={(subKey, subValue) =>
                        set({ ...objectValue, [subKey]: subValue })
                      }
                      errors={errors}
                      capabilityOptions={capabilityOptions}
                      disabled={disabled}
                      onBlur={onBlur}
                    />
                  ))}
              </div>
            ))}
          </div>
        </div>
      );
    }

    // ── array → repeatable sub-form built from `item_schema` ────────────────
    case 'array': {
      const items = Array.isArray(value) ? value : [];
      const itemSchema: ProfileFieldSpec = spec.item_schema || { type: 'string' };
      const label = fieldLabel(key, spec);
      const isScalarItem = itemSchema.type !== 'object';

      const updateItem = (index: number, next: unknown) => {
        const copy = [...items];
        copy[index] = next;
        set(copy);
      };
      const removeItem = (index: number) => set(items.filter((_, i) => i !== index));
      const addItem = () => set([...items, isScalarItem ? '' : {}]);

      return (
        <div className="space-y-2 rounded-md border border-border p-3">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {label}
                {fieldRequired(spec) === 'always' && <span className="ml-1 text-destructive">*</span>}
              </p>
              {help && <p className="mt-0.5 text-xs text-muted-foreground">{help}</p>}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addItem}
              disabled={disabled}
              className="h-7 shrink-0 gap-1 text-xs"
            >
              <Plus className="h-3 w-3" /> Add
            </Button>
          </div>

          {errorsForField(errors, field.path).map((err, i) => (
            <p key={i} className="text-xs text-destructive">{err.message}</p>
          ))}

          {items.length === 0 ? (
            <p className="text-xs italic text-muted-foreground">No entries yet.</p>
          ) : (
            <div className="space-y-2">
              {items.map((item, index) => (
                <div key={index} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    {isScalarItem ? (
                      <Input
                        value={item == null ? '' : String(item)}
                        onChange={(e) => updateItem(index, e.target.value)}
                        onBlur={onBlur}
                        disabled={disabled}
                        placeholder={itemSchema.placeholder}
                        className={`h-9 text-sm ${
                          errorsForField(errors, `${field.path}.${index}`).length > 0
                            ? 'border-destructive focus-visible:ring-destructive'
                            : ''
                        }`}
                      />
                    ) : (
                      <ProfileFormField
                        field={{ key: String(index), path: `${field.path}.${index}`, spec: itemSchema }}
                        value={item}
                        siblings={(item && typeof item === 'object' ? item : {}) as Record<string, unknown>}
                        onChange={(_subKey, subValue) => updateItem(index, subValue)}
                        errors={errors}
                        capabilityOptions={capabilityOptions}
                        disabled={disabled}
                        onBlur={onBlur}
                      />
                    )}
                    {errorsForField(errors, `${field.path}.${index}`).map((err, i) => (
                      <p key={i} className="mt-1 text-xs text-destructive">{err.message}</p>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeItem(index)}
                    disabled={disabled}
                    className="h-9 shrink-0 px-2 text-muted-foreground hover:text-destructive"
                    aria-label={`Remove ${label} entry ${index + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // ── string, db_identifier, and any type the backend adds later ──────────
    // `db_identifier` deliberately renders exactly like `string`: the naming
    // rule (Postgres identifier / Qdrant collection) is a backend rule and
    // arrives as a 422 on the field, never as a client-side regex.
    case 'string':
    case 'db_identifier':
    default:
      return (
        <FieldShell id={id} field={field} errors={errors}>
          <Input
            id={id}
            type="text"
            value={typeof value === 'string' ? value : value == null ? '' : String(value)}
            onChange={(e) => set(e.target.value)}
            onBlur={onBlur}
            disabled={disabled}
            placeholder={placeholder || help}
            maxLength={maxLength}
            className={`h-9 text-sm ${invalid ? 'border-destructive focus-visible:ring-destructive' : ''}`}
          />
        </FieldShell>
      );
  }
}
