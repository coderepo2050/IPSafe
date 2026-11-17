import { Upload } from "lucide-react";
import { ProfileValidationError, parseFieldErrors } from "@/lib/profileErrors";
import { traceHttp } from "@/lib/headlessTrace";

// API Configuration using environment variables
export const API_CONFIG = {
  BASE_URL: "", // Use empty string to force proxy mode and avoid CORS
  ENDPOINTS: {
    CAPABILITIES: {
      LIST: import.meta.env.VITE_API_CAPABILITIES_LIST || "/profiles/listcapability",
      // Headless profile forms (FE-2). `LIST` is the source today — it already
      // returns `capability_schema.input_fields`. When the backend ships the
      // composed endpoint (their phase P4), point FORM_SCHEMA at it via the env
      // var; no component changes are needed.
      FORM_SCHEMA: import.meta.env.VITE_API_CAPABILITIES_FORM_SCHEMA || "/api/profiles/external/form-schema"
    },
    // Dry-run validation (FE-5, backend P1) — runs the same checks as save
    // without persisting and answers with the identical 422 body.
    PROFILE_VALIDATION: {
      VALIDATE: import.meta.env.VITE_API_PROFILES_VALIDATE || "/api/profiles/external/validate"
    },
    PROFILES: {
      LIST: import.meta.env.VITE_API_PROFILES_LIST || "/api/parser-profiles/external/list",
      ADD: import.meta.env.VITE_API_PROFILES_ADD || "/api/parser-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_PROFILES_UPDATE || "/api/parser-profiles/external/update", 
      DELETE: import.meta.env.VITE_API_PROFILES_DELETE || "/api/parser-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_PROFILES_EXISTS || "/api/parser-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_PROFILES_GET_CONFIG || "/api/parser-profiles/external/getconfig",
      LOAD_SAMPLE_FILE: import.meta.env.VITE_API_PROFILES_LOAD_SAMPLE_FILE || "/profiles/loadsamplefile",
      CREATE_OPTIONS: import.meta.env.VITE_API_PROFILES_CREATE_OPTIONS || "/api/parser-profiles/external/create-options"
    },
    IMPORT_PROFILES: {
      LIST: import.meta.env.VITE_API_IMPORT_PROFILES_LIST || "/api/import-profiles/external/list",
      ADD: import.meta.env.VITE_API_IMPORT_PROFILES_ADD || "/api/import-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_IMPORT_PROFILES_UPDATE || "/api/import-profiles/external/update", 
      DELETE: import.meta.env.VITE_API_IMPORT_PROFILES_DELETE || "/api/import-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_IMPORT_PROFILES_EXISTS || "/api/import-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_IMPORT_PROFILES_GET_CONFIG || "/api/import-profiles/external/getconfig"
    },
    CHUNKING_PROFILES: {
      LIST: import.meta.env.VITE_API_CHUNKING_PROFILES_LIST || "/api/chunking-profiles/external/list",
      ADD: import.meta.env.VITE_API_CHUNKING_PROFILES_ADD || "/api/chunking-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_CHUNKING_PROFILES_UPDATE || "/api/chunking-profiles/external/update", 
      DELETE: import.meta.env.VITE_API_CHUNKING_PROFILES_DELETE || "/api/chunking-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_CHUNKING_PROFILES_EXISTS || "/api/chunking-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_CHUNKING_PROFILES_GET_CONFIG || "/api/chunking-profiles/external/getconfig"
    },
    TEXTPROCESSING_PROFILES: {
      LIST: import.meta.env.VITE_API_TEXTPROCESSING_PROFILES_LIST || "/api/textprocessing-profiles/external/list",
      ADD: import.meta.env.VITE_API_TEXTPROCESSING_PROFILES_ADD || "/api/textprocessing-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_TEXTPROCESSING_PROFILES_UPDATE || "/api/textprocessing-profiles/external/update", 
      DELETE: import.meta.env.VITE_API_TEXTPROCESSING_PROFILES_DELETE || "/api/textprocessing-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_TEXTPROCESSING_PROFILES_EXISTS || "/api/textprocessing-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_TEXTPROCESSING_PROFILES_GET_CONFIG || "/api/textprocessing-profiles/external/getconfig"
    },
    EMBEDDING_PROFILES: {
      LIST: import.meta.env.VITE_API_EMBEDDING_PROFILES_LIST || "/api/embedding-profiles/external/list",
      ADD: import.meta.env.VITE_API_EMBEDDING_PROFILES_ADD || "/api/embedding-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_EMBEDDING_PROFILES_UPDATE || "/api/embedding-profiles/external/update", 
      DELETE: import.meta.env.VITE_API_EMBEDDING_PROFILES_DELETE || "/api/embedding-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_EMBEDDING_PROFILES_EXISTS || "/api/embedding-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_EMBEDDING_PROFILES_GET_CONFIG || "/api/embedding-profiles/external/getconfig",
      GET_PROVIDERS: import.meta.env.VITE_API_EMBEDDING_GET_PROVIDERS || "/api/embedding/providers",
      GET_MODELS: import.meta.env.VITE_API_EMBEDDING_GET_MODELS || "/api/embedding/providers",
      LIST_PROVIDER_OPTIONS: import.meta.env.VITE_API_EMBEDDING_LIST_PROVIDER_OPTIONS || "/api/profiles/listprovideroptions"
    },
    EXPORT_PROFILES: {
      LIST: import.meta.env.VITE_API_EXPORT_PROFILES_LIST || "/api/export-profiles/external/list",
      ADD: import.meta.env.VITE_API_EXPORT_PROFILES_ADD || "/api/export-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_EXPORT_PROFILES_UPDATE || "/api/export-profiles/external/update", 
      DELETE: import.meta.env.VITE_API_EXPORT_PROFILES_DELETE || "/api/export-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_EXPORT_PROFILES_EXISTS || "/api/export-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_EXPORT_PROFILES_GET_CONFIG || "/api/export-profiles/external/getconfig"
    },
    EXPORT_TARGETS: {
      // Backend-owned export-kinds registry. The target selector is populated
      // from this — the UI hardcodes no store or family (ADR-0011).
      KINDS: import.meta.env.VITE_API_EXPORT_KINDS || "/api/export/kinds",
      // Field descriptor for the graph (Neo4j) target's form.
      KG_STRATEGY_CATALOG:
        import.meta.env.VITE_API_KG_EXPORT_CATALOG || "/api/kg-export/strategy-catalog"
    },
    ENTITY_EXTRACTION_PROFILES: {
      LIST: import.meta.env.VITE_API_ENTITY_EXTRACTION_PROFILES_LIST || "/api/entity-extraction-profiles/external/list",
      ADD: import.meta.env.VITE_API_ENTITY_EXTRACTION_PROFILES_ADD || "/api/entity-extraction-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_ENTITY_EXTRACTION_PROFILES_UPDATE || "/api/entity-extraction-profiles/external/update",
      DELETE: import.meta.env.VITE_API_ENTITY_EXTRACTION_PROFILES_DELETE || "/api/entity-extraction-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_ENTITY_EXTRACTION_PROFILES_EXISTS || "/api/entity-extraction-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_ENTITY_EXTRACTION_PROFILES_GET_CONFIG || "/api/entity-extraction-profiles/external/getconfig"
    },
    ENTITY_EXTRACTION: {
      // Backend-owned vocabulary descriptor. Every dropdown on the profile form
      // is populated from this — engines, ontology packs, relation modes,
      // gazetteer sources, bounds. Nothing is hardcoded client-side.
      STRATEGY_CATALOG: import.meta.env.VITE_API_ENTITY_EXTRACTION_CATALOG || "/api/entity-extraction/strategy-catalog",
      // Store-only runtime preview (dispatch + poll). Touches no pipeline run.
      RUNTIME_EXTRACT: import.meta.env.VITE_API_ENTITY_EXTRACTION_RUNTIME || "/api/entity-extraction/runtime-extract",
      // Base prefix only — the task id is appended by the caller. The Express
      // proxy re-spells this onto the backend's `runtime_status` (underscore).
      RUNTIME_STATUS: import.meta.env.VITE_API_ENTITY_EXTRACTION_RUNTIME_STATUS || "/api/entity-extraction/runtime-status"
    },
    CLASSIFICATION_PROFILES: {
      LIST: import.meta.env.VITE_API_CLASSIFICATION_PROFILES_LIST || "/api/classification-profiles/external/list",
      ADD: import.meta.env.VITE_API_CLASSIFICATION_PROFILES_ADD || "/api/classification-profiles/external/add",
      UPDATE: import.meta.env.VITE_API_CLASSIFICATION_PROFILES_UPDATE || "/api/classification-profiles/external/update",
      DELETE: import.meta.env.VITE_API_CLASSIFICATION_PROFILES_DELETE || "/api/classification-profiles/external/delete",
      EXISTS: import.meta.env.VITE_API_CLASSIFICATION_PROFILES_EXISTS || "/api/classification-profiles/external/exists",
      GET_CONFIG: import.meta.env.VITE_API_CLASSIFICATION_PROFILES_GET_CONFIG || "/api/classification-profiles/external/getconfig"
    },
    CLASSIFICATION: {
      // Backend-owned strategy list — the UI hard-codes no strategy.
      STRATEGY_CATALOG: import.meta.env.VITE_API_CLASSIFICATION_CATALOG || "/api/classification/strategy-catalog",
      // Runtime test (store-only) on an inline sample.
      RUNTIME_CLASSIFY: import.meta.env.VITE_API_CLASSIFICATION_RUNTIME || "/api/classification/runtime-classify",
      // Base prefix only — the task id is appended. The proxy re-spells this onto
      // the backend's `runtime_status` (underscore).
      RUNTIME_STATUS: import.meta.env.VITE_API_CLASSIFICATION_RUNTIME_STATUS || "/api/classification/runtime-status"
    },
    PARSER: {
      RUNTIME_PARSE: import.meta.env.VITE_API_PARSER_RUNTIME_PARSE || "/api/parser/runtime-parse",
      RUNTIME_STATUS: import.meta.env.VITE_API_PARSER_RUNTIME_STATUS || "/api/parser/runtime-status"
    },
    TEXTPROCESSING: {
      // Use local proxy endpoints (mirror parser setup) to avoid CORS and unify formatting
      RUNTIME_TEXTPROCESS: import.meta.env.VITE_API_TEXTPROCESSING_RUNTIME || "/api/textprocessing/runtime-textprocess",
      RUNTIME_STATUS: import.meta.env.VITE_API_TEXTPROCESSING_RUNTIME_STATUS || "/api/textprocessing/status"
    },
    TEMPLATE: {
      SAVE: import.meta.env.VITE_API_TEMPLATE_SAVE || "/api/template/save",
      CHECK: import.meta.env.VITE_API_TEMPLATE_CHECK || "/api/template/check",
      LIST: import.meta.env.VITE_API_TEMPLATE_LIST || "/api/template/external/list",
      UPDATE: import.meta.env.VITE_API_TEMPLATE_UPDATE || "/api/template/update",
      DELETE: import.meta.env.VITE_API_TEMPLATE_DELETE || "/api/template/external/delete",
      GET_CONFIG: import.meta.env.VITE_API_TEMPLATE_GET_CONFIG || "/api/template/external/getconfig",
      VERSIONS: import.meta.env.VITE_API_TEMPLATE_VERSIONS || "/api/template/external/versions",
      FETCH_NAME: import.meta.env.VITE_API_TEMPLATE_FETCH_NAME || "/api/template/external/fetch-name",
      BUILD_PIPELINE: import.meta.env.VITE_API_TEMPLATE_BUILD_PIPELINE || "/api/template/build-pipeline"
    }
    ,
    CHUNKING_RUNTIME: {
      // Use local proxy endpoints to avoid CORS and keep consistency with other runtime APIs
      RUNTIME_CHUNK: import.meta.env.VITE_API_CHUNKING_RUNTIME || "/api/chunking/runtime-chunk",
      RUNTIME_CHUNK_JSON: import.meta.env.VITE_API_CHUNKING_RUNTIME_JSON || "/api/chunking/runtime-chunk-json",
      STATUS: import.meta.env.VITE_API_CHUNKING_STATUS || "/api/chunking/status"
    },
    PIPELINE: {
      ACTIVE_LIST: import.meta.env.VITE_API_PIPELINE_ACTIVE_LIST || "/api/pipeline/external/active-list",
      INACTIVE_LIST: import.meta.env.VITE_API_PIPELINE_INACTIVE_LIST || "/api/pipeline/external/inactive-list",
      ARCHIVED_LIST: import.meta.env.VITE_API_PIPELINE_ARCHIVED_LIST || "/api/pipeline/external/archived-list",
      DEPLOY: import.meta.env.VITE_API_PIPELINE_DEPLOY || "/api/pipeline/external/deploy-pipeline", 
      DELETE: import.meta.env.VITE_API_PIPELINE_DELETE || "/api/pipeline/external/remove-pipeline",
      MANUAL_RUN: import.meta.env.VITE_API_PIPELINE_MANUAL_RUN || "/api/pipeline/external/manual-run-pipeline",
      PAUSE: import.meta.env.VITE_API_PIPELINE_PAUSE || "/api/pipeline/external/pause-pipeline",
      CHECK_NAME: import.meta.env.VITE_API_PIPELINE_CHECK_NAME || "/api/pipeline/check-name",
      DOCUMENT_DETAILS: import.meta.env.VITE_API_PIPELINE_DOCUMENT_DETAILS || "/api/pipeline/document-details",
      CLEAR_JOB: import.meta.env.VITE_API_PIPELINE_CLEAR_JOB || "/api/pipeline/clearjob",
      RETRIGGER_STEP: import.meta.env.VITE_API_PIPELINE_RETRIGGER_STEP || "/api/workflow/retrigger-step",
      STAGES: import.meta.env.VITE_API_PIPELINE_STAGES || "/api/pipeline/external",
      TRIGGER_GRANTS: {
        LIST: import.meta.env.VITE_API_PIPELINE_TRIGGER_GRANTS_LIST || "/api/pipeline/trigger-grants",
        ELIGIBLE: import.meta.env.VITE_API_PIPELINE_TRIGGER_GRANTS_ELIGIBLE || "/api/pipeline/trigger-grants/eligible",
        GRANT: import.meta.env.VITE_API_PIPELINE_TRIGGER_GRANTS_GRANT || "/api/pipeline/trigger-grants",
        REVOKE: import.meta.env.VITE_API_PIPELINE_TRIGGER_GRANTS_REVOKE || "/api/pipeline/trigger-grants"
      }
    },
    JOBS: {
      GET: import.meta.env.VITE_API_JOBS_GET || "/api/jobs/external/getjobs",
      GET_ARCHIVED: import.meta.env.VITE_API_JOBS_GET_ARCHIVED || "/api/jobs/external/get-archived-jobs",
      DOCUMENT_DETAILS: import.meta.env.VITE_API_JOBS_DOCUMENT_DETAILS || "/api/jobs/document-details",
      TASK_DETAILS: import.meta.env.VITE_API_JOBS_TASK_DETAILS || "/api/jobs/task-details",
      DELETE_JOB: import.meta.env.VITE_API_JOBS_DELETE_JOB || "/api/jobs/external/deletejob",
      RESUME_PACKAGE: import.meta.env.VITE_API_JOBS_RESUME_PACKAGE || "/api/jobs/external/resume-package",
      // Per-step retrigger (deployed: POST /jobs/retrigger-entity-step and /jobs/retrigger-step).
      // The task-details response hands back a `retrigger` descriptor naming which to use.
      RETRIGGER_ENTITY_STEP: import.meta.env.VITE_API_JOBS_RETRIGGER_ENTITY_STEP || "/api/jobs/external/retrigger-entity-step",
      RETRIGGER_STEP: import.meta.env.VITE_API_JOBS_RETRIGGER_STEP || "/api/jobs/external/retrigger-step",
      PACKAGE_EVENTS: import.meta.env.VITE_API_JOBS_PACKAGE_EVENTS || "/api/jobs/external/package-events",
      // Per-document step-level trace (deployed: GET /jobs/document-trace/{dag_id}/{run_id}/{folder_id}).
      // Primary source for Level 3 stage detail (request/response per step). Base prefix only.
      DOCUMENT_TRACE: import.meta.env.VITE_API_JOBS_DOCUMENT_TRACE || "/api/jobs/external/document-trace",
      // Package Inspector artifacts (deployed: GET /jobs/{job_id}/package/{package_id}/step/{step_name}/artifacts and /artifact)
      // Base prefix only — the per-step path segments are appended by the caller.
      ARTIFACTS_BASE: import.meta.env.VITE_API_JOBS_ARTIFACTS_BASE || "/api/jobs/external"
    },
    QDRANT: {
      GET_COLLECTIONS: import.meta.env.VITE_API_QDRANT_COLLECTIONS || "/api/export/qdrant/get-collections"
    },
    SEARCH_API: {
      GET_CONFIG: import.meta.env.VITE_API_SEARCH_GET_CONFIG || "/api/search-api/getconfig",
      LIST: import.meta.env.VITE_API_SEARCH_LIST || "/api/search-api/list",
      GENERATE: import.meta.env.VITE_API_SEARCH_GENERATE || "/api/search-api/generate",
      DELETE: import.meta.env.VITE_API_SEARCH_DELETE || "/api/search-api/delete",
      LOGS: import.meta.env.VITE_API_SEARCH_LOGS || "/api/search-api/logs",
      EVALUATIONMETRICS: import.meta.env.VITE_API_SEARCH_EVALUATIONMETRICS || "/api/search-api/evaluationmetrics",
      EVALUATIONMETRICS_NEW: import.meta.env.VITE_API_SEARCH_EVALUATIONMETRICS_NEW || "/api/search-api/evaluationmetrics-new",
      RETRIEVE_FILE: import.meta.env.VITE_API_SEARCH_RETRIEVE_FILE || "/api/search-api/retrievefile",
      EXPORT: import.meta.env.VITE_API_SEARCH_EXPORT || "/api/search-api",
      CONSUMER_GRANTS: {
        ELIGIBLE: import.meta.env.VITE_API_SEARCH_CONSUMER_GRANTS_ELIGIBLE || "/api/search-api/consumer-grants/eligible",
        GRANT: import.meta.env.VITE_API_SEARCH_CONSUMER_GRANTS_GRANT || "/api/search-api/consumer-grants",
        REVOKE: import.meta.env.VITE_API_SEARCH_CONSUMER_GRANTS_REVOKE || "/api/search-api/consumer-grants",
      },
      EXPORTED_PIPELINES: import.meta.env.VITE_API_SEARCH_EXPORTED_PIPELINES || "/api/search-api/exported-pipelines",
      PIPELINE_SCOPE_FIELDS: "/api/search-api/pipeline-scope-fields",
      // THE form definition for the headless Create/Edit page. Takes ?pipeline_name=…
      // and carries sections, fields, controls, options, bounds and scope_fields.
      FORM_SCHEMA: import.meta.env.VITE_API_SEARCH_FORM_SCHEMA || "/api/search-api/form-schema",
      // Dry-run validation — same field-keyed 422 body as create, plus live name availability.
      VALIDATE: import.meta.env.VITE_API_SEARCH_VALIDATE || "/api/search-api/validate",
      // Previously hardcoded as string literals inside the create form.
      CREATE: import.meta.env.VITE_API_SEARCH_CREATE || "/api/search-api/create",
      UPDATE: import.meta.env.VITE_API_SEARCH_UPDATE || "/api/search-api/update"
    },
    METRICS: {
      API_BI: import.meta.env.VITE_API_METRICS_BI || "/api/dashboard/metrics/api-bi",
      DOCUMENT_VECTORIZED: import.meta.env.VITE_API_METRICS_DOCUMENT_VECTORIZED || "/api/dashboard/metrics/documentvectorized",
      EVALUATION_METRICS: import.meta.env.VITE_API_EVALUATION_METRICS || "/api/search-api/evaluationmetrics"
    },
    RTG: {
      LIST_APPS: import.meta.env.VITE_API_RTG_LIST_APPS || "/api/rtg/apps",
      REGISTER_APP: import.meta.env.VITE_API_RTG_REGISTER_APP || "/api/rtg/apps",
      DELETE_APP: import.meta.env.VITE_API_RTG_DELETE_APP || "/api/rtg/apps",
      CREATE_SESSION: import.meta.env.VITE_API_RTG_CREATE_SESSION || "/api/rtg/session/create",
      SESSION_QA: import.meta.env.VITE_API_RTG_SESSION_QA || "/api/rtg/session",
      DESTROY_SESSION: import.meta.env.VITE_API_RTG_DESTROY_SESSION || "/api/rtg/session",
      GET_METRICS: import.meta.env.VITE_API_RTG_METRICS || "/api/rtg/metrics",
      GET_TRACES: import.meta.env.VITE_API_RTG_TRACES || "/api/rtg/traces",
      GET_SESSION_TRACE: import.meta.env.VITE_API_RTG_SESSION_TRACE || "/api/rtg/traces",
      GET_SESSION_CHUNKS: import.meta.env.VITE_API_RTG_SESSION_CHUNKS || "/api/rtg/session",
      ADMIN_DASHBOARD: import.meta.env.VITE_API_RTG_ADMIN || "/api/rtg/admin"
    },
    SYSTEM: {
      HEALTH: import.meta.env.VITE_API_SYSTEM_HEALTH || "/api/system/health",
      WORKERS_DETAILED: import.meta.env.VITE_API_SYSTEM_WORKERS_DETAILED || "/api/system/health/workers/detailed"
    },
    RBAC: {
      CREATE_CONNECTION_PROFILE: import.meta.env.VITE_API_RBAC_CREATE_CONNECTION_PROFILE || "/api/rbac/createConnectionProfile",
      LIST_CONNECTION_PROFILES: import.meta.env.VITE_API_RBAC_LIST_CONNECTION_PROFILES || "/api/rbac/listConnectionProfiles",
      UPDATE_CONNECTION_PROFILE: import.meta.env.VITE_API_RBAC_UPDATE_CONNECTION_PROFILE || "/api/rbac/updateConnectionProfile",
      DELETE_CONNECTION_PROFILE: import.meta.env.VITE_API_RBAC_DELETE_CONNECTION_PROFILE || "/api/rbac/deleteConnectionProfile",
      CAPABILITY: import.meta.env.VITE_API_RBAC_CAPABILITY || "/api/rbac/connectionCapabilities",
      CONNECTION_TYPES: import.meta.env.VITE_API_RBAC_CONNECTION_TYPES || "/api/rbac/connectionTypes",
      VALIDATE_PATH: import.meta.env.VITE_API_RBAC_VALIDATE_PATH || "/rbac/authorize/path",
      CONNECTION_PROFILE_MODELS: import.meta.env.VITE_API_RBAC_CONNECTION_PROFILE_MODELS || "/api/rbac/connection-profiles",
      CONSENT_NOTICE: import.meta.env.VITE_API_RBAC_CONSENT_NOTICE || "/api/rbac/consent-notice"
    },
    TEST_FILES: {
      UPLOAD: import.meta.env.VITE_API_TEST_FILES_UPLOAD || "/test-files/upload",
      LIST: import.meta.env.VITE_API_TEST_FILES_LIST || "/test-files/listfiles",
      THUMBNAIL: import.meta.env.VITE_API_TEST_FILES_THUMBNAIL || "/test-files",
      VIEW: import.meta.env.VITE_API_TEST_FILES_VIEW || "/test-files/view",
      DELETE: import.meta.env.VITE_API_TEST_FILES_DELETE || "/test-files",
      LIST_DATASETS: import.meta.env.VITE_API_TEST_FILES_LIST_DATASETS || "/test-files/listdatasets",
      PROFILE_FILES: import.meta.env.VITE_API_TEST_FILES_PROFILE_FILES || "/test-files/profile/files"
    },
    EVALUATION: {
      LIST_DATASETS: import.meta.env.VITE_API_EVALUATION_LIST_DATASETS || "/evaluation/datasets/list",
      CREATE_DATASET: import.meta.env.VITE_API_EVALUATION_CREATE_DATASET || "/evaluation/dataset/create",
      DELETE_DATASET: import.meta.env.VITE_API_EVALUATION_DELETE_DATASET || "/evaluation/dataset/delete",
      LIST_FILES: import.meta.env.VITE_API_EVALUATION_LIST_FILES || "/evaluation/dataset/files/list",
      UPLOAD: import.meta.env.VITE_API_EVALUATION_UPLOAD || "/evaluation/dataset/file/upload",
      READ_FILE: import.meta.env.VITE_API_EVALUATION_READ_FILE || "/evaluation/dataset/file/read",
      DELETE_FILE: import.meta.env.VITE_API_EVALUATION_DELETE_FILE || "/evaluation/dataset/file/delete",
      PROFILE_FILES_LIST: import.meta.env.VITE_API_EVALUATION_PROFILE_FILES_LIST || "/evaluation/profile/files/list",
      PROFILE_FILE_DATA: import.meta.env.VITE_API_EVALUATION_PROFILE_FILE_DATA || "/evaluation/profile/file/data",
      PROFILE_PARSER_FILE_OUTPUT_SAVE: import.meta.env.VITE_API_EVALUATION_PROFILE_PARSER_FILE_OUTPUT_SAVE || "/evaluation/profile/parser/file/output/save",
      PROFILE_TEXTPROCESSING_FILE_OUTPUT_SAVE: import.meta.env.VITE_API_EVALUATION_PROFILE_TEXTPROCESSING_FILE_OUTPUT_SAVE || "/evaluation/profile/textprocessing/file/output/save",
      SAVE_CHUNKING_OUTPUT: import.meta.env.VITE_API_EVALUATION_SAVE_CHUNKING_OUTPUT || "/evaluation/profile/chunking/file/output/save"
    },
    WORKFLOW: {
      NODE_TYPES: "/api/workflow/node-types",
      VALIDATE_GRAPH: "/api/workflow/validate-graph",
      SAVE_DESIGN: "/api/workflow/save-design",
      DESIGNS: "/api/workflow/designs",
      DESIGN: "/api/workflow/design",
      BUILD: "/api/workflow/build",
      RUNS: "/api/workflow/runs",
      RUN_DETAIL: "/api/workflow/run-detail",
      RETRIGGER_STEP: "/api/workflow/retrigger-step"
    }
  }
};

// Helper function to build full URL
export const buildApiUrl = (endpoint: string): string => {
  let url;
  
  // If endpoint already includes http/https, return as is
  if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
    url = endpoint;
    console.log(`🔗 Using direct URL: ${url}`);
  } else {
    url = `${API_CONFIG.BASE_URL}${endpoint}`;
    console.log(`🔗 Built API URL: ${url} (base: ${API_CONFIG.BASE_URL}, endpoint: ${endpoint})`);
  }
  
  return url;
};

// Helper function to handle API responses
//
// On failure this NEVER discards the response body. The backend's headless
// profile contract answers validation failures with HTTP 422 and a
// field-addressed body (`{status, errors:[{field, code, message}]}`); callers
// need those entries to attach each message to the input that caused it.
// The thrown `ProfileValidationError` extends `Error`, so existing callers that
// only read `.message` keep working — they now show the backend's own wording
// instead of a generic status line.
export const handleApiResponse = async (response: Response) => {
  if (!response.ok) {
    // Read the body once, defensively: a failed response may carry JSON, plain
    // text, or nothing at all, and must never make the error handler itself throw.
    let body: unknown = null;
    let rawText = "";
    try {
      rawText = await response.text();
      if (rawText) {
        try {
          body = JSON.parse(rawText);
        } catch {
          body = rawText;
        }
      }
    } catch {
      body = null;
    }

    traceHttp({
      method: "(response)",
      url: response.url,
      status: response.status,
      ok: false,
      response: body,
    });

    const fieldErrors = parseFieldErrors(body);
    const statusLine = `API Error: ${response.status} ${response.statusText}`;
    const message =
      fieldErrors.length === 1
        ? fieldErrors[0].message
        : fieldErrors.length > 1
          ? `${fieldErrors.length} fields need attention.`
          : typeof body === "string" && body.trim()
            ? body.trim()
            : statusLine;

    throw new ProfileValidationError(message, response.status, fieldErrors, body ?? rawText);
  }

  const contentType = response.headers.get("content-type");
  const payload =
    contentType && contentType.includes("application/json")
      ? await response.json()
      : await response.text();

  // Every successful call routed through this helper is traced with its raw
  // response object, so a wrong value on a page can be checked against the
  // untouched payload. Filter the console on `[Headless][http]`.
  traceHttp({
    method: "(response)",
    url: response.url,
    status: response.status,
    ok: true,
    response: payload,
  });

  return payload;
};