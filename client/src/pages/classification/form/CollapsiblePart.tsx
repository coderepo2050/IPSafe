import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, Check, ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { Issue } from '../lib/validation';

export type PartTone = 'neutral' | 'success' | 'warning' | 'danger';

const PILL: Record<PartTone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  warning: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  danger: 'border-destructive/40 bg-destructive/10 text-destructive',
};

interface CollapsiblePartProps {
  step: number;
  icon: LucideIcon;
  title: string;
  subtitle: string;
  status: { tone: PartTone; text: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Issues this part owns: errors after a save attempt, warnings always. */
  issues?: Issue[];
  showErrors?: boolean;
  /** Primary action, bottom-right (opens the part's modal). */
  action?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * One numbered, collapsible part of the profile editor. The header alone tells
 * the user where the part stands (status pill), so collapsed parts stay useful.
 */
export function CollapsiblePart({
  step,
  icon: Icon,
  title,
  subtitle,
  status,
  open,
  onOpenChange,
  issues = [],
  showErrors = false,
  action,
  children,
}: CollapsiblePartProps) {
  const errors = showErrors ? issues.filter((i) => i.level === 'error') : [];
  const warnings = issues.filter((i) => i.level === 'warning');
  const done = status.tone === 'success';
  const id = `clf-part-${step}`;

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className={cn(
        'rounded-xl border bg-card shadow-sm transition-shadow',
        open && 'shadow-md',
        errors.length > 0 && 'border-destructive/60',
      )}
    >
      <CollapsibleTrigger
        className="group flex w-full items-center gap-3 rounded-xl px-4 py-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:gap-4 sm:px-5"
        aria-controls={id}
      >
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
            done ? 'bg-emerald-500 text-white' : errors.length ? 'bg-destructive text-destructive-foreground' : 'bg-primary/10 text-primary',
          )}
          aria-hidden
        >
          {done ? <Check className="h-4 w-4" /> : step}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <Icon className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
            <span className="truncate text-base font-semibold">{title}</span>
          </span>
          <span className="block truncate text-xs text-muted-foreground sm:text-sm">{subtitle}</span>
        </span>
        <span className={cn('hidden shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium sm:inline-block', PILL[status.tone])}>
          {status.text}
        </span>
        <ChevronDown
          className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
          aria-hidden
        />
      </CollapsibleTrigger>

      <CollapsibleContent id={id}>
        <div className="space-y-4 border-t px-4 pb-5 pt-4 sm:px-5">
          {/* Status pill is hidden in the header on phones — show it here instead */}
          <span className={cn('inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium sm:hidden', PILL[status.tone])}>
            {status.text}
          </span>

          {errors.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
              {errors.map((e) => (
                <li key={e.message} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {e.message}
                </li>
              ))}
            </ul>
          )}

          {children}

          {warnings.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800 dark:text-amber-300">
              {warnings.map((w) => (
                <li key={w.message} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {w.message}
                </li>
              ))}
            </ul>
          )}

          {action && <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{action}</div>}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
