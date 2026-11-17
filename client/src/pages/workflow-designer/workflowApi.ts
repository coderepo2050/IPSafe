import { buildApiUrl, handleApiResponse } from '@/config/api';
import type {
  NodeTypesResponse,
  ValidationResult,
  WorkflowGraph,
  SaveDesignRequest,
  SaveDesignResponse,
  WorkflowDesign,
  BuildRequest,
  BuildResponse,
  RunsResponse,
  RunDetailResponse,
  RetriggerRequest,
  RetriggerResponse,
} from './types';

const TEMPLATE_BASE = '/api/template';
const WORKFLOW_BASE = '/api/workflow';

// Map node profile_type → backend /profiles/list?type= parameter
// Values must match exactly what the backend expects (verified from existing profile pages)
const PROFILE_TYPE_MAP: Record<string, string> = {
  parsing: 'Parser',
  import: 'Import',
  chunking: 'Chunking',
  text_processing: 'Textprocessing',
  embedding: 'Embedding',
  export: 'Export',
  extraction: 'Extraction',
  classification: 'Classification',
};

export const workflowApi = {
  // =====================================================================
  // Template Designer APIs (11 endpoints under /template/*)
  // =====================================================================

  /** 1. POST /template/save-design — Create a new template graph design */
  async saveDesign(data: SaveDesignRequest): Promise<SaveDesignResponse> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/save-design`);
    console.log('[workflowApi.saveDesign] Request:', { url, data });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.saveDesign] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[workflowApi.saveDesign] Error body:', errBody);
      try {
        const parsed = JSON.parse(errBody);
        throw new Error(parsed.detail || `API Error: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('API Error')) throw e;
        throw new Error(`API Error: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.saveDesign] Response data:', result);
    return result;
  },

  /** 2. PUT /template/update-design — Update an existing template graph design (creates new version) */
  async updateDesign(data: Omit<SaveDesignRequest, 'template_type'>): Promise<SaveDesignResponse> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/update-design`);
    console.log('[workflowApi.updateDesign] Request:', { url, data });
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.updateDesign] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[workflowApi.updateDesign] Error body:', errBody);
      try {
        const parsed = JSON.parse(errBody);
        throw new Error(parsed.detail || `API Error: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('API Error')) throw e;
        throw new Error(`API Error: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.updateDesign] Response data:', result);
    return result;
  },

  /** 3. DELETE /template/design/{template_name} — Delete a template graph design */
  async deleteDesign(templateName: string): Promise<any> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/design/${encodeURIComponent(templateName)}`);
    console.log('[workflowApi.deleteDesign] Request:', { url, templateName });
    const res = await fetch(url, { method: 'DELETE' });
    console.log('[workflowApi.deleteDesign] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[workflowApi.deleteDesign] Error body:', errText);
      try {
        const parsed = JSON.parse(errText);
        throw new Error(parsed.detail || parsed.message || `Delete failed: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('Delete failed')) throw e;
        throw new Error(`Delete failed: ${res.status} ${res.statusText}`);
      }
    }
    if (res.status === 204) {
      console.log('[workflowApi.deleteDesign] Success (204 No Content)');
      return { success: true };
    }
    const text = await res.text().catch(() => '');
    if (!text) {
      console.log('[workflowApi.deleteDesign] Success (empty body)');
      return { success: true };
    }
    const result = JSON.parse(text);
    console.log('[workflowApi.deleteDesign] Response data:', result);
    return result;
  },

  /** 4. GET /template/design/{template_name} — Get a single template graph design by name */
  async getDesign(templateName: string): Promise<WorkflowDesign> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/design/${encodeURIComponent(templateName)}`);
    console.log('[workflowApi.getDesign] Request:', { url, templateName });
    const res = await fetch(url);
    console.log('[workflowApi.getDesign] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[workflowApi.getDesign] Error body:', errText);
      try { const p = JSON.parse(errText); throw new Error(p.detail || p.message || `Failed to get design: ${res.status} ${res.statusText}`); } catch (e: any) { if (e.message && !e.message.startsWith('Failed')) throw e; }
      throw new Error(`Failed to get design: ${res.status} ${res.statusText}`);
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.getDesign] Response data:', result);
    return result;
  },

  /** 5. GET /template/check-design — Check if a template design name already exists */
  async checkDesign(templateName: string): Promise<{ exists: boolean }> {
    const params = `?template_name=${encodeURIComponent(templateName)}`;
    const url = buildApiUrl(`${TEMPLATE_BASE}/check-design${params}`);
    console.log('[workflowApi.checkDesign] Request:', { url, templateName });
    const res = await fetch(url);
    console.log('[workflowApi.checkDesign] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.checkDesign] Response data:', result);
    return result;
  },

  /** 6. GET /template/designs — List all saved template graph designs */
  async listDesigns(): Promise<WorkflowDesign[]> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/designs`);
    console.log('[workflowApi.listDesigns] Request:', { url });
    const res = await fetch(url);
    console.log('[workflowApi.listDesigns] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.listDesigns] Response data count:', result?.length || 0, 'items:', result);
    return result;
  },

  /** 7. GET /template/design-versions — List all versions of a template graph design */
  async listDesignVersions(templateName: string): Promise<any[]> {
    const params = `?template_name=${encodeURIComponent(templateName)}`;
    const url = buildApiUrl(`${TEMPLATE_BASE}/design-versions${params}`);
    console.log('[workflowApi.listDesignVersions] Request:', { url, templateName });
    const res = await fetch(url);
    console.log('[workflowApi.listDesignVersions] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.listDesignVersions] Response data count:', result?.length || 0, 'items:', result);
    return result;
  },

  /** 8. GET /template/node-types — List available node types for the designer palette */
  async getNodeTypes(): Promise<NodeTypesResponse> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/node-types`);
    console.log('[workflowApi.getNodeTypes] Request:', { url });
    const res = await fetch(url);
    console.log('[workflowApi.getNodeTypes] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.getNodeTypes] Response data count:', result?.node_types?.length || 0, 'node_types:', result?.node_types);
    return result;
  },

  /** 9. POST /template/validate-graph — Validate a template graph before build */
  async validateGraph(graph: WorkflowGraph): Promise<ValidationResult> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/validate-graph`);
    console.log('[workflowApi.validateGraph] Request:', { url, graph: { nodes: graph?.nodes?.length, edges: graph?.edges?.length, graph } });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ graph }),
    });
    console.log('[workflowApi.validateGraph] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.validateGraph] Response data:', result);
    return result;
  },

  /** 10. POST /template/validate-expressions — Validate condition expressions and variable bindings */
  async validateExpressions(data: { graph: WorkflowGraph; expressions?: any }): Promise<ValidationResult> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/validate-expressions`);
    console.log('[workflowApi.validateExpressions] Request:', { url, data });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.validateExpressions] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.validateExpressions] Response data:', result);
    return result;
  },

  /** 11. GET /template/connection-profiles — List available connection profiles for the designer
   *  @param category optional category filter: 'llm' | 'chunk_store' | 'extraction' | 'source' | 'sink'
   */
  async listConnectionProfiles(category?: string): Promise<any[]> {
    const params = category ? `?category=${encodeURIComponent(category)}` : '';
    const url = buildApiUrl(`${TEMPLATE_BASE}/connection-profiles${params}`);
    console.log('[workflowApi.listConnectionProfiles] Request:', { url, category });
    const res = await fetch(url);
    console.log('[workflowApi.listConnectionProfiles] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.listConnectionProfiles] Response data count:', result?.length || 0, 'profiles:', result);
    return result;
  },

  /** 12. GET /template/sample-flows — List system sample flows for the Load Sample dropdown */
  async getSampleFlows(): Promise<{ sample_flows: Array<{ key: string; label: string; name: string; description: string; category?: string; graph_json?: any }> }> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/sample-flows`);
    console.log('[workflowApi.getSampleFlows] Request:', { url });
    const res = await fetch(url);
    console.log('[workflowApi.getSampleFlows] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.getSampleFlows] Response data:', result);
    return result;
  },

  /** 13. GET /template/sample-flow/{template_name} — Get a single sample flow with full graph */
  async getSampleFlow(templateName: string): Promise<{ template_name: string; description: string; graph_json: { nodes: any[]; edges: any[] } }> {
    const url = buildApiUrl(`${TEMPLATE_BASE}/sample-flow/${encodeURIComponent(templateName)}`);
    console.log('[workflowApi.getSampleFlow] Request:', { url, templateName });
    const res = await fetch(url);
    console.log('[workflowApi.getSampleFlow] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[workflowApi.getSampleFlow] Error body:', errText);
      try {
        const parsed = JSON.parse(errText);
        throw new Error(parsed.detail || parsed.message || `Failed to get sample flow: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('Failed')) throw e;
        throw new Error(`Failed to get sample flow: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.getSampleFlow] Response data:', result);
    return result;
  },

  // =====================================================================
  // Workflow Execution APIs (build, runs, retrigger under /workflow/*)
  // =====================================================================

  /** POST /workflow/build — Build & deploy to Airflow */
  async build(data: BuildRequest): Promise<BuildResponse> {
    const url = buildApiUrl(`${WORKFLOW_BASE}/build`);
    console.log('[build] POST', url, 'workflow_name:', data.workflow_name);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errBody = await res.clone().text();
      console.error('[build] Response status:', res.status, res.statusText);
      console.error('[build] Response body:', errBody);
    }
    const result = await handleApiResponse(res);
    console.log('[build] Response:', result);
    return result;
  },

  /** GET /workflow/runs/{dag_id} — List runs for a deployed workflow */
  async listRuns(dagId: string): Promise<RunsResponse> {
    const url = buildApiUrl(`${WORKFLOW_BASE}/runs/${encodeURIComponent(dagId)}`);
    console.log('[listRuns] GET', url);
    const res = await fetch(url);
    if (!res.ok) {
      console.error('[listRuns] Response status:', res.status, res.statusText);
    }
    const data = await handleApiResponse(res);
    console.log('[listRuns] Response runs count:', data?.runs?.length || 0);
    return data;
  },

  /** GET /workflow/run-detail/{dag_id}/{run_id} — Get step-level run detail */
  async getRunDetail(dagId: string, runId: string): Promise<RunDetailResponse> {
    const url = buildApiUrl(
      `${WORKFLOW_BASE}/run-detail/${encodeURIComponent(dagId)}/${encodeURIComponent(runId)}`
    );
    console.log('[getRunDetail] GET', url);
    const res = await fetch(url);
    if (!res.ok) {
      console.error('[getRunDetail] Response status:', res.status, res.statusText);
    }
    const data = await handleApiResponse(res);
    console.log('[getRunDetail] Response:', data);
    return data;
  },

  /** POST /workflow/retrigger-step — Retrigger a failed step */
  async retriggerStep(data: RetriggerRequest): Promise<RetriggerResponse> {
    const url = buildApiUrl(`${WORKFLOW_BASE}/retrigger-step`);
    console.log('[retriggerStep] POST', url, data);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      console.error('[retriggerStep] Response status:', res.status, res.statusText);
    }
    const result = await handleApiResponse(res);
    console.log('[retriggerStep] Response:', result);
    return result;
  },

  // =====================================================================
  // Profile APIs (external profiles endpoint)
  // =====================================================================

  /** GET /template/profiles/list — Load profiles from the template backend (101 server) */
  async listProfiles(profileType?: string): Promise<any[]> {
    const apiType = profileType ? (PROFILE_TYPE_MAP[profileType] || profileType) : '';
    const params = apiType ? `?type=${encodeURIComponent(apiType)}` : '';
    const url = buildApiUrl(`${TEMPLATE_BASE}/profiles/list${params}`);
    console.log('[listProfiles] GET', url);
    const res = await fetch(url);
    if (!res.ok) {
      console.error('[listProfiles] Response status:', res.status, res.statusText);
    }
    const data = await handleApiResponse(res);
    console.log('[listProfiles] Response count:', data?.length || 0);
    return data;
  },

  /** GET /template/external/fetch-name — Fetch a DAG-safe pipeline name from the backend */
  async fetchName(templateName: string): Promise<string | null> {
    const url = buildApiUrl(`/api/template/external/fetch-name?template_name=${encodeURIComponent(templateName)}`);
    console.log('[fetchName] GET', url);
    try {
      const res = await fetch(url, { headers: { 'Content-Type': 'application/json' } });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.pipeline_name) {
        return String(data.pipeline_name).replace(/[^a-zA-Z0-9_]/g, '_');
      }
      return null;
    } catch {
      return null;
    }
  },

  // =====================================================================
  // Profile CRUD APIs (#22-27)
  // =====================================================================

  /** 23. GET /profiles/getconfig — Get full config for a specific profile */
  async getProfileConfig(name: string, type: string): Promise<any> {
    const params = `?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
    const url = buildApiUrl(`/api/profiles/getconfig${params}`);
    console.log('[getProfileConfig] GET', url);
    const res = await fetch(url);
    if (!res.ok) {
      console.error('[getProfileConfig] Response status:', res.status, res.statusText);
    }
    const data = await handleApiResponse(res);
    console.log('[getProfileConfig] Response:', data);
    return data;
  },

  /** 24. GET /profiles/create-options — Get available creation options for a profile type */
  async getProfileCreateOptions(profileType: string): Promise<any> {
    const params = `?profile_type=${encodeURIComponent(profileType)}`;
    const url = buildApiUrl(`/api/profiles/create-options${params}`);
    console.log('[getProfileCreateOptions] GET', url);
    const res = await fetch(url);
    if (!res.ok) {
      console.error('[getProfileCreateOptions] Response status:', res.status, res.statusText);
    }
    const data = await handleApiResponse(res);
    console.log('[getProfileCreateOptions] Response:', data);
    return data;
  },

  /** 25. POST /profiles/add — Create a new profile */
  async addProfile(data: { name: string; type: string; config: Record<string, any> }): Promise<any> {
    const url = buildApiUrl('/api/profiles/add');
    console.log('[addProfile] POST', url, data);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errBody = await res.clone().text();
      console.error('[addProfile] Response status:', res.status, res.statusText);
      console.error('[addProfile] Response body:', errBody);
    }
    const result = await handleApiResponse(res);
    console.log('[addProfile] Response:', result);
    return result;
  },

  /** 26. PUT /profiles/update — Update an existing profile */
  async updateProfile(data: { name: string; type: string; config: Record<string, any> }): Promise<any> {
    const url = buildApiUrl('/api/profiles/update');
    console.log('[updateProfile] PUT', url, data);
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errBody = await res.clone().text();
      console.error('[updateProfile] Response status:', res.status, res.statusText);
      console.error('[updateProfile] Response body:', errBody);
    }
    const result = await handleApiResponse(res);
    console.log('[updateProfile] Response:', result);
    return result;
  },

  /** 27. DELETE /profiles/delete — Delete a profile */
  async deleteProfile(name: string, type: string): Promise<any> {
    const params = `?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
    const url = buildApiUrl(`/api/profiles/delete${params}`);
    console.log('[deleteProfile] DELETE', url);
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok) {
      const errBody = await res.clone().text();
      console.error('[deleteProfile] Response status:', res.status, res.statusText);
      console.error('[deleteProfile] Response body:', errBody);
    }
    const data = await handleApiResponse(res);
    console.log('[deleteProfile] Response:', data);
    return data;
  },

  // =====================================================================
  // Ingest APIs (#29-30)
  // =====================================================================

  /** 29. POST /ingest/files — Submit an ingest task */
  async submitIngest(data: { pipeline_name: string; files: File[]; metadata?: Record<string, any> }): Promise<any> {
    const url = buildApiUrl('/api/ingest/files');
    const form = new FormData();
    form.append('pipeline_name', data.pipeline_name);
    data.files.forEach((f) => form.append('files', f));
    if (data.metadata) form.append('metadata', JSON.stringify(data.metadata));
    const res = await fetch(url, { method: 'POST', body: form });
    return handleApiResponse(res);
  },

  /** 30. GET /ingest/status/{task_id} — Check ingest task status */
  async getIngestStatus(taskId: string): Promise<any> {
    const url = buildApiUrl(`/api/ingest/status/${encodeURIComponent(taskId)}`);
    const res = await fetch(url);
    return handleApiResponse(res);
  },

  // =====================================================================
  // Search API (#31)
  // =====================================================================

  /** 31. GET /search-api/pipeline-scope-fields — Get available scope fields for a pipeline */
  async getPipelineScopeFields(pipelineName: string): Promise<any> {
    const params = `?pipeline_name=${encodeURIComponent(pipelineName)}`;
    const url = buildApiUrl(`/api/search-api/pipeline-scope-fields${params}`);
    const res = await fetch(url);
    return handleApiResponse(res);
  },

  // =====================================================================
  // Quick Run APIs
  // =====================================================================

  /** GET /pipeline/quick-runs — Durable, owner-scoped run history for a template.
   *  @param allOwners admin-only — include runs from every owner (backend enforces). */
  async listQuickRuns(templateName: string, limit = 20, allOwners = false): Promise<any> {
    const params = new URLSearchParams({ template_name: templateName, limit: String(limit) });
    if (allOwners) params.set('all_owners', 'true');
    const url = buildApiUrl(`/api/pipeline/quick-runs?${params}`);
    const res = await fetch(url);
    const result = await handleApiResponse(res);
    return result;
  },

  /** POST /pipeline/quick-run — Start a quick test run.
   *  Body per QUICK_RUN_API contract: `{ template_name, description, graph, input_file_path? }`.
   *  `input_file_path` comes from `uploadQuickRunFile` → `{ file_path }`. */
  async startQuickRun(data: { template_name: string; graph: any; description?: string; input_file_path?: string; input_payload?: any }): Promise<any> {
    const url = buildApiUrl('/api/pipeline/quick-run');
    console.log('[workflowApi.startQuickRun] Request:', { url, template_name: data.template_name, graph_nodes: data.graph?.nodes?.length, graph_edges: data.graph?.edges?.length, input_file_path: data.input_file_path });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.startQuickRun] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.startQuickRun] Response data:', result);
    return result;
  },

  /** GET /pipeline/quick-run/{id}/refresh — Poll quick run status */
  async refreshQuickRun(quickRunId: string): Promise<any> {
    const url = buildApiUrl(`/api/pipeline/quick-run/${encodeURIComponent(quickRunId)}/refresh`);
    console.log('[workflowApi.refreshQuickRun] Request:', { url, quickRunId });
    const res = await fetch(url);
    console.log('[workflowApi.refreshQuickRun] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.refreshQuickRun] Response data:', result);
    return result;
  },

  /** POST /pipeline/quick-run/{id}/retry — Retry a failed quick run.
   *  Optional `fromNode` resumes from a specific node (contract key: `from_node`). */
  async retryQuickRun(quickRunId: string, fromNode?: string): Promise<any> {
    const url = buildApiUrl(`/api/pipeline/quick-run/${encodeURIComponent(quickRunId)}/retry`);
    console.log('[workflowApi.retryQuickRun] Request:', { url, quickRunId, fromNode });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fromNode ? { from_node: fromNode } : {}),
    });
    console.log('[workflowApi.retryQuickRun] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.retryQuickRun] Response data:', result);
    return result;
  },

  /** POST /pipeline/quick-run/{id}/approve — Approve an awaiting-approval step */
  async approveQuickRunStep(quickRunId: string): Promise<any> {
    const url = buildApiUrl(`/api/pipeline/quick-run/${encodeURIComponent(quickRunId)}/approve`);
    console.log('[workflowApi.approveQuickRunStep] Request:', { url, quickRunId });
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    console.log('[workflowApi.approveQuickRunStep] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.approveQuickRunStep] Response data:', result);
    return result;
  },

  /** DELETE /pipeline/quick-run/{id} — Delete a quick run */
  async deleteQuickRun(quickRunId: string): Promise<any> {
    const url = buildApiUrl(`/api/pipeline/quick-run/${encodeURIComponent(quickRunId)}`);
    console.log('[workflowApi.deleteQuickRun] Request:', { url, quickRunId });
    const res = await fetch(url, { method: 'DELETE' });
    console.log('[workflowApi.deleteQuickRun] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.deleteQuickRun] Response data:', result);
    return result;
  },

  /** POST /pipeline/quick-run/upload — Upload a file for quick run input */
  async uploadQuickRunFile(file: File): Promise<any> {
    const url = buildApiUrl('/api/pipeline/quick-run/upload');
    console.log('[workflowApi.uploadQuickRunFile] Request:', { url, file_name: file.name, file_size: file.size });
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(url, { method: 'POST', body: form });
    console.log('[workflowApi.uploadQuickRunFile] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.uploadQuickRunFile] Response data:', result);
    return result;
  },

  /** POST /pipeline/quick-run/{id}/pin — Pin or unpin a quick run */
  async pinQuickRun(quickRunId: string, pinned: boolean): Promise<any> {
    const url = buildApiUrl(`/api/pipeline/quick-run/${encodeURIComponent(quickRunId)}/pin?pinned=${pinned ? 'true' : 'false'}`);
    console.log('[workflowApi.pinQuickRun] Request:', { url, quickRunId, pinned });
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    console.log('[workflowApi.pinQuickRun] Response status:', res.status, res.statusText);
    const result = await handleApiResponse(res);
    console.log('[workflowApi.pinQuickRun] Response data:', result);
    return result;
  },

  // =====================================================================
  // Contracts APIs
  // =====================================================================

  /** GET /contracts — List active data contracts */
  async listContracts(category?: string): Promise<any> {
    const params = category ? `?is_active=true&category=${encodeURIComponent(category)}` : '?is_active=true';
    const url = buildApiUrl(`/api/contracts${params}`);
    const res = await fetch(url);
    return handleApiResponse(res);
  },

  /** GET /contracts/{key} — Get a single contract by key */
  async getContract(contractKey: string): Promise<any> {
    const url = buildApiUrl(`/api/contracts/${encodeURIComponent(contractKey)}`);
    const res = await fetch(url);
    return handleApiResponse(res);
  },

  // =====================================================================
  // Pipeline Deployed List
  // =====================================================================

  /** GET /pipeline/{status}-list — List deployed pipelines */
  async listDeployedPipelines(status: 'active' | 'archived' = 'active'): Promise<any> {
    const url = buildApiUrl(`/api/pipeline/${status}-list`);
    const res = await fetch(url);
    return handleApiResponse(res);
  },

  /**
   * GET /pipeline/external/inactive-list — Pipelines that have been built but are
   * not yet active. Each item carries a `status` field (e.g. "registering") and a
   * `pipeline_name` that matches a build's airflow_dag_id. Used to track the real
   * registration state of a freshly built pipeline. Always resolves to an array.
   */
  async listInactivePipelines(): Promise<any[]> {
    const url = buildApiUrl('/api/pipeline/external/inactive-list');
    const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) {
      throw new Error(`Failed to fetch inactive pipelines: ${res.status} ${res.statusText}`);
    }
    const data = await res.json();
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.pipelines)) return data.pipelines;
    if (data && Array.isArray(data.processes)) return data.processes;
    return [];
  },

  /** POST /pipeline/approve-step — Approve a pipeline step */
  async approveStep(data: { dag_id: string; run_id: string; step_name: string }): Promise<any> {
    const url = buildApiUrl('/api/pipeline/approve-step');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return handleApiResponse(res);
  },

  // =====================================================================
  // Pipeline Job Management APIs (Delete/Clear DAG Runs)
  // =====================================================================

  /** POST /pipeline/deletejob — Delete Individual DAG Run from Pipeline */
  async deleteJob(data: { dag_id: string; run_id: string; confirm?: boolean }): Promise<any> {
    const url = buildApiUrl('/api/pipeline/deletejob');
    console.log('[workflowApi.deleteJob] Request:', { dag_id: data.dag_id, run_id: data.run_id });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.deleteJob] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[workflowApi.deleteJob] Error body:', errBody);
      try {
        const parsed = JSON.parse(errBody);
        throw new Error(parsed.detail || parsed.message || `Delete job failed: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('Delete job failed')) throw e;
        throw new Error(`Delete job failed: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.deleteJob] Response data:', result);
    return result;
  },

  /** POST /pipeline/clearjob — Clear Task Instances for DAG Run */
  async clearJob(data: { dag_id: string; run_id: string; task_ids?: string[]; all_tasks?: boolean }): Promise<any> {
    const url = buildApiUrl('/api/pipeline/clearjob');
    console.log('[workflowApi.clearJob] Request:', { dag_id: data.dag_id, run_id: data.run_id, task_count: data.task_ids?.length });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.clearJob] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[workflowApi.clearJob] Error body:', errBody);
      try {
        const parsed = JSON.parse(errBody);
        throw new Error(parsed.detail || parsed.message || `Clear job failed: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('Clear job failed')) throw e;
        throw new Error(`Clear job failed: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.clearJob] Response data:', result);
    return result;
  },

  // =====================================================================
  // Pipeline Step Execution APIs (Airflow Callbacks)
  // =====================================================================

  /** POST /pipeline/execute-step — Execute a single pipeline step (called by Airflow task) */
  async executeStep(data: {
    dag_id: string;
    run_id: string;
    step_name: string;
    step_config?: Record<string, any>;
    context?: Record<string, any>;
  }): Promise<any> {
    const url = buildApiUrl('/api/pipeline/execute-step');
    console.log('[workflowApi.executeStep] Request:', { dag_id: data.dag_id, run_id: data.run_id, step_name: data.step_name });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    console.log('[workflowApi.executeStep] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[workflowApi.executeStep] Error body:', errBody);
      try {
        const parsed = JSON.parse(errBody);
        throw new Error(parsed.detail || parsed.message || `Execute step failed: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('Execute step failed')) throw e;
        throw new Error(`Execute step failed: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.executeStep] Response data:', result);
    return result;
  },

  /** GET /pipeline/step-status — Poll step completion status (called by Airflow sensor) */
  async getStepStatus(params: {
    dag_id: string;
    run_id: string;
    step_name?: string;
    task_id?: string;
  }): Promise<any> {
    const queryParams = new URLSearchParams();
    queryParams.set('dag_id', params.dag_id);
    queryParams.set('run_id', params.run_id);
    if (params.step_name) queryParams.set('step_name', params.step_name);
    if (params.task_id) queryParams.set('task_id', params.task_id);

    const url = buildApiUrl(`/api/pipeline/step-status?${queryParams}`);
    console.log('[workflowApi.getStepStatus] Request:', { dag_id: params.dag_id, run_id: params.run_id, step_name: params.step_name });
    const res = await fetch(url);
    console.log('[workflowApi.getStepStatus] Response status:', res.status, res.statusText);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[workflowApi.getStepStatus] Error body:', errBody);
      try {
        const parsed = JSON.parse(errBody);
        throw new Error(parsed.detail || parsed.message || `Get step status failed: ${res.status} ${res.statusText}`);
      } catch (e: any) {
        if (e.message && !e.message.startsWith('Get step status failed')) throw e;
        throw new Error(`Get step status failed: ${res.status} ${res.statusText}`);
      }
    }
    const result = await handleApiResponse(res);
    console.log('[workflowApi.getStepStatus] Response data:', result);
    return result;
  },
};
