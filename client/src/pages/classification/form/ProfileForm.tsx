/**
 * Profile editor — short page, details in modals (business decision 2026-09-30,
 * modelled on the Guardrails "Create Policy" page and its "+ Add check" button).
 *
 *   On the page:  Back + heading, the Basics card (name, description, thresholds,
 *                 fallback, position boost), then one card per part below.
 *   In modals:    Labels (taxonomy, dimension key, multi-label),
 *                 Strategy (picker + rules / LLM settings),
 *                 Review (summary, outputs, JSON, Save / Test).
 *
 * Validation (lib/validation.ts) runs live. Each modal blocks Apply on its own
 * errors; the page shows the rest after Save is tried. Ctrl+S saves.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ClipboardCheck, FlaskConical, Loader2, Plus, Save, Settings2, SquarePen, Tags, Workflow } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { classificationProfileExists, useSaveClassificationProfile } from '@/hooks/useClassification';
import { Callout } from '../components/Callout';
import { backendErrorMessage, errorStatus } from '../lib/errors';
import { buildConfig, withStrategy, withTaxonomy, type ProfileDraft } from '../lib/profileDraft';
import { strategyMeta } from '../lib/strategyMeta';
import type { ClassificationCatalog, ClassificationConfig } from '../lib/types';
import { hasErrors, issuesFor, validateConfig, validateDraft, type Issue } from '../lib/validation';
import { DraftModal } from './DraftModal';
import { BasicsFields } from './BasicsFields';
import { CollapsiblePart, type PartTone } from './CollapsiblePart';
import { LabelsFields } from './LabelsFields';
import { ReviewModal } from './ReviewModal';
import { StrategyFields } from './StrategyFields';
import { LabelsSummary, StrategySummary } from './Summaries';

const NAME_TAKEN = 'This name is already used (possibly by a deleted profile). Choose another name.';

type Modal = 'labels' | 'strategy' | 'review' | null;
type PartKey = 'basics' | 'labels' | 'strategy' | 'review';

interface ProfileFormProps {
  initialDraft: ProfileDraft;
  catalog: ClassificationCatalog;
  isEdit: boolean;
  onClose: () => void;
  /** CLF-67: open Evaluate with this unsaved config. */
  onTest: (config: ClassificationConfig) => void;
}

export function ProfileForm({ initialDraft, catalog, isEdit, onClose, onTest }: ProfileFormProps) {
  const { toast } = useToast();
  const save = useSaveClassificationProfile();

  const [draft, setDraft] = useState<ProfileDraft>(initialDraft);
  const rootRef = useRef<HTMLDivElement>(null);
  const [attempted, setAttempted] = useState(false);
  const [nameTaken, setNameTaken] = useState<string | null>(null);
  const [checkingName, setCheckingName] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [removedRulesNotice, setRemovedRulesNotice] = useState<string | null>(null);
  // Create: Basics opens first, the rest stay collapsed until clicked.
  // Edit: everything opens, so the loaded values are visible without hunting.
  // Save with errors opens every section that owns one.
  const [openParts, setOpenParts] = useState<Record<PartKey, boolean>>({
    basics: true,
    labels: isEdit,
    strategy: isEdit,
    review: false,
  });

  // What "no unsaved changes" means: the loaded profile, or the last in-place save.
  const [baseline, setBaseline] = useState<ProfileDraft>(initialDraft);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [draft, baseline]);

  const issues: Issue[] = useMemo(() => {
    const list = validateDraft(draft, catalog);
    if (nameTaken && !isEdit) list.push({ step: 1, field: 'name', message: nameTaken, level: 'error' });
    return list;
  }, [draft, catalog, nameTaken, isEdit]);

  const config = useMemo(() => buildConfig(draft), [draft]);
  const configErrors = useMemo(() => validateConfig(config, catalog), [config, catalog]);

  const patch = (p: Partial<ProfileDraft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setSaveError(null);
    if ('name' in p) setNameTaken(null);
  };

  const validateLabels = useCallback((local: ProfileDraft) => issuesFor(validateDraft(local, catalog), 'labels'), [catalog]);
  const validateStrategy = useCallback((local: ProfileDraft) => issuesFor(validateDraft(local, catalog), 'strategy'), [catalog]);

  /** CLF-30: soft-deleted names count as taken. Checked on blur and again on save. */
  const checkName = useCallback(async (): Promise<boolean> => {
    const name = draft.name.trim();
    if (isEdit || !name) return true;
    setCheckingName(true);
    try {
      const taken = await classificationProfileExists(name);
      setNameTaken(taken ? NAME_TAKEN : null);
      return !taken;
    } catch {
      return true; // could not check — the save's 409 will catch it
    } finally {
      setCheckingName(false);
    }
  }, [draft.name, isEdit]);

  /**
   * Save a given draft. Takes the draft explicitly because "Apply & save" saves
   * the modal's copy in the same click, before the page state has updated.
   *
   *   stay = false → close the editor on success (header Save, Review modal, Ctrl+S)
   *   stay = true  → stay in the editor (Apply & save), and reset "Unsaved changes"
   *
   * Resolves to true when the profile was stored.
   */
  const saveDraft = useCallback(
    async (d: ProfileDraft, stay: boolean): Promise<boolean> => {
      setAttempted(true);
      const dIssues = validateDraft(d, catalog);
      if (nameTaken && !isEdit) dIssues.push({ step: 1, field: 'name', message: nameTaken, level: 'error' });
      const dConfig = buildConfig(d);
      const dConfigErrors = validateConfig(dConfig, catalog);
      if (hasErrors(dIssues) || dConfigErrors.length) {
        setModal(null);
        // Open every section that owns an error, so the user lands on the problem.
        setOpenParts((p) => ({
          ...p,
          basics: p.basics || issuesFor(dIssues, 'basics').some((i) => i.level === 'error'),
          labels: p.labels || issuesFor(dIssues, 'labels').some((i) => i.level === 'error'),
          strategy: p.strategy || issuesFor(dIssues, 'strategy').some((i) => i.level === 'error'),
          review: p.review || dConfigErrors.length > 0,
        }));
        return false;
      }
      if (!(await checkName())) {
        setModal(null);
        setOpenParts((p) => ({ ...p, basics: true }));
        return false;
      }
      setSaveError(null);
      try {
        await save.mutateAsync({ name: d.name.trim(), config: dConfig, description: d.description.trim(), isEdit });
        toast({ title: isEdit ? 'Profile updated' : 'Profile created', description: d.name.trim() });
        if (stay) {
          setBaseline(d); // the saved state is the new "no unsaved changes" point
        } else {
          setModal(null);
          onClose();
        }
        return true;
      } catch (error) {
        const message = backendErrorMessage(error, 'Save failed');
        if (errorStatus(error) === 409) {
          setNameTaken(NAME_TAKEN); // CLF-66
          setOpenParts((p) => ({ ...p, basics: true }));
        } else setSaveError(message);
        setModal(null);
        toast({ title: 'Could not save the profile', description: message, variant: 'destructive' });
        return false;
      }
    },
    [catalog, nameTaken, isEdit, checkName, save, toast, onClose],
  );

  const handleSave = useCallback(() => saveDraft(draft, false), [saveDraft, draft]);
  /** "Apply & save" in the Labels / Strategy modals (edit mode only). */
  const applyAndSave = useCallback((next: ProfileDraft) => saveDraft(next, true), [saveDraft]);

  // Ctrl/Cmd+S saves, as in the policy editor (not while a Labels/Strategy modal is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        // The editor stays mounted (hidden) while the user tests on Evaluate — only act when visible.
        if (!rootRef.current || rootRef.current.offsetParent === null) return;
        e.preventDefault();
        if (!save.isPending && (modal === null || modal === 'review')) void handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, save.isPending, modal]);

  const cancel = () => (dirty ? setConfirmCancel(true) : onClose());
  const partIssues = {
    basics: issuesFor(issues, 'basics'),
    labels: issuesFor(issues, 'labels'),
    strategy: issuesFor(issues, 'strategy'),
  };
  const hasPartErrors = (part: keyof typeof partIssues) => partIssues[part].some((i) => i.level === 'error');
  const warningCount = issues.filter((i) => i.level === 'warning').length;
  const errorCount = issues.filter((i) => i.level === 'error').length;

  // ── Status pills: each collapsed header says where the part stands ──
  const basicsStatus: { tone: PartTone; text: string } =
    attempted && hasPartErrors('basics')
      ? { tone: 'danger', text: 'Needs attention' }
      : draft.name.trim()
        ? { tone: 'success', text: 'Complete' }
        : { tone: 'neutral', text: 'Name required' };

  const labelsStatus: { tone: PartTone; text: string } =
    attempted && hasPartErrors('labels')
      ? { tone: 'danger', text: 'Needs attention' }
      : draft.taxonomy.length
        ? { tone: 'success', text: `${draft.taxonomy.length} label${draft.taxonomy.length === 1 ? '' : 's'}` }
        : { tone: 'neutral', text: 'No labels' };

  const ruleLabels = draft.taxonomy.filter(
    (l) => (draft.keywordRules[l]?.length ?? 0) + (draft.metadataRules[l]?.length ?? 0) > 0 || Boolean(draft.templateRules[l]),
  ).length;
  const strategyStatus: { tone: PartTone; text: string } = (() => {
    if (attempted && hasPartErrors('strategy')) return { tone: 'danger', text: 'Needs attention' };
    if (!draft.taxonomy.length) return { tone: 'neutral', text: 'Add labels first' };
    if (draft.strategy === 'zero_shot_llm') {
      return draft.llm.connection ? { tone: 'success', text: 'LLM connected' } : { tone: 'warning', text: 'No connection' };
    }
    if (['keyword_rules', 'metadata_rules', 'template_match', 'hybrid'].includes(draft.strategy)) {
      const tone: PartTone = ruleLabels === 0 ? 'warning' : ruleLabels === draft.taxonomy.length ? 'success' : 'neutral';
      return { tone, text: `Rules for ${ruleLabels} / ${draft.taxonomy.length}` };
    }
    return { tone: 'neutral', text: strategyMeta(draft.strategy).label };
  })();

  const reviewStatus: { tone: PartTone; text: string } =
    errorCount > 0
      ? { tone: attempted ? 'danger' : 'neutral', text: `${errorCount} to fix` }
      : warningCount > 0
        ? { tone: 'warning', text: `${warningCount} warning${warningCount === 1 ? '' : 's'}` }
        : { tone: 'success', text: 'Ready to save' };

  const toggle = (part: PartKey) => (open: boolean) => setOpenParts((p) => ({ ...p, [part]: open }));

  return (
    <div className="space-y-5 p-4" ref={rootRef}>
      {/* Header: Back + heading, actions on the right */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Button
            variant="outline"
            className="group shrink-0 gap-2 pr-4 transition-all duration-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            onClick={cancel}
          >
            <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
            Back
          </Button>
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-foreground md:text-2xl">
              <span className="truncate">{isEdit ? 'Edit Classification Profile' : 'Create Classification Profile'}</span>
              {dirty && (
                <Badge variant="outline" className="border-amber-500/60 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                  Unsaved changes
                </Badge>
              )}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isEdit ? `Modify “${initialDraft.name}” · Ctrl+S saves` : 'Four short sections · Ctrl+S saves'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 md:shrink-0">
          <Button variant="outline" className="flex-1 md:flex-none" onClick={() => onTest(config)} disabled={configErrors.length > 0}>
            <FlaskConical className="mr-2 h-4 w-4" /> Test
          </Button>
          <Button className="flex-1 md:flex-none" onClick={() => void handleSave()} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {isEdit ? 'Save changes' : 'Save Profile'}
          </Button>
        </div>
      </div>

      {saveError && (
        <Callout tone="danger" title="The backend rejected the profile">
          {saveError}
        </Callout>
      )}
      {attempted && errorCount > 0 && (
        <Callout tone="danger" title={`${errorCount} field${errorCount === 1 ? ' needs' : 's need'} attention`}>
          The sections that need changes are opened and marked in red.
        </Callout>
      )}

      <CollapsiblePart
        step={1}
        icon={Settings2}
        title="Basics"
        subtitle="Name, fallback label and confidence thresholds"
        status={basicsStatus}
        open={openParts.basics}
        onOpenChange={toggle('basics')}
      >
        <BasicsFields
          draft={draft}
          patch={patch}
          issues={issues}
          showErrors={attempted}
          isEdit={isEdit}
          checkingName={checkingName}
          onNameBlur={() => void checkName()}
        />
      </CollapsiblePart>

      <CollapsiblePart
        step={2}
        icon={Tags}
        title="Labels"
        subtitle="What this profile can assign, and the state field it writes"
        status={labelsStatus}
        open={openParts.labels}
        onOpenChange={toggle('labels')}
        issues={partIssues.labels}
        showErrors={attempted}
        action={
          <Button
            variant="outline"
            onClick={() => {
              setRemovedRulesNotice(null);
              setModal('labels');
            }}
          >
            {draft.taxonomy.length ? <SquarePen className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}
            {draft.taxonomy.length ? 'Edit labels' : 'Add labels'}
          </Button>
        }
      >
        {draft.taxonomy.length ? (
          <LabelsSummary draft={draft} />
        ) : (
          <div className="rounded-lg border border-dashed py-8 text-center">
            <p className="text-sm font-medium">No labels yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Click “Add labels” to define the taxonomy.</p>
          </div>
        )}
      </CollapsiblePart>

      <CollapsiblePart
        step={3}
        icon={Workflow}
        title="Strategy"
        subtitle={`${strategyMeta(draft.strategy).label} — how a label is picked`}
        status={strategyStatus}
        open={openParts.strategy}
        onOpenChange={toggle('strategy')}
        issues={partIssues.strategy}
        showErrors={attempted}
        action={
          <Button variant="outline" onClick={() => setModal('strategy')} disabled={!draft.taxonomy.length}>
            <SquarePen className="mr-2 h-4 w-4" /> Configure strategy
          </Button>
        }
      >
        {draft.taxonomy.length ? (
          <StrategySummary draft={draft} />
        ) : (
          <div className="rounded-lg border border-dashed py-8 text-center">
            <p className="text-sm font-medium">Add labels first</p>
            <p className="mt-1 text-xs text-muted-foreground">Rules are set per label, so the strategy comes after the labels.</p>
          </div>
        )}
      </CollapsiblePart>

      <CollapsiblePart
        step={4}
        icon={ClipboardCheck}
        title="Review"
        subtitle="The whole profile, its state outputs and the exact JSON"
        status={reviewStatus}
        open={openParts.review}
        onOpenChange={toggle('review')}
        action={
          <Button onClick={() => setModal('review')}>
            <ClipboardCheck className="mr-2 h-4 w-4" /> Review &amp; save
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          {errorCount > 0
            ? `${errorCount} problem${errorCount === 1 ? '' : 's'} to fix before saving.`
            : warningCount > 0
              ? `Ready to save — ${warningCount} warning${warningCount === 1 ? '' : 's'} to check first.`
              : 'Everything is in place. Review the profile, then save it or test it on a sample.'}
        </p>
      </CollapsiblePart>

      {/* ── Modals ── */}
      <DraftModal
        open={modal === 'labels'}
        onOpenChange={(o) => setModal(o ? 'labels' : null)}
        title="Labels"
        description="Define the taxonomy and the state field this profile writes."
        draft={draft}
        validate={validateLabels}
        onApply={(next) => setDraft(next)}
        onApplyAndSave={isEdit ? applyAndSave : undefined}
        saving={save.isPending}
      >
        {({ local, setLocal, issues: modalIssues, showErrors }) => (
          <LabelsFields
            draft={local}
            patch={(p) => setLocal((d) => ({ ...d, ...p }))}
            onTaxonomyChange={(taxonomy) => {
              const { draft: next, droppedRulesFor } = withTaxonomy(local, taxonomy);
              setLocal(next);
              setRemovedRulesNotice(
                droppedRulesFor.length ? `Removed the rules configured for ${droppedRulesFor.map((l) => `"${l}"`).join(', ')}.` : null,
              );
            }}
            removedRulesNotice={removedRulesNotice}
            issues={modalIssues}
            showErrors={showErrors}
          />
        )}
      </DraftModal>

      <DraftModal
        open={modal === 'strategy'}
        onOpenChange={(o) => setModal(o ? 'strategy' : null)}
        title="Strategy"
        description="Choose how a label is picked, then set its rules per label."
        draft={draft}
        validate={validateStrategy}
        onApply={(next) => setDraft(next)}
        onApplyAndSave={isEdit ? applyAndSave : undefined}
        saving={save.isPending}
        wide
      >
        {({ local, setLocal, issues: modalIssues, showErrors }) => (
          <StrategyFields
            draft={local}
            patch={(p) => setLocal((d) => ({ ...d, ...p }))}
            onStrategyChange={(s) => setLocal((d) => withStrategy(d, s))}
            catalog={catalog}
            issues={modalIssues}
            showErrors={showErrors}
          />
        )}
      </DraftModal>

      <ReviewModal
        open={modal === 'review'}
        onOpenChange={(o) => setModal(o ? 'review' : null)}
        draft={draft}
        config={config}
        issues={issues}
        configErrors={configErrors}
        isEdit={isEdit}
        saving={save.isPending}
        onSave={() => void handleSave()}
        onTest={() => onTest(config)}
      />

      {/* CLF-23 */}
      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {isEdit ? `Your edits to “${initialDraft.name}” will be lost.` : 'This new profile has not been saved.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
