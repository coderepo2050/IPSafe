/**
 * `<SearchFormRenderer>` — draws the entire Create / Edit Search API form from the
 * backend's schema.
 *
 * Sections come from `sections[]` in `sort_order` (the first one starts expanded);
 * fields are bucketed by their own `section` key; `visible_when` decides what is
 * drawn; each field gets an error slot fed by the backend's 422 body.
 *
 * What it deliberately does NOT do:
 *   - enforce any validation rule,
 *   - compose any validation wording,
 *   - block a submit.
 * All of that belongs to the backend and arrives through `errors`.
 */

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { IconChevronDown } from '@/lib/icons';
import { cn } from '@/lib/utils';
import {
  countSectionErrors,
  errorsFor,
  NO_SEARCH_ERRORS,
  type SearchErrors,
} from '@/lib/searchFormErrors';
import {
  applyOptionSets,
  visibleSections,
  type SearchField,
  type SearchFormSchema,
  type SearchFormValues,
} from '@/types/searchFormSchema';
import { SearchFormField } from './SearchFormField';
import type { GroupRowCatalogEntry } from './controls/GroupControl';

export interface SearchFormRendererProps {
  schema: SearchFormSchema;
  values: SearchFormValues;
  onChange: (values: SearchFormValues) => void;
  errors?: SearchErrors;
  /** Fired when an edit settles — the page hooks the debounced dry-run here. */
  onCommit?: () => void;
  disabled?: boolean;
  /** Rows an array `group` may expose, keyed by field key. */
  groupCatalogs?: Record<string, GroupRowCatalogEntry[]>;
  /** Expand this section and focus its field — set after a failed submit. */
  focusFieldKey?: string | null;
  /**
   * Edit mode: the field keys whose current value came from the saved config
   * rather than from a schema default. Each section counts its own and shows the
   * total, and the first section that has any is the one opened on arrival.
   *
   * Without this the page opens on section 1 — "Search Architecture", the one
   * block a saved config never carries a value for — so an edit that hydrated
   * perfectly still looks like nothing loaded.
   */
  savedValueKeys?: string[];
  /**
   * Called instead of applying an option's `sets` map directly, so the page can
   * ask first. It receives the field, the option's label and a callback that
   * performs the write; not calling it cancels. Omit to apply immediately.
   *
   * Exists because applying a `sets` map resets every defaulted field, which is
   * routine while creating and destructive while editing.
   */
  onConfirmPreset?: (request: PresetRequest) => void;
}

/** A pending `sets` application, handed to the page so it can confirm it. */
export interface PresetRequest {
  field: SearchField;
  optionValue: unknown;
  /** Performs the write. Not calling it cancels the selection. */
  apply: () => void;
}

/** Fields whose control draws its own label — the shell would duplicate it. */
const FULL_WIDTH_CONTROLS = new Set(['group', 'textarea', 'toggle']);

export function SearchFormRenderer({
  schema,
  values,
  onChange,
  errors = NO_SEARCH_ERRORS,
  onCommit,
  disabled,
  groupCatalogs,
  focusFieldKey,
  onConfirmPreset,
  savedValueKeys,
}: SearchFormRendererProps) {
  const sections = useMemo(() => visibleSections(schema, values), [schema, values]);

  const savedKeys = useMemo(() => new Set(savedValueKeys ?? []), [savedValueKeys]);
  const savedCountFor = (fields: SearchField[]) =>
    fields.reduce((total, field) => total + (savedKeys.has(field.key) ? 1 : 0), 0);

  // Opens on the first section carrying saved values, else on the first section;
  // the user's toggles win from then on.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const withSaved = sections.findIndex((entry) => savedCountFor(entry.fields) > 0);
    const openIndex = withSaved === -1 ? 0 : withSaved;
    const initial: Record<string, boolean> = {};
    sections.forEach((entry, index) => {
      initial[entry.section.key] = index === openIndex;
    });
    return initial;
  });

  // A section the schema only just revealed starts collapsed rather than absent.
  useEffect(() => {
    setExpanded((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const entry of sections) {
        if (next[entry.section.key] === undefined) {
          next[entry.section.key] = false;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [sections]);

  // After a failed submit: open the owning section, then scroll to the field.
  useEffect(() => {
    if (!focusFieldKey) return;

    const owner = sections.find((entry) =>
      entry.fields.some((field) => field.key === focusFieldKey),
    );
    if (owner) setExpanded((previous) => ({ ...previous, [owner.section.key]: true }));

    // One frame, so the section has rendered before we look for the input.
    const timer = window.setTimeout(() => {
      const node = document.querySelector<HTMLElement>(`[data-field-key="${focusFieldKey}"]`);
      node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node?.querySelector<HTMLElement>('input, textarea, button, [role="combobox"]')?.focus();
    }, 60);

    return () => window.clearTimeout(timer);
  }, [focusFieldKey, sections]);

  const toggle = (key: string) =>
    setExpanded((previous) => ({ ...previous, [key]: !previous[key] }));

  /**
   * Single entry point for every edit.
   *
   * An option carrying a `sets` map (the Search Architecture cards) rewrites many
   * fields at once, so it is computed into ONE next-values object and handed to
   * `onChange` in one call — writing the entries one by one through this same
   * setter would land only the last of them, since each call spreads the same
   * snapshot of `values`.
   */
  const setValue = (key: string, value: unknown) => {
    const field = schema.fields.find((f) => f.key === key);
    const preset = field ? applyOptionSets(schema, values, field, value) : null;

    if (!field || !preset) {
      onChange({ ...values, [key]: value });
      return;
    }

    const apply = () => onChange(preset);
    if (onConfirmPreset) onConfirmPreset({ field, optionValue: value, apply });
    else apply();
  };

  return (
    <div className="space-y-4">
      {/* Errors the backend did not attach to a field we render. */}
      {errors.formLevel.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="space-y-1">
            {errors.formLevel.map((error, index) => (
              <p key={index} className="text-sm">
                {error.field ? `${error.field}: ` : ''}
                {error.message}
              </p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {sections.map(({ section, fields, synthesized }, index) => {
        const isOpen = expanded[section.key] ?? false;
        const errorCount = countSectionErrors(errors, fields.map((f) => f.key));
        const savedCount = savedCountFor(fields);

        return (
          <Card
            key={section.key}
            className={cn(
              'rounded-xl overflow-hidden shadow-sm transition-shadow duration-200',
              isOpen ? 'border-border shadow-md' : 'border-border/70 hover:shadow-md hover:border-border',
            )}
          >
            <button
              type="button"
              onClick={() => toggle(section.key)}
              aria-expanded={isOpen}
              className={cn(
                'w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors group',
                isOpen ? 'bg-muted/40' : 'hover:bg-muted/30',
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={cn(
                    'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold tabular-nums transition-colors',
                    isOpen
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary',
                  )}
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <p className="font-semibold text-sm text-foreground leading-tight truncate">
                  {section.label}
                </p>
                {/* The schema served these fields but declared no section for them.
                    Shown rather than dropped; badged so the gap is visible. */}
                {synthesized && (
                  <Badge variant="outline" className="h-5 px-2 text-[10px] font-normal">
                    section not declared by schema
                  </Badge>
                )}
                {errorCount > 0 && (
                  <Badge variant="destructive" className="h-5 px-2 text-[10px]">
                    {errorCount} {errorCount === 1 ? 'error' : 'errors'}
                  </Badge>
                )}
                {/* Edit mode: says at a glance that the section's values came from
                    the saved config, without having to expand it to find out. */}
                {savedCount > 0 && (
                  <Badge variant="secondary" className="h-5 px-2 text-[10px] font-normal">
                    {savedCount} saved
                  </Badge>
                )}
              </div>
              <span
                className={cn(
                  'ml-4 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-all duration-200',
                  isOpen
                    ? 'border-primary/25 bg-primary/10 text-primary'
                    : 'border-border bg-background text-muted-foreground group-hover:border-primary/25 group-hover:text-primary',
                )}
              >
                <IconChevronDown
                  className={cn(
                    'w-3.5 h-3.5 transition-transform duration-200',
                    !isOpen && '-rotate-90',
                  )}
                />
              </span>
            </button>

            {isOpen && (
              <div className="border-t px-5 pt-5 pb-6 bg-card animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                  {fields.map((field) => (
                    <div
                      key={field.key}
                      className={cn(
                        FULL_WIDTH_CONTROLS.has(field.control) && 'md:col-span-2',
                      )}
                    >
                      <SearchFormField
                        field={field}
                        schema={schema}
                        values={values}
                        errors={errorsFor(errors, field.key)}
                        onChange={setValue}
                        onCommit={onCommit}
                        disabled={disabled}
                        groupCatalog={groupCatalogs?.[field.key]}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
