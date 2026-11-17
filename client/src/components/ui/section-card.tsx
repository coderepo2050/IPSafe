import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

interface SectionCardProps {
  /** Section heading */
  title?: string;
  /** Optional descriptive text below the title */
  description?: string;
  /** Actions / controls rendered to the right of the title */
  actions?: ReactNode;
  /** Card body content */
  children: ReactNode;
  /** Additional className for the outer Card */
  className?: string;
  /** Additional className for the CardContent wrapper */
  contentClassName?: string;
  /** Remove default padding from card content */
  noPadding?: boolean;
}

/**
 * SectionCard
 *
 * A consistent card wrapper for page content sections.
 * Replaces repetitive <Card><CardHeader>...</CardHeader><CardContent>...</CardContent></Card> patterns.
 *
 * Usage:
 *   <SectionCard title="Configuration" description="Adjust chunking settings below">
 *     <YourContent />
 *   </SectionCard>
 *
 *   // With actions:
 *   <SectionCard title="Profiles" actions={<Button size="sm">Add</Button>}>
 *     <YourContent />
 *   </SectionCard>
 *
 *   // Without header:
 *   <SectionCard noPadding>
 *     <DataTable />
 *   </SectionCard>
 */
export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
  contentClassName,
  noPadding = false,
}: SectionCardProps) {
  const hasHeader = title || description || actions;

  return (
    <Card className={cn("shadow-sm", className)}>
      {hasHeader && (
        <CardHeader className="flex flex-row items-start justify-between gap-4 pb-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            {title && (
              <CardTitle className="text-base font-semibold">{title}</CardTitle>
            )}
            {description && (
              <CardDescription className="text-sm">{description}</CardDescription>
            )}
          </div>
          {actions && (
            <div className="flex items-center gap-2 shrink-0">{actions}</div>
          )}
        </CardHeader>
      )}
      <CardContent className={cn(noPadding ? "p-0" : "pt-0", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}
