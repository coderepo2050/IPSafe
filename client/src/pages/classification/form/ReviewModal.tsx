import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, FlaskConical, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Callout } from '../components/Callout';
import { stateOutputs, type ProfileDraft } from '../lib/profileDraft';
import type { ClassificationConfig } from '../lib/types';
import type { Issue } from '../lib/validation';
import { LabelsSummary, StrategySummary } from './Summaries';

interface ReviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: ProfileDraft;
  config: ClassificationConfig;
  issues: Issue[];
  configErrors: string[];
  isEdit: boolean;
  saving: boolean;
  onSave: () => void;
  onTest: () => void;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-1.5 text-sm last:border-b-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

/** CLF-60 … CLF-64, CLF-67 — the whole profile at a glance, then Save or Test. */
export function ReviewModal({ open, onOpenChange, draft, config, issues, configErrors, isEdit, saving, onSave, onTest }: ReviewModalProps) {
  const [jsonOpen, setJsonOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(config, null, 2);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const blocked = errors.length > 0 || configErrors.length > 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — the JSON is still selectable */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b p-5 pb-4">
          <DialogTitle>Review {draft.name ? `“${draft.name}”` : 'profile'}</DialogTitle>
          <DialogDescription>Check the profile, then save it or test it on a sample first.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errors.length > 0 && (
            <Callout tone="danger" title="Fix these before saving">
              <ul className="list-disc space-y-0.5 pl-4">
                {errors.map((e) => (
                  <li key={e.message}>{e.message}</li>
                ))}
              </ul>
            </Callout>
          )}

          {/* CLF-60 */}
          <dl className="rounded-lg border px-3">
            <Row label="Name">{draft.name || '—'}</Row>
            <Row label="Confidence threshold">{draft.confidenceThreshold}</Row>
            <Row label="Human review threshold">{draft.humanReviewThreshold}</Row>
            <Row label="Position boost">{draft.positionBoost ? 'On' : 'Off'}</Row>
            <Row label="Fallback label">
              <code>{draft.fallbackLabel}</code>
            </Row>
          </dl>

          {/* CLF-61 */}
          <LabelsSummary draft={draft} />
          <StrategySummary draft={draft} />

          {/* CLF-62 */}
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">State outputs for downstream IfElse / Switch nodes</p>
            <div className="flex flex-wrap gap-1.5">
              {stateOutputs(draft).map((f) => (
                <code key={f} className="rounded bg-background px-1.5 py-0.5 text-[11px]">
                  {f}
                </code>
              ))}
            </div>
          </div>

          {/* CLF-63 */}
          <Collapsible open={jsonOpen} onOpenChange={setJsonOpen} className="rounded-lg border">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <CollapsibleTrigger className="flex items-center gap-1.5 rounded text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {jsonOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                classification_config JSON
              </CollapsibleTrigger>
              <Button type="button" variant="ghost" size="sm" className="h-7" onClick={copy}>
                {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <CollapsibleContent>
              <pre className="max-h-72 overflow-auto border-t bg-muted/40 p-3 text-xs leading-relaxed">{json}</pre>
            </CollapsibleContent>
          </Collapsible>

          {warnings.length > 0 && (
            <Callout tone="warning" title="Check before saving">
              <ul className="list-disc space-y-0.5 pl-4">
                {warnings.map((w) => (
                  <li key={w.message}>{w.message}</li>
                ))}
              </ul>
            </Callout>
          )}
          {errors.length === 0 && configErrors.length > 0 && (
            <Callout tone="danger" title="This config cannot be saved">
              <ul className="list-disc space-y-0.5 pl-4">
                {configErrors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </Callout>
          )}
        </div>

        <DialogFooter className="flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button variant="outline" onClick={onTest} disabled={configErrors.length > 0}>
            <FlaskConical className="mr-2 h-4 w-4" /> Test
          </Button>
          <Button onClick={onSave} disabled={saving || blocked}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {isEdit ? 'Save changes' : 'Create profile'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
