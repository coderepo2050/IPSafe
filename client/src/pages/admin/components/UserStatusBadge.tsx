import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { IconActive, IconInactive } from "@/lib/icons";

export function UserStatusBadge({
  isActive,
  className,
}: {
  isActive: boolean;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 font-medium",
        isActive
          ? "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
          : "bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-500/15 dark:text-gray-300 dark:border-gray-500/30",
        className,
      )}
    >
      {isActive ? (
        <IconActive className="h-3 w-3" />
      ) : (
        <IconInactive className="h-3 w-3" />
      )}
      {isActive ? "Active" : "Inactive"}
    </Badge>
  );
}
