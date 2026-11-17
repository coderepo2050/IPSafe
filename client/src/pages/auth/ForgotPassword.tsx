import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { IconAlert, IconArrowLeft, IconLoading, IconSuccess } from "@/lib/icons";
import { PasswordField } from "@/components/password/PasswordField";
import { PasswordGenerator } from "@/components/password/PasswordGenerator";
import { useToast } from "@/hooks/use-toast";
import { forgotPassword, getResetQuestion } from "@/services/authService";
import { ApiError } from "@/services/apiClient";
import { authLog, describeError } from "@/lib/authLog";
import { BRAND } from "@/config/branding";
import { PrivacyFooter } from "@/components/layout/PrivacyFooter";
import type { SecurityQuestion } from "@/types/auth";
import {
  MAX_USERNAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  describePasswordProblem,
} from "@/lib/passwordPolicy";

/** Message for a failed step. 400s ("You cannot reset your password…") are shown as is. */
function describeResetError(err: unknown): string {
  if (!(err instanceof ApiError)) return "Something went wrong. Please try again.";
  if (err.status === 429) {
    return "Too many reset attempts for this account. Please wait a minute and try again.";
  }
  if (err.status >= 500) return "Server error. Please try again later.";
  return err.detail;
}

/**
 * Forgot-password reset, in two steps.
 *
 *  1. Username → `POST /rbac/reset-password/question` → the security question
 *     to answer. Always 200: an unknown username gets a plausible question too,
 *     so this step must never read as "account found".
 *  2. Answer + new password → `POST /rbac/reset-password`. A 200 means the
 *     password was changed. Every refusal (wrong answer, unknown user, no
 *     questions set, blocked after 3 wrong answers) is the same 400, shown as is.
 */
export default function ForgotPassword() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [username, setUsername] = useState("");
  const [question, setQuestion] = useState<SecurityQuestion | null>(null);
  const [answer, setAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const handleUsernameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!username.trim()) {
      authLog.warn("reset", "blocked before sending: no username given");
      setError("Enter the username for the account you want to reset.");
      return;
    }

    setIsLoading(true);
    try {
      setQuestion(await getResetQuestion(username.trim()));
    } catch (err) {
      const message = describeResetError(err);
      authLog.warn("reset", "question lookup failed", { shown: message, ...describeError(err) });
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!answer.trim()) {
      authLog.warn("reset", "blocked before sending: no answer given");
      setError("Enter the answer to your security question.");
      return;
    }

    const problem = describePasswordProblem(newPassword);
    if (problem) {
      authLog.warn("reset", "blocked before sending: password policy", { problem });
      setError(problem);
      return;
    }

    if (newPassword !== confirmPassword) {
      authLog.warn("reset", "blocked before sending: confirmation does not match");
      setError("The two passwords do not match.");
      return;
    }

    setIsLoading(true);
    try {
      await forgotPassword({
        username: username.trim(),
        answer: answer.trim(),
        new_password: newPassword,
      });
      setDone(true);
      setAnswer("");
      setNewPassword("");
      setConfirmPassword("");
      toast({
        title: "Password changed",
        description: "You can now sign in with the new password.",
      });
    } catch (err) {
      const message = describeResetError(err);
      authLog.warn("reset", "reset failed", { shown: message, ...describeError(err) });
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  /** Back to step 1, e.g. to fix a mistyped username. */
  const handleChangeUsername = () => {
    setQuestion(null);
    setAnswer("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-background to-primary/5 p-4"
      data-no-context-menu
    >
      <div className="w-full max-w-md animate-in space-y-8 duration-700 fade-in slide-in-from-bottom-4">
        <div className="flex justify-center">
          <div className="flex h-20 w-20 items-center justify-center">
            <img
              src="/logo.png"
              alt={BRAND.name}
              className="max-h-full max-w-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
        </div>

        <Card variant="elevated" className="border-0 bg-card/95 backdrop-blur-sm">
          <CardHeader className="space-y-1 pb-6">
            <CardTitle className="text-center text-2xl font-semibold">
              {done ? "Password reset" : "Reset your password"}
            </CardTitle>
            <CardDescription className="text-center">
              {done
                ? "Your password has been changed."
                : question
                  ? "Answer your security question and choose a new password."
                  : "Enter your username to continue."}
            </CardDescription>
          </CardHeader>

          <CardContent>
            {done ? (
              <div className="space-y-6">
                <div className="flex items-start gap-3 rounded-xl border border-emerald-300/40 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <IconSuccess className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-medium">Password changed</p>
                    <p>
                      The password for{" "}
                      <span className="font-medium">{username.trim()}</span> has been
                      changed. Sign in with the new password.
                    </p>
                  </div>
                </div>
                <Button
                  variant="brand"
                  size="xl"
                  className="w-full font-medium"
                  onClick={() => setLocation("/login")}
                  data-testid="button-back-to-login"
                >
                  Back to sign in
                </Button>
              </div>
            ) : (
              <form
                onSubmit={question ? handleResetSubmit : handleUsernameSubmit}
                className="space-y-6"
              >
                {error && (
                  <div
                    className="flex animate-in items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive duration-300 fade-in slide-in-from-top-2"
                    role="alert"
                  >
                    <IconAlert className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-2.5">
                  <Label htmlFor="fp-username" variant="form">
                    Username
                  </Label>
                  <Input
                    id="fp-username"
                    type="text"
                    variant="modern"
                    placeholder="Enter your userid"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value.slice(0, MAX_USERNAME_LENGTH));
                      setError("");
                    }}
                    maxLength={MAX_USERNAME_LENGTH}
                    required
                    // Locked in step 2: the question belongs to this username.
                    readOnly={question !== null}
                    disabled={isLoading}
                    data-testid="input-forgot-username"
                  />
                  {question && (
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      onClick={handleChangeUsername}
                      disabled={isLoading}
                      data-testid="button-change-username"
                    >
                      Use a different username
                    </button>
                  )}
                </div>

                {question && (
                  <>
                    <div className="space-y-2.5">
                      <Label htmlFor="fp-answer" variant="form">
                        {question.question_text}
                      </Label>
                      <Input
                        id="fp-answer"
                        type="text"
                        variant="modern"
                        placeholder="Your answer"
                        value={answer}
                        onChange={(e) => {
                          setAnswer(e.target.value.slice(0, 255));
                          setError("");
                        }}
                        maxLength={255}
                        autoComplete="off"
                        required
                        disabled={isLoading}
                        data-testid="input-forgot-answer"
                      />
                    </div>

                    <div className="space-y-3">
                      <PasswordField
                        id="fp-new"
                        label={`New password (min ${MIN_PASSWORD_LENGTH})`}
                        value={newPassword}
                        onChange={(value) => {
                          setNewPassword(value);
                          setError("");
                        }}
                        disabled={isLoading}
                        testId="input-forgot-new-password"
                      />

                      <PasswordField
                        id="fp-confirm"
                        label="Confirm new password"
                        value={confirmPassword}
                        onChange={(value) => {
                          setConfirmPassword(value);
                          setError("");
                        }}
                        disabled={isLoading}
                        testId="input-forgot-confirm-password"
                      />

                      <PasswordGenerator
                        currentValue={newPassword}
                        disabled={isLoading}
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
                  </>
                )}

                <div className="space-y-3 pt-2">
                  <Button
                    type="submit"
                    variant="brand"
                    size="xl"
                    className="w-full font-medium"
                    disabled={isLoading}
                    data-testid={question ? "button-reset-password" : "button-forgot-continue"}
                  >
                    {isLoading ? (
                      <>
                        <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                        {question ? "Resetting..." : "Checking..."}
                      </>
                    ) : question ? (
                      "Reset password"
                    ) : (
                      "Continue"
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => setLocation("/login")}
                    disabled={isLoading}
                  >
                    <IconArrowLeft className="h-4 w-4" />
                    Back to sign in
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <PrivacyFooter variant="login" className="pt-2" />
      </div>
    </div>
  );
}
