import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { IconAlert, IconLoading } from "@/lib/icons";
import { PasswordField } from "@/components/password/PasswordField";
import { PasswordGenerator } from "@/components/password/PasswordGenerator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { changeOwnPassword, logout } from "@/services/authService";
import { ApiError } from "@/services/apiClient";
import { authLog, describeError } from "@/lib/authLog";
import { MIN_PASSWORD_LENGTH, describePasswordProblem } from "@/lib/passwordPolicy";

/**
 * Change-own-password form, shared by both flows that use it:
 *
 *  - `forced` — the first-login change. Opens by itself while
 *    `must_change_password` is set, and cannot be dismissed.
 *  - voluntary — the user chooses "Change password" from the account menu and
 *    can close it again.
 *
 * Both post the same `{current_password, new_password}` body to
 * `POST /rbac/me/password`. Confirm-password is a client-side check only: the
 * endpoint takes the new password once.
 */
export function ChangePasswordDialog({
  open,
  onOpenChange,
  forced = false,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  forced?: boolean;
}) {
  const { refresh, clearAuth } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  // Never leave a typed password sitting in component state once the dialog is
  // closed, whichever way it closed.
  useEffect(() => {
    if (!open) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setError("");
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!currentPassword) {
      authLog.warn("password", "blocked before sending: current password empty", { forced });
      setError("Enter your current password.");
      return;
    }

    const problem = describePasswordProblem(newPassword);
    if (problem) {
      authLog.warn("password", "blocked before sending: password policy", { forced, problem });
      setError(problem);
      return;
    }

    // The server rejects this with 400; checking here saves the round-trip and
    // keeps a first-login user from simply re-setting the admin's password.
    if (newPassword === currentPassword) {
      authLog.warn("password", "blocked before sending: new password equals current", { forced });
      setError("The new password must be different from your current password.");
      return;
    }

    if (newPassword !== confirmPassword) {
      authLog.warn("password", "blocked before sending: confirmation does not match", { forced });
      setError("The two passwords do not match.");
      return;
    }

    setIsSaving(true);
    try {
      await changeOwnPassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      toast({
        title: "Password updated",
        description: "Use your new password the next time you sign in.",
      });
      // Clears `must_change_password`, which closes the forced dialog.
      await refresh();
      onOpenChange?.(false);
    } catch (err) {
      let message = "Something went wrong. Please try again.";
      if (err instanceof ApiError) {
        if (err.status === 429) {
          message = "Too many attempts. Please wait a minute and try again.";
        } else if (err.consentRequired) {
          message =
            "Your consent is required before you can change your password. Record your consent decision first.";
        } else if (err.status >= 500) {
          message = "Server error. Please try again later.";
        } else {
          // 400 carries a human-readable reason ("Current password is
          // incorrect", "New password must be different..."); 422 carries the
          // length rule. Both are safe to show as-is.
          message = err.detail;
        }
      }
      authLog.warn("password", "change failed", {
        forced,
        shown: message,
        ...describeError(err),
      });
      setError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const blockDismiss = (e: Event | React.SyntheticEvent) => {
    if (forced) e.preventDefault();
  };

  const handleSignOut = async () => {
    authLog.info("password", "user signed out from the forced change dialog");
    try {
      await logout();
    } catch {
      /* ignore — the local session is cleared either way */
    }
    clearAuth();
    setLocation("/login");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (forced) return;
        onOpenChange?.(next);
      }}
    >
      <DialogContent
        className="max-w-md"
        data-no-context-menu
        onEscapeKeyDown={blockDismiss}
        onPointerDownOutside={blockDismiss}
        onInteractOutside={blockDismiss}
      >
        <DialogHeader>
          <DialogTitle>
            {forced ? "Choose your password" : "Change password"}
          </DialogTitle>
          <DialogDescription>
            {forced
              ? "Your account was set up with a password chosen by an administrator. Please replace it before continuing."
              : "Enter your current password, then choose a new one."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
          <div className="space-y-4 px-6 py-5">
            {error && (
              <div
                className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
                role="alert"
              >
                <IconAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <PasswordField
              id="cpd-current"
              label="Current password"
              value={currentPassword}
              onChange={(value) => {
                setCurrentPassword(value);
                setError("");
              }}
              disabled={isSaving}
              autoComplete="current-password"
              testId="input-current-password"
            />

            <div className="space-y-3">
              <PasswordField
                id="cpd-new"
                label={`New password (min ${MIN_PASSWORD_LENGTH})`}
                value={newPassword}
                onChange={(value) => {
                  setNewPassword(value);
                  setError("");
                }}
                disabled={isSaving}
                testId="input-new-password"
              />

              <PasswordField
                id="cpd-confirm"
                label="Confirm new password"
                value={confirmPassword}
                onChange={(value) => {
                  setConfirmPassword(value);
                  setError("");
                }}
                disabled={isSaving}
                testId="input-confirm-password"
              />

              {/* Fills both fields and reveals the value once with Copy, so the
                  user can save it to a password manager before submitting. */}
              <PasswordGenerator
                currentValue={newPassword}
                disabled={isSaving}
                onGenerate={(pw) => {
                  setNewPassword(pw);
                  setConfirmPassword(pw);
                  setError("");
                }}
                onClear={() => {
                  setNewPassword("");
                  setConfirmPassword("");
                  setError("");
                }}
              />
            </div>
          </div>

          <DialogFooter>
            {forced ? (
              // The forced dialog cannot be dismissed, so without this a user
              // who mistypes their current password five times and gets
              // throttled would be stuck with no way out of the modal.
              <Button
                type="button"
                variant="ghost"
                onClick={handleSignOut}
                disabled={isSaving}
              >
                Sign out
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange?.(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
            )}
            <Button
              type="submit"
              variant="brand"
              className={forced ? "w-full" : undefined}
              disabled={isSaving}
              data-testid="button-save-password"
            >
              {isSaving ? (
                <>
                  <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : forced ? (
                "Set password and continue"
              ) : (
                "Change password"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The first-login gate (Flow 1, step 4).
 *
 * Deliberately sequenced *after* the consent gate: the backend places
 * `POST /rbac/me/password` behind that gate, so it answers 403 `consent_required`
 * while consent is outstanding. Opening this before consent is recorded would
 * present a form that cannot succeed.
 *
 * Also waits for the security-questions gate, which comes before it, so only
 * one first-login dialog is ever open at a time.
 */
export function ForcePasswordChangeDialog() {
  const { isAuthenticated, mustChangePassword, mustSetSecurityQuestions, consentRequired } =
    useAuth();
  const isOpen =
    isAuthenticated && mustChangePassword && !mustSetSecurityQuestions && !consentRequired;

  return <ChangePasswordDialog open={isOpen} forced />;
}
