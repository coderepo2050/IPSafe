import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { IconBadge } from "@/components/ui/icon-badge";
import type { LucideIcon } from "@/lib/icons";
import type { VariantProps } from "class-variance-authority";
import type { iconBadgeVariants } from "@/components/ui/icon-badge";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconVariant?: VariantProps<typeof iconBadgeVariants>["variant"];
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** PageHeader — consistent page-level header with optional icon badge and actions. */
export function PageHeader({
  title,
  subtitle,
  icon,
  iconVariant = "primary",
  actions,
  children,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-0", className)}>
      <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {icon && (
            <IconBadge icon={icon} variant={iconVariant} size="lg" className="mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1 text-sm leading-snug text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2 pt-0.5">{actions}</div>
        )}
      </div>
      {children && <div className="px-6 pb-2">{children}</div>}
      <Separator />
    </div>
  );
}
