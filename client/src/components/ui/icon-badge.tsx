import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import type { LucideIcon } from "@/lib/icons";

const iconBadgeVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-xl transition-colors",
  {
    variants: {
      variant: {
        primary: "bg-primary/10 text-primary",
        secondary: "bg-secondary/80 text-secondary-foreground",
        success: "bg-[hsl(var(--success)/0.12)] text-[hsl(var(--success))]",
        warning: "bg-[hsl(var(--warning)/0.12)] text-[hsl(var(--warning))]",
        destructive:
          "bg-destructive/10 text-destructive",
        muted: "bg-muted text-muted-foreground",
      },
      size: {
        sm: "h-8 w-8 [&_svg]:size-4",
        md: "h-10 w-10 [&_svg]:size-5",
        lg: "h-12 w-12 [&_svg]:size-6",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface IconBadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof iconBadgeVariants> {
  icon: LucideIcon;
  strokeWidth?: number;
}

/**
 * IconBadge — Horizon-style filled icon container for nav, headers, and stat areas.
 */
export function IconBadge({
  icon: Icon,
  variant,
  size,
  strokeWidth = 1.75,
  className,
  ...props
}: IconBadgeProps) {
  return (
    <span className={cn(iconBadgeVariants({ variant, size }), className)} {...props}>
      <Icon strokeWidth={strokeWidth} aria-hidden="true" />
    </span>
  );
}

export { iconBadgeVariants };
