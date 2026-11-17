import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IconAlert, IconLoading } from "@/lib/icons";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  getSecurityQuestions,
  logout,
  setSecurityQuestions,
} from "@/services/authService";
import { ApiError } from "@/services/apiClient";
import { authLog, describeError } from "@/lib/authLog";
import { describeSetupProblem } from "@/lib/securityQuestions";

function describeSaveError(err: unknown): string {
  if (!(err instanceof ApiError)) return "Something went wrong. Please try again.";
  if (err.status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (err.consentRequired) {
    return "Your consent is required first. Record your consent decision.";
  }
  if (err.status >= 500) return "Server error. Please try again later.";
  // 400 "Choose two different security questions", "Each answer must be at
  // least 2 characters", "Unknown security question", "Security questions are
  // already set" — all safe to show as is.
  return err.detail;
}

/**
 * The first-login security-questions gate.
 *
 * Opens by itself while `must_set_security_questions` is set and cannot be
 * dismissed. Sequenced after the consent gate and before the forced password
 * change. The backend does not block other calls while this is outstanding,
 * so this dialog is the only thing enforcing the step.
 *
 * Answers are checked case- and space-insensitively by the backend, so there
 * is no "confirm answer" field.
 */
export function SecurityQuestionsDialog() {
  const { isAuthenticated, mustSetSecurityQuestions, consentRequired, refresh, clearAuth } =
    useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const open = isAuthenticated && mustSetSecurityQuestions && !consentRequired;

  const [firstId, setFirstId] = useState("");
  const [secondId, setSecondId] = useState("");
  const [firstAnswer, setFirstAnswer] = useState("");
  const [secondAnswer, setSecondAnswer] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const questionsQuery = useQuery({
    queryKey: ["rbac", "security-questions"],
    queryFn: getSecurityQuestions,
    enabled: open,
    staleTime: Infinity,
  });
  const questions = questionsQuery.data ?? [];

  // Never leave a typed answer sitting in component state once the dialog closes.
  useEffect(() => {
    if (!open) {
      setFirstId("");
      setSecondId("");
      setFirstAnswer("");
      setSecondAnswer("");
      setError("");
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const problem = describeSetupProblem(firstId, secondId, firstAnswer, secondAnswer);
    if (problem) {
      authLog.warn("security", "blocked before sending", { problem });
      setError(problem);
      return;
    }

    setIsSaving(true);
    try {
      await setSecurityQuestions({
        answers: [
          { question_id: Number(firstId), answer: firstAnswer.trim() },
          { question_id: Number(secondId), answer: secondAnswer.trim() },
        ],
      });
      toast({
        title: "Security questions saved",
        description: "You can use them to reset your password if you forget it.",
      });
      // Clears `must_set_security_questions`, which closes this dialog and lets
      // the forced password change open if it is also outstanding.
      await refresh();
    } catch (err) {
      const message = describeSaveError(err);
      // Set elsewhere (another tab) — re-read identity so the gate closes.
      if (err instanceof ApiError && err.status === 400 && /already set/i.test(err.detail)) {
        await refresh();
      }
      authLog.warn("security", "save failed", { shown: message, ...describeError(err) });
      setError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const blockDismiss = (e: Event | React.SyntheticEvent) => e.preventDefault();

  const handleSignOut = async () => {
    authLog.info("security", "user signed out from the security-questions dialog");
    try {
      await logout();
    } catch {
      /* ignore — the local session is cleared either way */
    }
    clearAuth();
    setLocation("/login");
  };

  const renderQuestion = (
    n: 1 | 2,
    value: string,
    onValue: (v: string) => void,
    excludeId: string,
    answer: string,
    onAnswer: (v: string) => void,
  ) => (
    // flex gap, not space-y: Radix Select renders a hidden native <select>
    // sibling that breaks space-y margins.
    <div className="flex flex-col gap-2.5">
      <Label htmlFor={`sq-question-${n}`}>Question {n}</Label>
      <Select
        value={value}
        onValueChange={(v) => {
          onValue(v);
          setError("");
        }}
        disabled={isSaving || questionsQuery.isLoading}
      >
        <SelectTrigger id={`sq-question-${n}`} data-testid={`select-security-question-${n}`}>
          <SelectValue placeholder="Choose a question" />
        </SelectTrigger>
        <SelectContent>
          {questions
            .filter((q) => String(q.question_id) !== excludeId)
            .map((q) => (
              <SelectItem key={q.question_id} value={String(q.question_id)}>
                {q.question_text}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <Input
        id={`sq-answer-${n}`}
        variant="modern"
        placeholder="Your answer"
        value={answer}
        onChange={(e) => {
          onAnswer(e.target.value.slice(0, 255));
          setError("");
        }}
        maxLength={255}
        autoComplete="off"
        disabled={isSaving}
        aria-label={`Answer to question ${n}`}
        data-testid={`input-security-answer-${n}`}
      />
    </div>
  );

  return (
    <Dialog open={open}>
      <DialogContent
        className="max-w-md"
        data-no-context-menu
        onEscapeKeyDown={blockDismiss}
        onPointerDownOutside={blockDismiss}
        onInteractOutside={blockDismiss}
      >
        <DialogHeader>
          <DialogTitle>Set your security questions</DialogTitle>
          <DialogDescription>
            Choose two questions and answer them. You will need one of these answers
            to reset your password if you forget it.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
          <div className="flex flex-col gap-5 px-6 py-5">
            {error && (
              <div
                className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
                role="alert"
              >
                <IconAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {questionsQuery.isError ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                <span>The question list could not be loaded.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => questionsQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              <>
                {renderQuestion(1, firstId, setFirstId, secondId, firstAnswer, setFirstAnswer)}
                {renderQuestion(2, secondId, setSecondId, firstId, secondAnswer, setSecondAnswer)}
                <p className="text-xs text-muted-foreground">
                  Answers are not case-sensitive, and extra spaces are ignored.
                </p>
              </>
            )}
          </div>

          <DialogFooter>
            {/* The dialog cannot be dismissed, so this is the only way out. */}
            <Button type="button" variant="ghost" onClick={handleSignOut} disabled={isSaving}>
              Sign out
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={isSaving || questionsQuery.isLoading || questionsQuery.isError}
              data-testid="button-save-security-questions"
            >
              {isSaving ? (
                <>
                  <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save and continue"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
