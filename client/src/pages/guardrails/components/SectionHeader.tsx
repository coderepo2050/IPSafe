import { cn } from "@/lib/utils";

interface SectionHeaderProps {
  icon?: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons / toggles shown on the right. */
  actions?: React.ReactNode;
  /** Shown left of the icon (e.g. a back button). */
  leading?: React.ReactNode;
  className?: string;
}

/**
 * One header style for every guardrails sub-page (Policies, Editor, Test, Feed,
 * Catalog Admin) so they sit consistently under the shared Guardrails header.
 */
export function SectionHeader({ icon: Icon, title, description, actions, leading, className }: SectionHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-3 md:flex-row md:items-center md:justify-between", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-[18px] w-[18px]" />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold tracking-tight">{title}</h2>
          {description && <p className="text-xs text-muted-foreground md:text-sm">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0">{actions}</div>}
    </div>
  );
}

export default SectionHeader;
