import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { IconAlert, IconLoading } from "@/lib/icons";
import { useToast } from "@/hooks/use-toast";
import { updateUser, USERS_QUERY_KEY } from "@/services/userService";
import { ApiError } from "@/services/apiClient";
import type { Role, UpdateUserRequest, UserItem } from "@/types/auth";
import { RoleSelect } from "./RoleSelect";
import { ConfirmActionDialog } from "./ConfirmActionDialog";
import { FIELD_BORDER } from "./fieldStyles";

export function EditUserDialog({
  user,
  open,
  onOpenChange,
}: {
  user: UserItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<Role | undefined>(user?.role);
  const [isActive, setIsActive] = useState<boolean>(user?.is_active ?? true);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (open && user) {
      setRole(user.role);
      setIsActive(user.is_active);
      setError("");
    }
  }, [open, user]);

  // Build the patch of only-changed fields.
  const patch = useMemo<UpdateUserRequest>(() => {
    const p: UpdateUserRequest = {};
    if (user) {
      if (role && role !== user.role) p.role = role;
      if (isActive !== user.is_active) p.is_active = isActive;
    }
    return p;
  }, [user, role, isActive]);

  const hasChanges = Object.keys(patch).length > 0;

  const needsConfirm =
    patch.is_active === false || // deactivating
    (user?.role === "admin" && patch.role !== undefined); // demoting an admin

  const mutation = useMutation({
    mutationFn: () => updateUser(user!.user_id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      toast({ title: "User updated", description: `${user?.username} was updated.` });
      setConfirmOpen(false);
      onOpenChange(false);
    },
    onError: (err) => {
      setConfirmOpen(false);
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setError(
            "User not found — they may have been deleted. Refresh the list.",
          );
        } else if (err.status === 403) {
          setError("You do not have permission to edit this user.");
        } else if (err.status >= 500) {
          setError("Server error. Please try again later.");
        } else {
          // 400 covers last-admin demotion, self-deactivation, nothing-to-update
          setError(err.detail);
        }
      } else {
        setError("Something went wrong. Please try again.");
      }
    },
  });

  const handleSave = () => {
    if (!hasChanges) return;
    setError("");
    if (needsConfirm) {
      setConfirmOpen(true);
    } else {
      mutation.mutate();
    }
  };

  const confirmDescription =
    patch.is_active === false
      ? `Deactivating "${user?.username}" will immediately block their access (within ~45 seconds). Continue?`
      : `You are changing the role of admin "${user?.username}" to ${patch.role}. They will lose admin access. Continue?`;

  if (!user) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="gap-0 sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>
              Change the role or active status for this user.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 px-6 py-6 sm:px-7">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                <IconAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="edit-username">Username</Label>
              <Input
                id="edit-username"
                variant="modern"
                className={FIELD_BORDER}
                value={user.username}
                readOnly
                disabled
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-role">Role</Label>
              <RoleSelect
                id="edit-role"
                value={role}
                onChange={setRole}
                disabled={mutation.isPending}
                className={FIELD_BORDER}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="edit-active" className="cursor-pointer">
                  Active
                </Label>
                <p className="text-xs text-muted-foreground">
                  {isActive
                    ? "User can sign in and use the platform."
                    : "User is blocked from signing in."}
                </p>
              </div>
              <Switch
                id="edit-active"
                checked={isActive}
                onCheckedChange={setIsActive}
                disabled={mutation.isPending}
                data-testid="switch-active"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={!hasChanges || mutation.isPending}
              data-testid="button-save-user"
            >
              {mutation.isPending ? (
                <>
                  <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                  Saving…
                </>
              ) : (
                "Save"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={() => mutation.mutate()}
        title={patch.is_active === false ? "Deactivate user?" : "Change admin role?"}
        description={confirmDescription}
        confirmLabel={patch.is_active === false ? "Deactivate" : "Change role"}
        destructive
        isPending={mutation.isPending}
      />
    </>
  );
}
