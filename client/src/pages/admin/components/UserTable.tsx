import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  IconMoreVertical,
  IconEdit,
  IconKey,
  IconActive,
  IconInactive,
} from "@/lib/icons";
import { RoleBadge } from "@/components/auth/RoleBadge";
import { UserStatusBadge } from "./UserStatusBadge";
import type { UserItem } from "@/types/auth";

function formatDate(value?: string | null): string {
  if (!value) return "Never";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UserTable({
  users,
  currentUsername,
  onEdit,
  onReset,
  onPipelineAccess,
  onApiAccess,
  onToggleActive,
}: {
  users: UserItem[];
  currentUsername?: string;
  onEdit: (user: UserItem) => void;
  onReset: (user: UserItem) => void;
  onPipelineAccess: (user: UserItem) => void;
  onApiAccess: (user: UserItem) => void;
  onToggleActive: (user: UserItem) => void;
}) {
  if (users.length === 0) {
    return (
      <div className="rounded-lg border border-border p-10 text-center text-sm text-muted-foreground">
        No users match the current filters.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border">
      <Table variant="modern" className="w-full min-w-0">
        <TableHeader>
          <TableRow>
            <TableHead className="whitespace-nowrap">Username</TableHead>
            <TableHead className="whitespace-nowrap">Role</TableHead>
            <TableHead className="whitespace-nowrap">Status</TableHead>
            <TableHead className="whitespace-nowrap">Last Login</TableHead>
            <TableHead className="hidden lg:table-cell whitespace-nowrap">Created</TableHead>
            <TableHead className="hidden lg:table-cell whitespace-nowrap">Updated</TableHead>
            <TableHead className="w-[88px] whitespace-nowrap text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => {
            const isSelf =
              currentUsername !== undefined && user.username === currentUsername;
            return (
              <TableRow key={user.user_id} data-testid={`row-user-${user.username}`}>
                <TableCell className="whitespace-nowrap font-medium">
                  {user.username}
                  {isSelf && (
                    <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                  )}
                </TableCell>
                <TableCell>
                  <RoleBadge role={user.role} />
                </TableCell>
                <TableCell>
                  <UserStatusBadge isActive={user.is_active} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {formatDate(user.last_login_at)}
                </TableCell>
                <TableCell className="hidden lg:table-cell whitespace-nowrap text-sm text-muted-foreground">
                  {formatDate(user.created_at)}
                </TableCell>
                <TableCell className="hidden lg:table-cell whitespace-nowrap text-sm text-muted-foreground">
                  {formatDate(user.updated_at)}
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Actions for ${user.username}`}
                        data-testid={`button-actions-${user.username}`}
                      >
                        <IconMoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => onEdit(user)}>
                        <IconEdit className="mr-2 h-4 w-4" />
                        Edit
                      </DropdownMenuItem>
                      {/* The backend refuses an admin reset of your own account
                          (400) — that is what Change Password is for. */}
                      {!isSelf && (
                        <DropdownMenuItem onClick={() => onReset(user)}>
                          <IconKey className="mr-2 h-4 w-4" />
                          Reset Password
                        </DropdownMenuItem>
                      )}
                      {user.role === "service" && (
                        <DropdownMenuItem onClick={() => onPipelineAccess(user)}>
                          <span className="mr-2 text-xs font-medium">⚙</span>
                          Pipeline Access
                        </DropdownMenuItem>
                      )}
                      {user.role === "consumer" && (
                        <DropdownMenuItem onClick={() => onApiAccess(user)}>
                          <span className="mr-2 text-xs font-medium">🔌</span>
                          API Access
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => onToggleActive(user)}>
                        {user.is_active ? (
                          <>
                            <IconInactive className="mr-2 h-4 w-4" />
                            Deactivate
                          </>
                        ) : (
                          <>
                            <IconActive className="mr-2 h-4 w-4" />
                            Activate
                          </>
                        )}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
