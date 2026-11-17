import { ConnectionProfileSelect } from '@/components/profile-form/ConnectionProfileSelect';
import { ModelSelect } from '@/components/profile-form/ModelSelect';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useProfileNameOptions } from '@/hooks/useProfileNameOptions';
import { connectionCategories } from '../../lib/catalogFields';
import type { ProfileDraft } from '../../lib/profileDraft';
import type { CatalogStrategy } from '../../lib/types';
import type { Issue } from '../../lib/validation';
import { Callout } from '../Callout';
import { FieldIssues, fieldInvalid } from '../FieldIssues';

interface LlmEditorProps {
  llm: ProfileDraft['llm'];
  onChange: (llm: ProfileDraft['llm']) => void;
  strategy: CatalogStrategy | undefined;
  issues: Issue[];
  showErrors: boolean;
}

const NO_GUARDRAIL = '__none__';

/**
 * CLF-53 — connection + model + pages to read + guardrail + instructions. Only a
 * connection *reference* is stored (CLF-95).
 */
export function LlmEditor({ llm, onChange, strategy, issues, showErrors }: LlmEditorProps) {
  const category = connectionCategories(strategy)[0] ?? 'llm';
  const guardrails = useProfileNameOptions(['guardrail']).guardrail ?? [];
  // A saved name the list no longer has stays visible, so it is not silently dropped.
  const guardrailOptions =
    llm.guardrailProfile && !guardrails.includes(llm.guardrailProfile) ? [llm.guardrailProfile, ...guardrails] : guardrails;

  return (
    <div className="space-y-4">
      <Callout>
        The connection profile owns the credentials, endpoint and models — this profile stores only its name.
        Answers outside the taxonomy become the fallback label. LLM calls are billed and cost-captured.
      </Callout>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="llm-connection">Connection *</Label>
          <ConnectionProfileSelect
            id="llm-connection"
            category={category}
            value={llm.connection}
            // Changing the connection clears the model (CLF-53).
            onChange={(connection) => onChange({ ...llm, connection, model: '' })}
            invalid={fieldInvalid(issues, 'llm.connection', showErrors)}
            placeholder="Select an LLM connection"
          />
          <FieldIssues issues={issues} field="llm.connection" showErrors={showErrors} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="llm-model">Model *</Label>
          <ModelSelect
            id="llm-model"
            connection={llm.connection || undefined}
            value={llm.model}
            onChange={(model) => onChange({ ...llm, model })}
          />
          <FieldIssues issues={issues} field="llm.model" showErrors={showErrors} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="llm-max-pages">Pages to read *</Label>
          <Input
            id="llm-max-pages"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={llm.maxPages ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              onChange({ ...llm, maxPages: raw === '' ? null : Number(raw) });
            }}
            aria-invalid={fieldInvalid(issues, 'llm.maxPages', showErrors) || undefined}
            aria-describedby="llm-max-pages-hint"
            className="h-9"
          />
          <p id="llm-max-pages-hint" className="text-xs text-muted-foreground">
            The model reads only the first pages of the document. 1 = the first page. Later pages are not sent.
          </p>
          <FieldIssues issues={issues} field="llm.maxPages" showErrors={showErrors} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="llm-guardrail">Guardrail profile</Label>
          <Select
            value={llm.guardrailProfile || NO_GUARDRAIL}
            onValueChange={(v) => onChange({ ...llm, guardrailProfile: v === NO_GUARDRAIL ? '' : v })}
          >
            <SelectTrigger id="llm-guardrail" className="h-9" aria-describedby="llm-guardrail-hint">
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_GUARDRAIL}>None</SelectItem>
              {guardrailOptions.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id="llm-guardrail-hint" className="text-xs text-muted-foreground">
            Optional. Screens the text before the model sees it — a masked value reaches the model masked.
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="llm-instructions">Classification instructions</Label>
        <Textarea
          id="llm-instructions"
          rows={3}
          value={llm.instructions}
          onChange={(e) => onChange({ ...llm, instructions: e.target.value })}
          aria-describedby="llm-instructions-hint"
        />
        <p id="llm-instructions-hint" className="text-xs text-muted-foreground">
          The label list is added to the prompt automatically, with an instruction to answer with one label.
        </p>
      </div>
    </div>
  );
}
