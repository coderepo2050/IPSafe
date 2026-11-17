import { useEffect, useState } from "react";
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
import { IconAlert, IconLoading } from "@/lib/icons";
import { useToast } from "@/hooks/use-toast";
import { resetPassword, USERS_QUERY_KEY } from "@/services/userService";
import { ApiError } from "@/services/apiClient";
import type { UserItem } from "@/types/auth";
import { PasswordField } from "@/components/password/PasswordField";
import { PasswordGenerator } from "@/components/password/PasswordGenerator";
import { PasswordHelp } from "./PasswordHelp";
import { FIELD_BORDER } from "./fieldStyles";

const MIN_PASSWORD = 12;

export function ResetPasswordDialog({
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
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  // Machine accounts never set security questions or see the first-login gates.
  const isMachine = user?.role === "service" || user?.role === "consumer";

  useEffect(() => {
    if (open) {
      setPassword("");
      setConfirm("");
      setError("");
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: () => resetPassword(user!.user_id, { new_password: password }),
    onSuccess: () => {
      // The list itself is unaffected, but updated_at may change.
      queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      toast({
        title: "Password reset",
        description: isMachine
          ? "Password reset successfully."
          : "The user will set new security questions and change this password at next sign-in.",
      });
      // Never display or store the new password anywhere.
      setPassword("");
      setConfirm("");
      onOpenChange(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError(
            "Too many reset attempts for this account. Wait a minute and try again.",
          );
        } else if (err.status === 403) {
          setError("You do not have permission to reset this password.");
        } else if (err.status === 404) {
          setError("This user no longer exists. Refresh the user list.");
        } else if (err.status >= 500) {
          setError("Server error. Please try again later.");
        } else {
          // e.g. password too short, or 400 "You cannot reset your own
          // password here; use change password".
          setError(err.detail);
        }
      } else {
        setError("Something went wrong. Please try again.");
      }
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setError("");
    mutation.mutate();
  };

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Reset Password</DialogTitle>
          <DialogDescription>
            {isMachine
              ? "Set a new password for this account."
              : "Set a new password for this user. They will set new security questions and change this password at next sign-in."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="space-y-5 px-6 py-6 sm:px-7">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                <IconAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="reset-username">Username</Label>
              <Input
                id="reset-username"
                variant="modern"
                className={FIELD_BORDER}
                value={user.username}
                readOnly
                disabled
              />
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PasswordField
                  id="reset-password"
                  label={`New Password (min ${MIN_PASSWORD})`}
                  value={password}
                  onChange={setPassword}
                  disabled={mutation.isPending}
                  testId="input-reset-password"
                  hint={<PasswordHelp />}
                  inputClassName={FIELD_BORDER}
                />

                <PasswordField
                  id="reset-confirm"
                  label="Confirm Password"
                  value={confirm}
                  onChange={setConfirm}
                  disabled={mutation.isPending}
                  testId="input-reset-confirm"
                  inputClassName={FIELD_BORDER}
                />
              </div>

              <PasswordGenerator
                currentValue={password}
                disabled={mutation.isPending}
                onGenerate={(pw) => {
                  setPassword(pw);
                  setConfirm(pw);
                  setError("");
                }}
                onClear={() => {
                  setPassword("");
                  setConfirm("");
                  setError("");
                }}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} data-testid="button-reset-password">
              {mutation.isPending ? (
                <>
                  <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                  Resetting…
                </>
              ) : (
                "Reset Password"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
