/**
 * Create / Edit Search API — a generic schema renderer.
 *
 * This page carries ZERO search-specific field knowledge. Every section, field,
 * control, option, default, range, visibility rule and validation message comes from
 * `GET /search-api/form-schema?pipeline_name=…`. Adding a field or disabling an agent
 * template is a backend registry edit with no frontend release.
 *
 * The only thing that is not schema-driven is the pipeline picker, and it cannot be:
 * `form-schema` takes `pipeline_name` as its input, so something must choose one
 * before there is a schema to render. It is drawn from the same
 * `/search-api/exported-pipelines` list the schema itself points at, and once a
 * pipeline is chosen the schema's own `identity.pipeline_name` field takes over.
 *
 * Replaced (2026-08-04) a 1,843-line hand-built form. See
 * FixSummary/requirements/search page/IMPLEMENTATION-LOG.md for what was removed
 * and why.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PipelineDocumentSecurityNotice } from '@/components/search/DocumentSecurityBadge';
import { useLocation } from 'wouter';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconBadge } from '@/components/ui/icon-badge';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { IconApi, IconArrowLeft, IconLoading, IconPipeline, IconAlert } from '@/lib/icons';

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
import { PipelineFactsStrip } from '@/components/search-form/PipelineFactsStrip';
import {
  SearchFormRenderer,
  type PresetRequest,
} from '@/components/search-form/SearchFormRenderer';
import { useSearchValidation } from '@/components/search-form/useSearchValidation';
import type { GroupRowCatalogEntry } from '@/components/search-form/controls/GroupControl';
import { assemblePayload, hydrateValues } from '@/lib/payloadPath';
import { stashSaveNotices } from '@/lib/saveNotices';
import {
  distributeSearchErrors,
  firstErrorFieldKey,
  summarizeSearchErrors,
} from '@/lib/searchFormErrors';
import {
  traceHydration,
  tracePayloadAssembled,
  traceSaveResult,
  traceSchemaLoaded,
  traceValidation,
} from '@/lib/searchFormTrace';
import {
  SearchApiError,
  fetchExportedPipelines,
  fetchFormSchema,
  fetchSearchApi,
  saveSearchApi,
} from '@/services/searchApiService';
import {
  buildDefaultValues,
  carryOverValues,
  missingRequiredFields,
  fieldLabel,
  optionLabel,
  type SearchFormSchema,
  type SearchFormValues,
} from '@/types/searchFormSchema';

/** The schema field that names the pipeline. Everything else is discovered. */
const PIPELINE_FIELD_KEY = 'identity.pipeline_name';

export default function CreateAPIFormPage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();

  const [pipelines, setPipelines] = useState<string[]>([]);
  const [pipelineName, setPipelineName] = useState('');
  const [schema, setSchema] = useState<SearchFormSchema | null>(null);
  const [values, setValues] = useState<SearchFormValues>({});
  const [isLoadingSchema, setIsLoadingSchema] = useState(false);
  /** Edit mode only: GET /search-api/{name} is in flight. */
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focusFieldKey, setFocusFieldKey] = useState<string | null>(null);
  /** Bumped by "Try again" to re-run both bootstrap fetches. */
  const [reloadToken, setReloadToken] = useState(0);
  /** Edit mode: the fields the saved config filled in, for the section badges. */
  const [savedValueKeys, setSavedValueKeys] = useState<string[]>([]);

  // Edit mode is entered via ?name=… — unchanged from the previous form.
  const [editName, setEditName] = useState<string | null>(null);
  /** Saved config held until the schema arrives, so hydration can walk its paths. */
  const pendingConfigRef = useRef<Record<string, unknown> | null>(null);
  /** Current values, readable from the schema effect without re-triggering it. */
  const valuesRef = useRef<SearchFormValues>({});
  valuesRef.current = values;

  const validation = useSearchValidation(schema, values, editName);

  // ── Bootstrap: the pipeline list, and the API being edited ────────────────

  useEffect(() => {
    fetchExportedPipelines()
      .then(setPipelines)
      .catch((error: Error) => setLoadError(error.message));
  }, [reloadToken]);

  useEffect(() => {
    const name = new URLSearchParams(window.location.search).get('name');
    if (!name) return;

    let cancelled = false;
    setEditName(name);
    setIsLoadingSaved(true);
    setLoadError(null);

    fetchSearchApi(name)
      .then((saved) => {
        if (cancelled) return;
        pendingConfigRef.current = saved.config ?? null;
        const savedPipeline = saved.pipeline_name ?? (saved.config?.pipeline_name as string);
        if (savedPipeline) {
          setPipelineName(savedPipeline);
          return;
        }
        // Without a pipeline there is no schema to fetch, so the form cannot be
        // built. Say so and fall back to the picker rather than showing nothing.
        setLoadError(
          `"${name}" does not record which pipeline it was built from. Choose the pipeline it belongs to to continue editing.`,
        );
      })
      .catch((error: Error) => {
        if (!cancelled) setLoadError(`Could not load "${name}": ${error.message}`);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSaved(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  // ── The schema: fetched once per pipeline selection ───────────────────────

  useEffect(() => {
    if (!pipelineName) {
      setSchema(null);
      setValues({});
      // Clearing this here matters: an in-flight fetch that is cancelled skips its
      // own `finally`, so without this a pipeline going back to none would leave
      // the page on the loading skeleton with nothing left to settle it.
      setIsLoadingSchema(false);
      return;
    }

    let cancelled = false;
    setIsLoadingSchema(true);
    setLoadError(null);

    fetchFormSchema(pipelineName)
      .then((next) => {
        if (cancelled) return;

        // Layer order: schema defaults, then either the saved config (edit mode)
        // or whatever the user had already typed before switching pipeline.
        const defaults = buildDefaultValues(next);
        const carried = carryOverValues(next, valuesRef.current);
        const savedConfig = pendingConfigRef.current;
        const hydrated = savedConfig ? hydrateValues(next, savedConfig) : {};
        const dropped = savedConfig ? [] : carried.dropped;
        pendingConfigRef.current = null;

        setValues({
          ...defaults,
          ...carried.values,
          ...hydrated,
          [PIPELINE_FIELD_KEY]: pipelineName,
        });
        setSchema(next);
        setSavedValueKeys(savedConfig ? Object.keys(hydrated) : []);

        // Everything on the page derives from this response — trace it in full.
        traceSchemaLoaded(next, pipelineName, { droppedOnPipelineChange: dropped });
        if (savedConfig) {
          traceHydration(next, editName ?? '(unknown)', savedConfig, hydrated);
        }

        if (dropped.length > 0) {
          toast({
            title: 'Some settings were cleared',
            description: `${dropped.length} field(s) do not exist for this pipeline.`,
            duration: 5000,
          });
        }
      })
      .catch((error: Error) => {
        if (!cancelled) setLoadError(error.message);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSchema(false);
      });

    return () => {
      cancelled = true;
    };
    // `toast` is stable; re-running on it would refetch the schema needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipelineName, reloadToken]);

  // ── Scope rows: the catalog an array `group` may expose ───────────────────

  /**
   * The schema ships `scope_fields` (what this pipeline's export profile declares)
   * alongside the `group` field that edits them. Each exposed row copies its
   * identifying columns verbatim and adds only the user-set cells.
   */
  const groupCatalogs = useMemo(() => {
    if (!schema?.scope_fields?.length) return {};

    const catalog: GroupRowCatalogEntry[] = [...schema.scope_fields]
      .sort((a, b) => Number(a.built_in) - Number(b.built_in))
      .map((scopeField) => ({
        id: scopeField.name,
        badge: scopeField.built_in ? 'built-in' : 'custom',
        summary: [
          scopeField.data_type,
          scopeField.source,
          scopeField.metadata_key ? `key=${scopeField.metadata_key}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        hint: scopeField.description ?? undefined,
        fixedColumns: {
          source: scopeField.source,
          data_type: scopeField.data_type,
          ...(scopeField.metadata_key ? { metadata_key: scopeField.metadata_key } : {}),
        },
      }));

    // Attach the catalog to every array-valued group the schema declares, so a
    // second such group would work without touching this file.
    const byFieldKey: Record<string, GroupRowCatalogEntry[]> = {};
    for (const field of schema.fields) {
      if (field.control === 'group' && field.payload_path.endsWith('[]')) {
        byFieldKey[field.key] = catalog;
      }
    }
    return byFieldKey;
  }, [schema]);

  // ── Editing ───────────────────────────────────────────────────────────────

  const handleChange = useCallback(
    (next: SearchFormValues) => {
      setValues(next);
      // Keep the picker and the schema's own field in step when either changes.
      const chosen = next[PIPELINE_FIELD_KEY];
      if (typeof chosen === 'string' && chosen && chosen !== pipelineName) {
        setPipelineName(chosen);
      }
    },
    [pipelineName],
  );

  /**
   * Choosing a Search Architecture resets every field that declares a default.
   * While creating that is the point; while editing it silently discards a saved
   * configuration, and a saved config carries no `architecture` for us to show as
   * already-selected — so the gallery sits there unselected, inviting the click.
   * Editing therefore asks first; creating applies straight away.
   */
  const [pendingPreset, setPendingPreset] = useState<{
    label: string;
    apply: () => void;
  } | null>(null);

  const confirmPreset = useCallback(
    ({ field, optionValue, apply }: PresetRequest) => {
      const option = (field.options ?? field.allowed?.options ?? []).find(
        (o) => String(o.value) === String(optionValue),
      );
      setPendingPreset({ label: option ? optionLabel(option) : String(optionValue), apply });
    },
    [],
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!schema) return;

    // The ONLY client-side gate: required fields, per the schema's own flags.
    const missing = missingRequiredFields(schema, values);
    if (missing.length > 0) {
      setFocusFieldKey(missing[0].key);
      toast({
        title: 'Required fields missing',
        description: missing.map((f) => fieldLabel(f)).join(', '),
        variant: 'destructive',
        duration: 4000,
      });
      return;
    }

    const payload = assemblePayload(schema, values);
    tracePayloadAssembled(schema, values, payload, editName ? 'update' : 'create');
    setIsSubmitting(true);

    try {
      const result = await saveSearchApi(payload, editName);
      traceSaveResult(editName ? 'update' : 'create', result, payload);
      validation.clearErrors();

      // Advisory only — the save succeeded. Handed to the API list, which shows
      // them verbatim, because this page is about to navigate away.
      stashSaveNotices({
        name: result.name || editName || '',
        action: editName ? 'updated' : 'created',
        warnings: result.warnings ?? [],
      });

      toast({
        title: editName ? 'API updated' : 'API created',
        description: [
          result.endpoint ? `Endpoint: ${result.endpoint}` : null,
          result.version_number ? `Version ${result.version_number}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
      });
      navigate('/api/manage-new');
    } catch (error) {
      if (error instanceof SearchApiError && error.isConflict) {
        toast({
          title: 'Name already exists',
          description: 'Choose a different API name.',
          variant: 'destructive',
          duration: 5000,
        });
        setFocusFieldKey('identity.name');
        return;
      }

      const distributed =
        error instanceof SearchApiError
          ? distributeSearchErrors(error.body, schema)
          : null;

      if (distributed && !distributed.isEmpty) {
        traceValidation(distributed, 'save');
        validation.setErrors(distributed);
        setFocusFieldKey(firstErrorFieldKey(distributed, schema));
        toast({
          title: editName ? 'Update failed' : 'Create failed',
          description: summarizeSearchErrors(distributed, 'Validation failed'),
          variant: 'destructive',
          duration: 7000,
        });
        return;
      }

      toast({
        title: 'Error',
        description: (error as Error).message || 'Failed to save the API',
        variant: 'destructive',
        duration: 7000,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Clear the focus request once it has been honoured, so the same field can be
  // targeted again on the next failed submit.
  useEffect(() => {
    if (!focusFieldKey) return;
    const timer = window.setTimeout(() => setFocusFieldKey(null), 400);
    return () => window.clearTimeout(timer);
  }, [focusFieldKey]);

  /** Re-run the bootstrap fetches after a failure — a stalled backend is usually
   *  transient, and reloading the whole page to retry loses nothing but is worse. */
  const retryLoad = useCallback(() => {
    setLoadError(null);
    // Edit mode restarts from the saved config: clearing the pipeline keeps the
    // schema fetch from running before GET /search-api/{name} has answered again,
    // which is what makes the retried load hydrate instead of showing defaults.
    if (editName) {
      setSchema(null);
      setValues({});
      setPipelineName('');
    }
    setReloadToken((token) => token + 1);
  }, [editName]);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <TooltipProvider>
      <div className="min-h-full bg-muted/30">
        <PageHeader
          title={editName ? 'Edit Search API' : 'Create Search API'}
          subtitle="Configure a retrieval endpoint backed by your pipeline's vector index."
          icon={IconApi}
          iconVariant="primary"
          actions={
            <>
              {validation.isValidating && (
                <span className="flex items-center gap-1.5 rounded-full border bg-muted/60 px-2.5 py-1 text-xs text-muted-foreground">
                  <IconLoading className="w-3.5 h-3.5 animate-spin" />
                  Checking…
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 shrink-0"
                onClick={() => navigate('/api/manage-new')}
              >
                <IconArrowLeft className="w-3.5 h-3.5" />
                Back
              </Button>
            </>
          }
        />

        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-5 pb-24 space-y-4">
            {loadError && (
              <Alert variant="destructive" className="rounded-xl">
                <IconAlert className="h-4 w-4" />
                <AlertDescription className="text-sm flex flex-wrap items-center justify-between gap-3">
                  <span className="min-w-0">{loadError}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 rounded-lg"
                    onClick={retryLoad}
                    disabled={isLoadingSaved || isLoadingSchema}
                  >
                    Try again
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Bootstrap picker — the input the schema fetch needs. */}
            {!schema && !isLoadingSchema && !isLoadingSaved && (
              <Card className="rounded-xl border-border/70 shadow-sm p-6">
                <div className="flex items-start gap-4">
                  <IconBadge icon={IconPipeline} variant="primary" size="md" />
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <Label htmlFor="pipeline-bootstrap" className="text-sm font-semibold">
                        Pipeline
                      </Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        The rest of the form is built from the selected pipeline's schema.
                      </p>
                    </div>
                    <Select value={pipelineName || undefined} onValueChange={setPipelineName}>
                      <SelectTrigger id="pipeline-bootstrap" className="h-10 text-sm max-w-md rounded-lg">
                        <SelectValue placeholder="— select a pipeline —" />
                      </SelectTrigger>
                      <SelectContent>
                        {pipelines.map((name) => (
                          <SelectItem key={name} value={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </Card>
            )}

            {(isLoadingSaved || isLoadingSchema) && (
              <div className="space-y-4" aria-busy="true">
                <div className="flex items-center gap-2 text-sm text-muted-foreground px-1">
                  <IconLoading className="w-4 h-4 animate-spin" />
                  {isLoadingSchema
                    ? 'Loading form definition…'
                    : `Loading the saved configuration for "${editName}"…`}
                </div>
                {[0, 1, 2].map((i) => (
                  <Card key={i} className="rounded-xl border-border/70 shadow-sm p-5">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-7 w-7 rounded-lg" />
                      <Skeleton className="h-4 w-40" />
                    </div>
                  </Card>
                ))}
              </div>
            )}

            {/* Read-only "what was built" facts from the schema's pipeline block. */}
            {schema && <PipelineFactsStrip pipeline={schema.pipeline} />}

            {/* What the API will do with document-level security — answerable
                before the API exists, re-read whenever the pipeline changes. */}
            {pipelineName && <PipelineDocumentSecurityNotice pipelineName={pipelineName} />}

            {schema && (
              <SearchFormRenderer
                schema={schema}
                values={values}
                onChange={handleChange}
                errors={validation.errors}
                onCommit={validation.revalidate}
                disabled={isSubmitting}
                groupCatalogs={groupCatalogs}
                focusFieldKey={focusFieldKey}
                savedValueKeys={savedValueKeys}
                onConfirmPreset={editName ? confirmPreset : undefined}
              />
            )}
          </div>

          <div className="sticky bottom-0 z-10 border-t bg-background/90 backdrop-blur-md shadow-[0_-4px_16px_-8px_rgba(0,0,0,0.15)]">
            <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-3 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => navigate('/api/manage-new')}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!schema || isSubmitting}
                className="min-w-[110px] rounded-lg shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <IconLoading className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    {editName ? 'Updating…' : 'Creating…'}
                  </>
                ) : editName ? (
                  'Update API'
                ) : (
                  'Create API'
                )}
              </Button>
            </div>
          </div>
        </form>

        <AlertDialog
          open={pendingPreset !== null}
          onOpenChange={(open) => !open && setPendingPreset(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apply "{pendingPreset?.label}"?</AlertDialogTitle>
              <AlertDialogDescription>
                An architecture is a starting point: applying it resets every field that
                has a default back to it, so any tuning you have made to this API is
                replaced. The name, pipeline, scope rows and connection profiles are kept.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep current settings</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  pendingPreset?.apply();
                  setPendingPreset(null);
                }}
              >
                Apply architecture
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
