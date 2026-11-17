import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { IconLogout, IconChevronDown, IconKey } from "@/lib/icons";
import { RoleBadge } from "@/components/auth/RoleBadge";
import { roleLabel } from "@/utils/roleUtils";
import type { Role } from "@/types/auth";

/**
 * Header identity badge: avatar + username + role chip, with Logout moved
 * inside its dropdown. `tone="tcs"` adapts the trigger for the dark TCS header.
 */
export function HeaderUserMenu({
  username,
  role,
  onLogout,
  onChangePassword,
  tone = "default",
}: {
  username?: string;
  role?: Role;
  onLogout: () => void;
  /** Opens the voluntary change-password dialog. */
  onChangePassword?: () => void;
  tone?: "default" | "tcs";
}) {
  const displayName = username || "User";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="User menu"
          data-testid="button-user-menu"
          className={cn(
            "flex items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tone === "tcs"
              ? "border-white/20 bg-white/5 text-white hover:bg-white/10"
              : "border-border bg-card text-foreground hover:bg-accent",
          )}
        >
          <span
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold",
              tone === "tcs"
                ? "bg-white/15 text-white"
                : "bg-primary/10 text-primary",
            )}
          >
            {initial}
          </span>
          <span className="hidden max-w-[140px] truncate sm:inline">
            {displayName}
          </span>
          <IconChevronDown className="h-4 w-4 opacity-70" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {displayName}
              </p>
              <p className="text-xs text-muted-foreground">
                {role ? `${roleLabel(role)} account` : "Signed in"}
              </p>
            </div>
          </div>
        </DropdownMenuLabel>

        {role && (
          <>
            <DropdownMenuSeparator />
            <div className="flex items-center justify-between px-2 py-1.5 text-sm">
              <span className="text-muted-foreground">Role</span>
              <RoleBadge role={role} />
            </div>
          </>
        )}

        {onChangePassword && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={onChangePassword}
              data-testid="menu-item-change-password"
            >
              <IconKey className="mr-2 h-4 w-4" />
              Change password
            </DropdownMenuItem>
          </>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onLogout}
          className="text-red-600 focus:text-red-700 focus:bg-red-50 dark:focus:bg-red-950/30"
          data-testid="menu-item-logout"
        >
          <IconLogout className="mr-2 h-4 w-4" />
          Logout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
