import { useState } from 'react';
import { ArrowRight, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useConnectionProfiles } from '@/hooks/useProfileSchema';
import { connectionCategories } from '../../lib/catalogFields';
import type { ProfileDraft } from '../../lib/profileDraft';
import type { CatalogStrategy } from '../../lib/types';
import type { Issue } from '../../lib/validation';
import { Callout } from '../Callout';
import { FieldIssues, fieldInvalid } from '../FieldIssues';
import { useRegisterPending } from './pendingRules';

interface SaasEditorProps {
  saas: ProfileDraft['saas'];
  onChange: (saas: ProfileDraft['saas']) => void;
  taxonomy: string[];
  strategy: CatalogStrategy | undefined;
  issues: Issue[];
  showErrors: boolean;
}

/** CLF-54 — provider, connection, classifier id, provider-label → taxonomy-label map. */
export function SaasEditor({ saas, onChange, taxonomy, strategy, issues, showErrors }: SaasEditorProps) {
  const [categoryA, categoryB] = connectionCategories(strategy);
  const a = useConnectionProfiles(categoryA ?? 'document_classifier');
  const b = useConnectionProfiles(categoryB ?? 'text_classifier');
  const connections = [...(a.data ?? []), ...(b.data ?? [])];
  const loading = a.isLoading || b.isLoading;
  const providers = strategy?.providers ?? [];

  const [providerLabel, setProviderLabel] = useState('');
  const [taxonomyLabel, setTaxonomyLabel] = useState('');

  // On Apply: keep a typed pair that was not "Map"-ed; a half-filled pair stops Apply.
  useRegisterPending({
    hasPending: () => Boolean(providerLabel.trim() || taxonomyLabel),
    collect: (draft) => {
      const p = providerLabel.trim();
      if (!p && !taxonomyLabel) return { draft, errors: [] };
      if (!p || !taxonomyLabel) {
        return { draft, errors: [`Label map: ${p ? `choose a taxonomy label for “${p}”` : 'enter the provider label'}, or clear the row`] };
      }
      const rest = draft.saas.labelMap.filter((e) => e.providerLabel !== p);
      return { draft: { ...draft, saas: { ...draft.saas, labelMap: [...rest, { providerLabel: p, taxonomyLabel }] } }, errors: [] };
    },
    clear: () => {
      setProviderLabel('');
      setTaxonomyLabel('');
    },
  });

  const addMapping = () => {
    const p = providerLabel.trim();
    if (!p || !taxonomyLabel) return;
    const rest = saas.labelMap.filter((e) => e.providerLabel !== p);
    onChange({ ...saas, labelMap: [...rest, { providerLabel: p, taxonomyLabel }] });
    setProviderLabel('');
    setTaxonomyLabel('');
  };

  return (
    <div className="space-y-4">
      <Callout>
        Uses a provider classifier you have already deployed. Its labels map to your taxonomy through the label
        map; unmapped labels fall back. Provider calls are billed.
      </Callout>

      {!loading && connections.length === 0 && (
        <Callout tone="warning" title="No SaaS classifier connection is available yet">
          No connection of category <code>{(strategy?.connection_category ?? 'document_classifier|text_classifier').split('|').join(' / ')}</code>{' '}
          exists. You can save this profile, but it will fail at run time until a connection is added.
        </Callout>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="saas-provider">Provider *</Label>
          <Select value={saas.provider} onValueChange={(provider) => onChange({ ...saas, provider })}>
            <SelectTrigger
              id="saas-provider"
              className="h-9"
              aria-invalid={fieldInvalid(issues, 'saas.provider', showErrors) || undefined}
            >
              <SelectValue placeholder="Select a provider" />
            </SelectTrigger>
            <SelectContent>
              {providers.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldIssues issues={issues} field="saas.provider" showErrors={showErrors} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="saas-connection">Connection</Label>
          <Select
            value={saas.connection}
            onValueChange={(connection) => onChange({ ...saas, connection })}
            disabled={loading || connections.length === 0}
          >
            <SelectTrigger id="saas-connection" className="h-9">
              <SelectValue placeholder={loading ? 'Loading connections…' : connections.length ? 'Select a connection' : 'None available'} />
            </SelectTrigger>
            <SelectContent>
              {saas.connection && !connections.some((c) => c.name === saas.connection) && (
                <SelectItem value={saas.connection}>{saas.connection}</SelectItem>
              )}
              {connections.map((c) => (
                <SelectItem key={c.connection_id || c.name} value={c.name}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldIssues issues={issues} field="saas.connection" showErrors={showErrors} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="saas-ref">Provider classifier id *</Label>
          <Input
            id="saas-ref"
            className="h-9"
            value={saas.providerRef}
            placeholder="e.g. my-invoice-classifier-v2"
            aria-invalid={fieldInvalid(issues, 'saas.providerRef', showErrors) || undefined}
            onChange={(e) => onChange({ ...saas, providerRef: e.target.value })}
          />
          <FieldIssues issues={issues} field="saas.providerRef" showErrors={showErrors} />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">
          Label map <span className="font-normal text-muted-foreground">— provider label → taxonomy label</span>
        </p>
        <ul className="space-y-1">
          {saas.labelMap.map((e) => (
            <li key={e.providerLabel} className="flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1 text-sm">
              <code className="text-xs">{e.providerLabel}</code>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-label="maps to" />
              <span className="flex-1">{e.taxonomyLabel}</span>
              {!taxonomy.includes(e.taxonomyLabel) && (
                <span className="text-xs text-amber-700 dark:text-amber-400">not in taxonomy</span>
              )}
              <button
                type="button"
                className="rounded-sm p-0.5 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onChange({ ...saas, labelMap: saas.labelMap.filter((x) => x !== e) })}
                aria-label={`Remove mapping for ${e.providerLabel}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {saas.labelMap.length === 0 && (
            <li className="text-xs text-muted-foreground">No mappings — unmapped provider labels fall back.</li>
          )}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={providerLabel}
            placeholder="Provider label"
            aria-label="Provider label"
            className="h-8 min-w-[140px] flex-1 text-xs"
            onChange={(e) => setProviderLabel(e.target.value)}
          />
          <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
          <Select value={taxonomyLabel} onValueChange={setTaxonomyLabel}>
            <SelectTrigger className="h-8 w-[180px] text-xs" aria-label="Taxonomy label">
              <SelectValue placeholder="Taxonomy label" />
            </SelectTrigger>
            <SelectContent>
              {taxonomy.map((t) => (
                <SelectItem key={t} value={t} className="text-xs">
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={addMapping} disabled={!providerLabel.trim() || !taxonomyLabel}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Map
          </Button>
        </div>
      </div>
    </div>
  );
}
