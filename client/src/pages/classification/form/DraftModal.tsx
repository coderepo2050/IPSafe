import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  PendingRulesContext,
  type PendingCollector,
  type PendingRulesRegistry,
} from '../components/editors/pendingRules';
import type { ProfileDraft } from '../lib/profileDraft';
import type { Issue } from '../lib/validation';

export interface DraftModalRenderProps {
  local: ProfileDraft;
  setLocal: React.Dispatch<React.SetStateAction<ProfileDraft>>;
  issues: Issue[];
  showErrors: boolean;
}

interface DraftModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** The page's draft — copied when the modal opens. */
  draft: ProfileDraft;
  /** Issues this modal owns, for a given working copy. */
  validate: (local: ProfileDraft) => Issue[];
  onApply: (next: ProfileDraft) => void;
  /**
   * Edit mode: apply AND store the profile on the server in one click. Returns
   * whether the save succeeded; the modal stays open if it did not.
   */
  onApplyAndSave?: (next: ProfileDraft) => Promise<boolean>;
  saving?: boolean;
  /** Wider body for the strategy editors. */
  wide?: boolean;
  children: (props: DraftModalRenderProps) => React.ReactNode;
}


/**
 * Edits one part of the profile in a modal (same look as the Guardrails check
 * gallery). Works on a copy: Apply commits it, Cancel / Esc discards it.
 *
 * On Apply, anything still typed into an input (a rule pattern, a label, a SaaS
 * mapping) is added first — it used to be dropped silently. Apply is blocked
 * while this part has errors or a typed entry is invalid; warnings do not block.
 * Cancel / Esc / clicking outside asks before discarding changes or typed text.
 */
export function DraftModal({
  open,
  onOpenChange,
  title,
  description,
  draft,
  validate,
  onApply,
  onApplyAndSave,
  saving = false,
  wide,
  children,
}: DraftModalProps) {
  const [local, setLocal] = useState(draft);
  const [attempted, setAttempted] = useState(false);
  const [pendingErrors, setPendingErrors] = useState<string[]>([]);

  // Rule editors register here so Apply can collect what they still hold.
  const collectors = useRef(new Set<PendingCollector>());
  const register = useCallback<PendingRulesRegistry['register']>((c) => {
    collectors.current.add(c);
    return () => {
      collectors.current.delete(c);
    };
  }, []);
  const registry = useMemo(() => ({ register }), [register]);

  // Fresh copy each time the modal opens.
  useEffect(() => {
    if (open) {
      setLocal(draft);
      setAttempted(false);
      setPendingErrors([]);
    }
    // Only on open — the page draft cannot change while the modal is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const issues = useMemo(() => validate(local), [validate, local]);
  const errorCount = issues.filter((i) => i.level === 'error').length;

  /** Working copy plus any typed rules, or null when something blocks Apply. */
  const finalise = (): ProfileDraft | null => {
    setAttempted(true);
    let next = local;
    const problems: string[] = [];
    const taken: PendingCollector[] = [];
    collectors.current.forEach((c) => {
      const before = next;
      const { draft: collected, errors } = c.collect(next);
      problems.push(...errors);
      if (collected !== before) {
        next = collected;
        taken.push(c);
      }
    });
    setPendingErrors(problems);
    if (next !== local) {
      setLocal(next);
      taken.forEach((c) => c.clear());
    }
    if (problems.length) return null;
    if (validate(next).some((i) => i.level === 'error')) return null;
    return next;
  };

  const apply = () => {
    const next = finalise();
    if (!next) return;
    onApply(next);
    onOpenChange(false);
  };

  const applyAndSave = async () => {
    const next = finalise();
    if (!next || !onApplyAndSave) return;
    onApply(next);
    if (await onApplyAndSave(next)) onOpenChange(false);
  };

  const blocked = (attempted && errorCount > 0) || pendingErrors.length > 0;

  // Cancel / Esc / clicking outside: ask before throwing away edits or typed text.
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const requestClose = () => {
    if (saving) return;
    const changed = JSON.stringify(local) !== JSON.stringify(draft);
    let typed = false;
    collectors.current.forEach((c) => {
      if (c.hasPending()) typed = true;
    });
    if (changed || typed) setConfirmDiscard(true);
    else onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : requestClose())}>
      <DialogContent className={cn('flex max-h-[85vh] flex-col gap-0 p-0', wide ? 'sm:max-w-4xl' : 'sm:max-w-2xl')}>
        <DialogHeader className="border-b p-5 pb-4">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <PendingRulesContext.Provider value={registry}>
          <div className="flex-1 overflow-y-auto p-5">{children({ local, setLocal, issues, showErrors: attempted })}</div>
        </PendingRulesContext.Provider>

        <DialogFooter className="flex-col gap-3 border-t p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className={cn('text-xs', blocked ? 'text-destructive' : 'text-muted-foreground')} role={blocked ? 'alert' : undefined}>
            {pendingErrors.length > 0 ? (
              <>
                Fix or clear what you typed first: {pendingErrors.join(' · ')}
              </>
            ) : attempted && errorCount > 0 ? (
              `${errorCount} field${errorCount === 1 ? ' needs' : 's need'} attention`
            ) : onApplyAndSave ? (
              '“Apply” keeps the change in the form; “Apply & save” also stores the profile.'
            ) : (
              'Changes are stored when you save the profile.'
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" onClick={requestClose} disabled={saving}>
              Cancel
            </Button>
            <Button variant={onApplyAndSave ? 'outline' : 'default'} onClick={apply} disabled={saving}>
              Apply
            </Button>
            {onApplyAndSave && (
              <Button onClick={() => void applyAndSave()} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Apply &amp; save
              </Button>
            )}
          </div>
        </DialogFooter>

        {/* Above the Dialog's z-[1000]/z-[1001] layers. At the alert's default z-50 the
            confirm opened hidden behind this modal and, being modal itself, trapped focus
            and pointer events — Esc / Cancel looked like a frozen page. */}
        <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
          <AlertDialogPortal>
            <AlertDialogOverlay className="z-[1100]" />
          </AlertDialogPortal>
          <AlertDialogContent className="z-[1101]">
            <AlertDialogHeader>
              <AlertDialogTitle>Discard the changes in “{title}”?</AlertDialogTitle>
              <AlertDialogDescription>
                What you changed or typed in this dialog will be lost. Choose Apply to keep it instead.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmDiscard(false);
                  onOpenChange(false);
                }}
              >
                Discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
