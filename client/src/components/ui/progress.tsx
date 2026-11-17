"use client"

import * as React from "react"
import * as ProgressPrimitive from "@radix-ui/react-progress"

import { cn } from "@/lib/utils"

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> & {
    color?: "primary" | "success" | "info" | "warning" | "error"
  }
>(({ className, value, color = "primary", ...props }, ref) => (
  <ProgressPrimitive.Root
    ref={ref}
    className={cn(
      "relative h-4 w-full overflow-hidden rounded-full bg-secondary",
      // MaterialUI progress styling
      "materialui:h-2 materialui:bg-gray-200 materialui:rounded-full materialui:overflow-hidden",
      className
    )}
    {...props}
  >
    <ProgressPrimitive.Indicator
      className={cn(
        "h-full w-full flex-1 bg-primary transition-all",
        // MaterialUI progress colors
        color === "success" && "materialui:bg-gradient-to-r materialui:from-green-400 materialui:to-green-500",
        color === "info" && "materialui:bg-gradient-to-r materialui:from-blue-400 materialui:to-blue-500", 
        color === "warning" && "materialui:bg-gradient-to-r materialui:from-orange-400 materialui:to-orange-500",
        color === "error" && "materialui:bg-gradient-to-r materialui:from-red-400 materialui:to-red-500",
        color === "primary" && "materialui:bg-gradient-to-r materialui:from-indigo-400 materialui:to-indigo-500"
      )}
      style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
    />
  </ProgressPrimitive.Root>
))
Progress.displayName = ProgressPrimitive.Root.displayName

export { Progress }
