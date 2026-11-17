import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  IconAdd,
  IconRefresh,
  IconSearch,
  IconUsers,
  IconAlert,
  IconLoading,
} from "@/lib/icons";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { useToast } from "@/hooks/use-toast";
import { listUsers, updateUser, USERS_QUERY_KEY } from "@/services/userService";
import { ApiError } from "@/services/apiClient";
import { ROLES, type Role, type UserItem } from "@/types/auth";
import { roleLabel } from "@/utils/roleUtils";
import { useAuth } from "@/contexts/AuthContext";
import { UserTable } from "./components/UserTable";
import { CreateUserDialog } from "./components/CreateUserDialog";
import { EditUserDialog } from "./components/EditUserDialog";
import { ResetPasswordDialog } from "./components/ResetPasswordDialog";
import { PipelineAccessDialog } from "./components/PipelineAccessDialog";
import { ApiAccessDialog } from "./components/ApiAccessDialog";
import { ConfirmActionDialog } from "./components/ConfirmActionDialog";

type StatusFilter = "all" | "active" | "inactive";
type RoleFilter = "all" | Role;
type SortKey = "username" | "role" | "last_login" | "created_at";

export default function UserManagementPage() {
  const { toast } = useToast();
  const { username: currentUsername } = useAuth();
  const queryClient = useQueryClient();

  const usersQuery = useQuery({
    queryKey: USERS_QUERY_KEY,
    queryFn: listUsers,
  });
  const [isRefreshingUsers, setIsRefreshingUsers] = useState(false);
  const refreshInProgress = isRefreshingUsers || usersQuery.isFetching;

  // Filters / sort (client-side)
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("username");

  const dt = useDataTable(10);

  // Dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserItem | null>(null);
  const [resetUser, setResetUser] = useState<UserItem | null>(null);
  const [pipelineAccessUser, setPipelineAccessUser] = useState<UserItem | null>(null);
  const [apiAccessUser, setApiAccessUser] = useState<UserItem | null>(null);
  const [toggleUser, setToggleUser] = useState<UserItem | null>(null);

  const handlePipelineAccess = (user: UserItem) => {
    console.log("[UserManagementPage] Pipeline access requested", user);
    setPipelineAccessUser(user);
  };

  const handleApiAccess = (user: UserItem) => {
    console.log("[UserManagementPage] API access requested", user);
    setApiAccessUser(user);
  };

  const handleRefreshUsers = async () => {
    const startedAt = Date.now();
    setIsRefreshingUsers(true);
    try {
      const result = await usersQuery.refetch();
      if (result.isError) {
        const message = result.error instanceof ApiError
          ? result.error.detail
          : result.error instanceof Error
            ? result.error.message
            : "Please try again.";
        toast({ title: "Refresh failed", description: message, variant: "destructive" });
        return;
      }

      toast({ title: "Users refreshed", description: "The user list is up to date." });
    } catch (error) {
      toast({
        title: "Refresh failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      const remainingIndicatorTime = 350 - (Date.now() - startedAt);
      if (remainingIndicatorTime > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, remainingIndicatorTime));
      }
      setIsRefreshingUsers(false);
    }
  };

  const toggleMutation = useMutation({
    mutationFn: (user: UserItem) =>
      updateUser(user.user_id, { is_active: !user.is_active }),
    onSuccess: (_data, user) => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      toast({
        title: user.is_active ? "User deactivated" : "User activated",
        description: `${user.username} was updated.`,
      });
      setToggleUser(null);
    },
    onError: (err) => {
      setToggleUser(null);
      const message =
        err instanceof ApiError
          ? err.detail
          : "Something went wrong. Please try again.";
      toast({
        title: "Update failed",
        description: message,
        variant: "destructive",
      });
    },
  });

  const users = usersQuery.data ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    let rows = users.filter((u) => {
      if (term && !u.username.toLowerCase().includes(term)) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "inactive" && u.is_active) return false;
      return true;
    });

    rows = [...rows].sort((a, b) => {
      switch (sortKey) {
        case "role":
          return a.role.localeCompare(b.role);
        case "last_login":
          return (
            new Date(b.last_login_at ?? 0).getTime() -
            new Date(a.last_login_at ?? 0).getTime()
          );
        case "created_at":
          return (
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        case "username":
        default:
          return a.username.localeCompare(b.username);
      }
    });

    return rows;
  }, [users, search, roleFilter, statusFilter, sortKey]);

  const pagedUsers = useMemo(
    () => paginateData(filtered, dt.state.page, dt.state.pageSize),
    [filtered, dt.state.page, dt.state.pageSize],
  );

  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(filtered.length / dt.state.pageSize));
    if (dt.state.page > totalPages) {
      dt.setPage(1);
    }
  }, [filtered.length, dt.state.page, dt.state.pageSize, dt]);

  const isForbidden =
    usersQuery.error instanceof ApiError && usersQuery.error.status === 403;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <IconUsers className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              User Management
            </h1>
            <p className="text-sm text-muted-foreground">
              Create users, manage roles, and control access.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => { void handleRefreshUsers(); }}
            disabled={refreshInProgress}
            className="min-w-[8.5rem] justify-center"
            data-testid="button-refresh-users"
          >
            <IconRefresh
              className={`mr-2 h-4 w-4 ${refreshInProgress ? "animate-spin" : ""}`}
            />
            {refreshInProgress ? "Refreshing..." : "Refresh"}
          </Button>
          <Button onClick={() => setCreateOpen(true)} data-testid="button-add-user">
            <IconAdd className="mr-2 h-4 w-4" />
            Add User
          </Button>
        </div>
      </div>

      {/* Forbidden state (backend 403) */}
      {isForbidden ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-8 text-center">
          <IconAlert className="mx-auto mb-3 h-8 w-8 text-destructive" />
          <p className="font-medium text-foreground">Permission denied</p>
          <p className="text-sm text-muted-foreground">
            You do not have permission to manage users.
          </p>
        </div>
      ) : (
        <>
          {/* Filter bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <IconSearch className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  dt.setPage(1);
                }}
                placeholder="Search by username…"
                className="pl-9"
                data-testid="input-search-users"
              />
            </div>

            <Select
              value={roleFilter}
              onValueChange={(v) => {
                setRoleFilter(v as RoleFilter);
                dt.setPage(1);
              }}
            >
              <SelectTrigger className="w-[150px]" data-testid="select-role-filter">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {roleLabel(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as StatusFilter);
                dt.setPage(1);
              }}
            >
              <SelectTrigger className="w-[150px]" data-testid="select-status-filter">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={sortKey}
              onValueChange={(v) => {
                setSortKey(v as SortKey);
                dt.setPage(1);
              }}
            >
              <SelectTrigger className="w-[170px]" data-testid="select-sort">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="username">Sort: Username</SelectItem>
                <SelectItem value="role">Sort: Role</SelectItem>
                <SelectItem value="last_login">Sort: Last Login</SelectItem>
                <SelectItem value="created_at">Sort: Created</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Content */}
          {usersQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-border p-10 text-sm text-muted-foreground">
              <IconLoading className="h-4 w-4 animate-spin" />
              Loading users…
            </div>
          ) : usersQuery.isError ? (
            <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-8 text-center">
              <IconAlert className="mx-auto mb-3 h-8 w-8 text-destructive" />
              <p className="font-medium text-foreground">Failed to load users</p>
              <p className="text-sm text-muted-foreground">
                {usersQuery.error instanceof Error
                  ? usersQuery.error.message
                  : "Please try again."}
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => { void handleRefreshUsers(); }}
              >
                Retry
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <UserTable
                users={pagedUsers}
                currentUsername={currentUsername}
                onEdit={setEditUser}
                onReset={setResetUser}
                onPipelineAccess={handlePipelineAccess}
                onApiAccess={handleApiAccess}
                onToggleActive={setToggleUser}
              />
              <DataTablePagination
                page={dt.state.page}
                pageSize={dt.state.pageSize}
                total={filtered.length}
                onPageChange={dt.setPage}
                onPageSizeChange={dt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
            </div>
          )}
        </>
      )}

      {/* Dialogs */}
      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} />
      <EditUserDialog
        user={editUser}
        open={editUser !== null}
        onOpenChange={(o) => !o && setEditUser(null)}
      />
      <ResetPasswordDialog
        user={resetUser}
        open={resetUser !== null}
        onOpenChange={(o) => !o && setResetUser(null)}
      />
      <PipelineAccessDialog
        user={pipelineAccessUser}
        open={pipelineAccessUser !== null}
        onOpenChange={(o) => !o && setPipelineAccessUser(null)}
      />
      <ApiAccessDialog
        user={apiAccessUser}
        open={apiAccessUser !== null}
        onOpenChange={(o) => !o && setApiAccessUser(null)}
      />
      <ConfirmActionDialog
        open={toggleUser !== null}
        onOpenChange={(o) => !o && setToggleUser(null)}
        onConfirm={() => toggleUser && toggleMutation.mutate(toggleUser)}
        title={toggleUser?.is_active ? "Deactivate user?" : "Activate user?"}
        description={
          toggleUser?.is_active
            ? `Deactivating "${toggleUser?.username}" will block their access within ~45 seconds.`
            : `Activating "${toggleUser?.username}" will restore their access.`
        }
        confirmLabel={toggleUser?.is_active ? "Deactivate" : "Activate"}
        destructive={toggleUser?.is_active ?? false}
        isPending={toggleMutation.isPending}
      />
    </div>
  );
}
