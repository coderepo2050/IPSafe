/**
 * `<ProfileFormRenderer>` — the one generic form for every profile page (FE-3).
 *
 * Give it a form definition (`input_fields` from the backend) plus the current
 * values, and it draws the whole form: grouped and ordered per the schema,
 * conditional fields shown/hidden per `when`, one error slot per field fed by
 * the backend's 422 body, and a form-level banner for errors the backend did
 * not attach to a specific field.
 *
 * What it deliberately does NOT do:
 *   - enforce any validation rule (naming, ranges, cross-field, required-when);
 *   - compose any validation wording of its own;
 *   - block a submit.
 * All of that is the backend's, surfaced through `errors`.
 *
 * Edit mode is just create mode with initial values: build them with
 * `buildInitialValues(inputFields, savedConfig)` from `@/types/profileSchema`,
 * which layers the saved config over the schema defaults and preserves keys the
 * schema does not declare so they round-trip untouched.
 */

import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  evaluateWhen,
  groupFields,
  resolveFields,
  type ProfileInputFields,
  type ResolvedProfileField,
} from '@/types/profileSchema';
import { EMPTY_DISTRIBUTED_ERRORS, type DistributedErrors } from '@/lib/profileErrors';
import { ProfileFormField } from './ProfileFormField';

/** What a custom field renderer receives. */
export interface RenderFieldContext {
  value: unknown;
  values: Record<string, unknown>;
  setValue: (key: string, value: unknown) => void;
  errors: DistributedErrors;
  disabled?: boolean;
}

/**
 * Optional per-field presentation override.
 *
 * Return a node to draw that field yourself; return `undefined` to fall through
 * to the standard widget. This is how a page keeps a bespoke presentation (a
 * card grid, a preview pane) while the field list, ordering, `when` logic,
 * error slots and value hydration still come from the shared schema machinery —
 * i.e. the page stops hardcoding WHICH fields exist without having to give up
 * HOW they look.
 */
export type RenderFieldOverride = (
  field: ResolvedProfileField,
  ctx: RenderFieldContext,
) => React.ReactNode | undefined;

export interface ProfileFormRendererProps {
  /** The form definition served by the backend. */
  inputFields: ProfileInputFields;
  /** Current values, keyed by schema field key. */
  values: Record<string, unknown>;
  /** Called with the full next value map whenever any field changes. */
  onChange: (values: Record<string, unknown>) => void;
  /** Backend 422 errors, already bucketed by `ProfileValidationError.distribute()`. */
  errors?: DistributedErrors;
  /** Static option lists a `secondary_option` field draws from. */
  capabilityOptions?: Record<string, unknown>;
  disabled?: boolean;
  /** Fired when a field loses focus — hook a dry-run up here (FE-5). */
  onFieldBlur?: () => void;
  /** Shown when the schema declares no renderable fields. */
  emptyMessage?: string;
  className?: string;
  /** Draw specific fields yourself; return `undefined` to use the standard widget. */
  renderField?: RenderFieldOverride;
}

export function ProfileFormRenderer({
  inputFields,
  values,
  onChange,
  errors = EMPTY_DISTRIBUTED_ERRORS,
  capabilityOptions,
  disabled,
  onFieldBlur,
  emptyMessage = 'This variant declares no configurable fields.',
  className,
  renderField,
}: ProfileFormRendererProps) {
  const fields = resolveFields(inputFields);
  const groups = groupFields(fields);

  const handleFieldChange = (key: string, value: unknown) => {
    onChange({ ...values, [key]: value });
  };

  const hasVisibleField = fields.some((field) => evaluateWhen(field.spec.when, values));

  return (
    <div className={className ?? 'space-y-5'}>
      {/* Form-level banner: errors the backend did not attach to a field. */}
      {errors.formLevel.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="space-y-1">
            {errors.formLevel.map((err, i) => (
              <p key={i} className="text-sm">{err.message}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {!hasVisibleField ? (
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        groups.map((group) => {
          const visible = group.fields.filter((field) => evaluateWhen(field.spec.when, values));
          if (visible.length === 0) return null;

          return (
            <section key={group.name ?? '__ungrouped__'} className="space-y-4">
              {group.name && (
                <h4 className="text-sm font-semibold text-foreground">{group.name}</h4>
              )}
              <div className="space-y-4">
                {visible.map((field) => {
                  const custom = renderField?.(field, {
                    value: values[field.key],
                    values,
                    setValue: handleFieldChange,
                    errors,
                    disabled,
                  });
                  if (custom !== undefined) {
                    return <div key={field.path}>{custom}</div>;
                  }
                  return (
                    <ProfileFormField
                      key={field.path}
                      field={field}
                      value={values[field.key]}
                      siblings={values}
                      onChange={handleFieldChange}
                      errors={errors}
                      capabilityOptions={capabilityOptions}
                      disabled={disabled}
                      onBlur={onFieldBlur}
                    />
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
