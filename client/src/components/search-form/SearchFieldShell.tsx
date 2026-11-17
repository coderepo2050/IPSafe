/**
 * The frame every search-form control renders inside: label, required marker,
 * gating note, help text, and the error slot.
 *
 * Keeping this in one place is what makes the controls themselves tiny — they
 * render an input and nothing else. It is also the single definition of how a
 * backend validation message looks, so no control can invent its own treatment.
 */

import { AlertCircle, Info } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { describeAllowed, type SearchFieldError } from '@/lib/searchFormErrors';
import { fieldLabel, isFieldEnabled, type SearchField } from '@/types/searchFormSchema';

export interface SearchFieldShellProps {
  field: SearchField;
  errors: SearchFieldError[];
  /** Rendered to the right of the label — the slider's current-value chip. */
  valueChip?: React.ReactNode;
  /**
   * Whether `field.note` applies right now — see `shouldShowNote`. A note tied to
   * a `disabled_when` condition would otherwise contradict a live control.
   * Defaults to showing it, so callers that predate the flag are unaffected.
   */
  showNote?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function SearchFieldShell({
  field,
  errors,
  valueChip,
  showNote = true,
  children,
  className,
}: SearchFieldShellProps) {
  const hasError = errors.length > 0;
  const gated = !isFieldEnabled(field);

  return (
    <div
      className={cn('min-w-0', className)}
      data-field-key={field.key}
      data-has-error={hasError || undefined}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <Label
          htmlFor={field.key}
          className={cn(
            'text-xs font-semibold tracking-wide text-foreground',
            hasError && 'text-destructive',
          )}
        >
          {fieldLabel(field)}
          {field.required && <span className="text-destructive ml-0.5">*</span>}
        </Label>
        {valueChip}
      </div>

      {children}

      {/* A field the store cannot support, or an advisory the backend attached. */}
      {showNote && field.note && (
        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground mt-1">
          <Info className="w-3 h-3 mt-0.5 shrink-0" />
          <span>{field.note}</span>
        </p>
      )}

      {/* Help text is the backend's copy, shown verbatim. */}
      {field.help && !hasError && (
        <p className="text-xs text-muted-foreground mt-1 leading-snug">{field.help}</p>
      )}

      {/* Backend validation messages, rendered word-for-word. */}
      {errors.map((error, index) => {
        const hint = describeAllowed(error.allowed);
        return (
          <p
            key={`${error.code ?? 'err'}-${index}`}
            className="flex items-start gap-1.5 text-xs text-destructive mt-1"
          >
            <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" />
            <span>
              {error.message}
              {hint && <span className="text-muted-foreground ml-1">({hint})</span>}
            </span>
          </p>
        );
      })}

      {gated && !field.note && (
        <p className="text-[11px] text-muted-foreground mt-1">
          Not available for this pipeline's stores.
        </p>
      )}
    </div>
  );
}
