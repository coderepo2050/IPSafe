import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "text-foreground",
        soft:
          "border-transparent bg-primary/10 text-primary hover:bg-primary/15",
        softSuccess:
          "border-transparent bg-[hsl(var(--success)/0.12)] text-[hsl(var(--success))]",
        softWarning:
          "border-transparent bg-[hsl(var(--warning)/0.12)] text-[hsl(var(--warning))]",
        softInfo:
          "border-transparent bg-primary/12 text-primary",
        softAccent:
          "border-transparent bg-[hsl(var(--success)/0.15)] text-[hsl(var(--success))]",
        softCaution:
          "border-transparent bg-[hsl(var(--warning)/0.15)] text-[hsl(var(--warning))]",
        softDanger:
          "border-transparent bg-destructive/15 text-destructive",
        // Material UI status badges
        success: 
          "materialui:border-transparent materialui:bg-green-500 materialui:text-white materialui:hover:bg-green-600 materialui:shadow-sm",
        warning: 
          "materialui:border-transparent materialui:bg-orange-500 materialui:text-white materialui:hover:bg-orange-600 materialui:shadow-sm",
        info: 
          "materialui:border-transparent materialui:bg-blue-500 materialui:text-white materialui:hover:bg-blue-600 materialui:shadow-sm",
        error: 
          "materialui:border-transparent materialui:bg-red-500 materialui:text-white materialui:hover:bg-red-600 materialui:shadow-sm",
        online: 
          "materialui:border-transparent materialui:bg-green-400 materialui:text-white materialui:px-3 materialui:py-1 materialui:text-xs materialui:font-medium materialui:shadow-sm",
        offline: 
          "materialui:border-transparent materialui:bg-gray-400 materialui:text-white materialui:px-3 materialui:py-1 materialui:text-xs materialui:font-medium materialui:shadow-sm",
        pending: 
          "materialui:border-transparent materialui:bg-yellow-400 materialui:text-gray-800 materialui:px-3 materialui:py-1 materialui:text-xs materialui:font-medium materialui:shadow-sm",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
