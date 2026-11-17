import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { API_CONFIG, buildApiUrl } from '@/config/api';
import { useAuth } from '@/contexts/AuthContext';
import type { ProfileCapabilitySchema, ProfileInputFields } from '@/types/profileSchema';
import { traceApi, traceHttp, summarizeFields } from '@/lib/headlessTrace';

/**
 * The capability types the backend serves. The four original entries are
 * unchanged; `Ingest`, `Vectorize` and `Classification` were previously never
 * fetched even though the backend serves them (FE-2).
 *
 * `entity_extraction` is spelled lowercase because that is literally what the
 * backend serves it as — verified against
 * `GET /profiles/listcapability?capability_type=entity_extraction`, whose rows
 * come back with `capability_type: "entity_extraction"`. Do not "normalise" it
 * to `EntityExtraction`; the query is matched verbatim.
 */
export type CapabilityType =
  | 'Parser'
  | 'Chunking'
  | 'Textprocessing'
  | 'Export'
  | 'Ingest'
  | 'Vectorize'
  | 'Classification'
  | 'entity_extraction';

export interface SystemCapability {
  id: number;
  capability_type: CapabilityType;
  /**
   * VERIFIED 2026-07-28 against the live backend: `listcapability` does NOT
   * return a `capability_key` field. The stable identifier it returns is
   * `queue_name` (e.g. `semantic_chunking`, `docling`). `capability_key` is kept
   * optional because older code and other endpoints still reference it — always
   * read the identifier through `capabilityKeyOf()` below, never directly.
   */
  capability_key?: string;
  /** The real identifier the backend serves (e.g. `fixed_characters`). */
  queue_name?: string;
  display_name: string;
  description: any; // JSON object with various fields
  is_enabled: boolean;
  is_default: boolean;
  /** Whether the runtime (single-sample test) path is served for this capability. */
  runtime_enabled?: boolean;
  supported_input: string[] | null;
  supported_output: string[] | null;
  created_at: string;
  updated_at?: string;
  /**
   * The authoritative form definition for this variant. The backend has always
   * returned this; the client used to drop it on the floor and re-invent the
   * field list by hand. Declared here so the headless renderer can consume it.
   */
  capability_schema?: ProfileCapabilitySchema;
  /** Per-queue schema variants, when a worker declares more than one. */
  capability_schemas_by_queue?: Record<string, ProfileCapabilitySchema>;
  /** Static option lists a `secondary_option` field can draw from. */
  capability_options?: Record<string, unknown>;
}

interface CapabilitiesContextType {
  parserCapabilities: SystemCapability[];
  chunkingCapabilities: SystemCapability[];
  textprocessingCapabilities: SystemCapability[];
  exportCapabilities: SystemCapability[];
  ingestCapabilities: SystemCapability[];
  vectorizeCapabilities: SystemCapability[];
  classificationCapabilities: SystemCapability[];
  entityExtractionCapabilities: SystemCapability[];
  /** Look up any capability list by type without a per-page switch statement. */
  capabilitiesByType: (type: CapabilityType) => SystemCapability[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * The stable identifier for a capability.
 *
 * Verified against the live backend on 2026-07-28: `listcapability` returns
 * `queue_name` and NOT `capability_key`. Reading `capability_key` directly gives
 * `undefined` for every row, which silently turns any "is this variant enabled?"
 * check into "nothing is enabled". Always go through this function.
 */
export function capabilityKeyOf(capability: SystemCapability | undefined): string {
  if (!capability) return '';
  return capability.queue_name || capability.capability_key || capability.display_name || '';
}

/**
 * Merge a capability's base `input_fields` with every per-queue variant.
 *
 * A worker may declare extra fields only inside `capability_schemas_by_queue`
 * (per source-shape / queue variant). The form must surface every field the
 * variant can accept regardless of which queue is active, so we union them.
 * Base declarations win on key collisions. Mirrors the Workflow Designer's
 * `getMergedCapabilitySchema` so both consumers behave identically.
 */
export function mergedInputFields(capability: SystemCapability | undefined): ProfileInputFields {
  if (!capability) return {};
  const merged: ProfileInputFields = {};

  for (const variant of Object.values(capability.capability_schemas_by_queue || {})) {
    Object.assign(merged, variant?.input_fields || {});
  }
  Object.assign(merged, capability.capability_schema?.input_fields || {});

  return merged;
}

const CapabilitiesContext = createContext<CapabilitiesContextType | undefined>(undefined);

export const useCapabilities = () => {
  const context = useContext(CapabilitiesContext);
  if (!context) {
    throw new Error('useCapabilities must be used within a CapabilitiesProvider');
  }
  return context;
};

interface CapabilitiesProviderProps {
  children: React.ReactNode;
}

export const CapabilitiesProvider: React.FC<CapabilitiesProviderProps> = ({ children }) => {
  const { isAuthenticated, loading: isAuthLoading } = useAuth();
  const [parserCapabilities, setParserCapabilities] = useState<SystemCapability[]>([]);
  const [chunkingCapabilities, setChunkingCapabilities] = useState<SystemCapability[]>([]);
  const [textprocessingCapabilities, setTextprocessingCapabilities] = useState<SystemCapability[]>([]);
  const [exportCapabilities, setExportCapabilities] = useState<SystemCapability[]>([]);
  const [ingestCapabilities, setIngestCapabilities] = useState<SystemCapability[]>([]);
  const [vectorizeCapabilities, setVectorizeCapabilities] = useState<SystemCapability[]>([]);
  const [classificationCapabilities, setClassificationCapabilities] = useState<SystemCapability[]>([]);
  const [entityExtractionCapabilities, setEntityExtractionCapabilities] = useState<SystemCapability[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCapabilities = async (capabilityType: string): Promise<SystemCapability[]> => {
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.CAPABILITIES.LIST}?capability_type=${capabilityType}`);
    const startedAt = performance.now();

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        credentials: 'include',
      });

      if (!response.ok) {
        console.warn(`⚠️ ${capabilityType} capabilities unavailable (${response.status})`);
        let errorBody: unknown = null;
        try { errorBody = await response.text(); } catch { /* ignore */ }
        traceHttp({
          method: 'GET',
          url,
          status: response.status,
          ok: false,
          durationMs: performance.now() - startedAt,
          response: errorBody,
        });
        return [];
      }

      const data = await response.json();

      // The raw, untouched payload for this capability type. Expand
      // `RESPONSE OBJECT` in the console to inspect capability_schema directly.
      traceHttp({
        method: 'GET',
        url,
        status: response.status,
        ok: true,
        durationMs: performance.now() - startedAt,
        response: data,
      });
      const capabilities: SystemCapability[] = data.capabilities || [];

      // Trace what this domain actually received, so a wrong-looking field on
      // any profile page can be traced back to the API row that produced it.
      traceApi('capabilities', `${capabilityType} capabilities loaded`, url, {
        'query params': { capability_type: capabilityType },
        'count': capabilities.length,
        'variants (queue_name / enabled)': capabilities.map((c) => ({
          queue_name: capabilityKeyOf(c),
          display_name: c.display_name,
          is_enabled: c.is_enabled,
          field_count: Object.keys(mergedInputFields(c)).length,
        })),
        'input_fields per variant': Object.fromEntries(
          capabilities.map((c) => [
            capabilityKeyOf(c) || c.display_name,
            summarizeFields(mergedInputFields(c)),
          ]),
        ),
      });

      return capabilities;
    } catch (error) {
      console.warn(`⚠️ ${capabilityType} capabilities fetch failed:`, (error as Error).message);
      traceHttp({
        method: 'GET',
        url,
        status: 0,
        ok: false,
        durationMs: performance.now() - startedAt,
        response: { networkError: (error as Error).message },
      });
      return [];
    }
  };

  const loadAllCapabilities = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [
        parsers,
        chunking,
        textprocessing,
        exportCaps,
        ingest,
        vectorize,
        classification,
        entityExtraction,
      ] = await Promise.all([
        fetchCapabilities('Parser'),
        fetchCapabilities('Chunking'),
        fetchCapabilities('Textprocessing'),
        fetchCapabilities('Export'),
        // Previously never fetched — the client only covered 4 of the 7 domains.
        // `fetchCapabilities` already swallows failures and returns [], so a
        // backend that does not serve these yet cannot break the other four.
        fetchCapabilities('Ingest'),
        fetchCapabilities('Vectorize'),
        fetchCapabilities('Classification'),
        // Lowercase on purpose — see the CapabilityType note.
        fetchCapabilities('entity_extraction'),
      ]);

      setParserCapabilities(parsers);
      setChunkingCapabilities(chunking);
      setTextprocessingCapabilities(textprocessing);
      setExportCapabilities(exportCaps);
      setIngestCapabilities(ingest);
      setVectorizeCapabilities(vectorize);
      setClassificationCapabilities(classification);
      setEntityExtractionCapabilities(entityExtraction);

      // Deliberately scoped to the original four domains so the "backend may be
      // unavailable" banner keeps its exact previous trigger conditions.
      const totalLoaded = parsers.length + chunking.length + textprocessing.length + exportCaps.length;
      if (totalLoaded === 0) {
        setError('No capabilities loaded — backend may be unavailable');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load system capabilities';
      console.warn('⚠️ Capabilities load error:', errorMessage);
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  // Do not request capabilities until authentication has finished and the
  // user is signed in; otherwise the initial request can fail before login.
  //
  // Signed out is a settled state, not a pending one: clear `isLoading` so a
  // consumer on the login screen renders "nothing to show" instead of spinning
  // forever waiting for eight requests that will never be sent.
  useEffect(() => {
    if (isAuthLoading) return;
    if (!isAuthenticated) {
      setIsLoading(false);
      setError(null);
      return;
    }
    loadAllCapabilities();
  }, [isAuthLoading, isAuthenticated]);

  /**
   * Every list keyed by the exact `capability_type` string the backend serves —
   * `entity_extraction` stays lowercase, per the CapabilityType note above.
   *
   * Typed as a full Record so a capability type added to the union without a
   * list here fails the build rather than silently resolving to nothing.
   */
  const byType = useMemo<Record<CapabilityType, SystemCapability[]>>(
    () => ({
      Parser: parserCapabilities,
      Chunking: chunkingCapabilities,
      Textprocessing: textprocessingCapabilities,
      Export: exportCapabilities,
      Ingest: ingestCapabilities,
      Vectorize: vectorizeCapabilities,
      Classification: classificationCapabilities,
      entity_extraction: entityExtractionCapabilities,
    }),
    [
      parserCapabilities,
      chunkingCapabilities,
      textprocessingCapabilities,
      exportCapabilities,
      ingestCapabilities,
      vectorizeCapabilities,
      classificationCapabilities,
      entityExtractionCapabilities,
    ],
  );

  // Consumers (useCapabilitySchema) call this during render, so it must always
  // return an array — an unknown type yields an empty list, never undefined.
  const capabilitiesByType = useCallback(
    (type: CapabilityType): SystemCapability[] => byType[type] ?? [],
    [byType],
  );

  const value: CapabilitiesContextType = {
    parserCapabilities,
    chunkingCapabilities,
    textprocessingCapabilities,
    exportCapabilities,
    ingestCapabilities,
    vectorizeCapabilities,
    classificationCapabilities,
    entityExtractionCapabilities,
    capabilitiesByType,
    isLoading,
    error,
    refetch: loadAllCapabilities,
  };

  return (
    <CapabilitiesContext.Provider value={value}>
      {children}
    </CapabilitiesContext.Provider>
  );
};
