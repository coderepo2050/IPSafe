import { useMemo } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  useClassificationCatalog,
  useClassificationProfileConfig,
  useClassificationProfiles,
} from '@/hooks/useClassification';
import { Callout } from './components/Callout';
import { backendErrorMessage } from './lib/errors';
import { draftFromConfig, emptyDraft } from './lib/profileDraft';
import { cascadableTypes } from './lib/strategyMeta';
import type { ClassificationConfig } from './lib/types';
import { ProfileForm } from './form/ProfileForm';

interface ProfileEditorViewProps {
  /** Profile being edited; null when creating a new one. */
  editName: string | null;
  onClose: () => void;
  onTest: (config: ClassificationConfig) => void;
}

/** Loads what the editor needs (catalog, and for an edit the saved config). */
export function ProfileEditorView({ editName, onClose, onTest }: ProfileEditorViewProps) {
  const catalog = useClassificationCatalog();
  const saved = useClassificationProfileConfig(editName ?? undefined);
  const profiles = useClassificationProfiles();
  const isEdit = Boolean(editName);

  const defaultCascade = useMemo(() => cascadableTypes(catalog.data?.default_cascade ?? []), [catalog.data]);

  const initialDraft = useMemo(() => {
    if (!catalog.data) return null;
    if (!isEdit) return emptyDraft(defaultCascade);
    if (!saved.data || profiles.isLoading) return null;
    const row = profiles.data?.find((p) => p.name === editName);
    return draftFromConfig(saved.data, { name: editName as string, description: row?.description }, defaultCascade);
  }, [catalog.data, isEdit, saved.data, profiles.isLoading, profiles.data, editName, defaultCascade]);

  const error = catalog.error ?? (isEdit ? saved.error : null);

  if (error || !initialDraft || !catalog.data) {
    return (
      <div className="space-y-4 p-4">
        <div className="flex items-center space-x-4">
          <Button
            variant="outline"
            className="group gap-2 pr-4 transition-all duration-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            onClick={onClose}
          >
            <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
            Back
          </Button>
          <h1 className="text-2xl font-semibold text-foreground">
            {isEdit ? 'Edit Classification Profile' : 'Create Classification Profile'}
          </h1>
        </div>
        {error ? (
          <Callout tone="danger" title={catalog.error ? 'Could not load the strategy catalog' : `Could not load “${editName}”`}>
            {backendErrorMessage(error, 'Request failed')}
          </Callout>
        ) : (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground" aria-busy="true">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading the profile…
          </div>
        )}
      </div>
    );
  }

  // `key` resets the form when a different profile is opened.
  return (
    <ProfileForm
      key={editName ?? '__new__'}
      initialDraft={initialDraft}
      catalog={catalog.data}
      isEdit={isEdit}
      onClose={onClose}
      onTest={onTest}
    />
  );
}
