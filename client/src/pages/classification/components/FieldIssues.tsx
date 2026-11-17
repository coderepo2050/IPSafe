import { cn } from '@/lib/utils';
import type { Issue } from '../lib/validation';

interface FieldIssuesProps {
  issues: Issue[];
  field: string;
  /** Hide errors until the user has tried to continue. Warnings always show. */
  showErrors?: boolean;
  id?: string;
}

/** Inline messages under one input — errors in red, warnings in amber. */
export function FieldIssues({ issues, field, showErrors = true, id }: FieldIssuesProps) {
  const own = issues.filter((i) => i.field === field && (i.level === 'warning' || showErrors));
  if (own.length === 0) return null;
  return (
    <div id={id} className="space-y-0.5">
      {own.map((i) => (
        <p
          key={`${i.level}:${i.message}`}
          className={cn(
            'text-xs',
            i.level === 'error' ? 'text-destructive' : 'text-amber-700 dark:text-amber-400',
          )}
        >
          {i.message}
        </p>
      ))}
    </div>
  );
}

/** True when the field has a visible error (for `aria-invalid` / red borders). */
export function fieldInvalid(issues: Issue[], field: string, showErrors: boolean): boolean {
  return showErrors && issues.some((i) => i.field === field && i.level === 'error');
}
