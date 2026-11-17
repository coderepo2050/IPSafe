// Workflow Designer TypeScript Types
// Based on FRONTEND_WORKFLOW_API_GUIDE.md data models

export interface WorkflowPort {
  name: string;
  contract_key?: string;
  contract_version?: number;
  accepts_subtypes?: boolean;
  ref_types?: string[];
  label?: string;
  required: boolean;
}

// ─── When Clause (PR5 conditional visibility) ──────────────────
export interface WhenClause {
  field: string;
  op: 'exists' | 'absent' | 'eq' | 'neq' | 'in';
  value?: string | number | string[];
}

// ─── Config Field Type System ──────────────────────────────────
export type ConfigFieldType =
  | 'string'
  | 'text'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'select'
  | 'json'
  | 'array'
  | 'code'
  | 'template_select'
  | 'variable_map'
  | 'variable_ref'
  | 'connection_profile_picker'
  | 'model_picker'
  | 'extraction_profile_picker'
  // ─── Control-node specialized widgets (API-driven) ───────────
  | 'switch_cases_editor'
  | 'switch_on_picker'
  | 'merge_keys_picker';

// ─── Grouped select option (API-driven) ───────────────────────
export interface ConfigOptionGroup {
  group: string;
  options: { label: string; value: unknown; description?: string }[];
}

// ─── Config Field Spec (API-driven, no hardcoding) ─────────────
export interface ConfigFieldSpec {
  type: ConfigFieldType;
  label?: string;
  description?: string;
  placeholder?: string;
  /** Backend may send boolean or the strings 'always' | 'optional' */
  required?: boolean | 'always' | 'optional';
  required_always?: boolean;
  default?: unknown;
  hidden?: boolean;
  locked?: boolean;
  /** Field tab placement: 'general' | 'config' (default 'config') */
  tab?: string;
  /** Field grouping within a tab */
  group?: string;
  expression_allowed?: boolean;
  expression_type?: 'simple' | 'complex';
  options?: { label: string; value: unknown }[] | string[];
  /** Grouped select options (e.g. merge_strategy) */
  option_groups?: ConfigOptionGroup[];
  category?: 'llm' | 'chunk_store' | 'extraction' | 'source' | 'sink';
  when?: WhenClause;
  min?: number;
  max?: number;
  pattern?: string;
}

// ─── Capability Schema (Phase 4 — for Input/Output tabs) ───────
export type CapabilityFieldType =
  | 'string' | 'number' | 'integer' | 'boolean'
  | 'object' | 'array' | 'any'
  | 'artifact_handle'
  | 'float' | 'date' | 'json';

export interface ArtifactHandleSpec {
  artifact_type: string;
  state?: string;
  required?: 'always' | 'optional';
  always_present?: boolean;
  description?: string;
  /** NEW: Handle multiple artifacts in a single binding */
  batch_capable?: boolean;
  /** NEW: Per-dimension output keys */
  dimensions?: string[];
  /** NEW: PR5 conditional artifact */
  when?: WhenClause;
}

export interface AdapterSpec {
  name: string;
  description?: string;
  read_config: ConfigFieldSpec[];
}

export interface CapabilitySchemaField {
  type: CapabilityFieldType;
  required?: 'always' | 'optional';
  required_always?: boolean;
  always_present?: boolean;
  description?: string;
  default?: unknown;
  implicit?: boolean;
  queue_routing?: boolean;
  /** NEW: PR5 conditional field */
  when?: WhenClause;
}

export interface CapabilitySchema {
  worker: string;
  version?: string;
  input_fields: Record<string, CapabilitySchemaField>;
  output_fields: Record<string, CapabilitySchemaField>;
  artifact_inputs?: Record<string, ArtifactHandleSpec>;
  artifact_outputs?: Record<string, ArtifactHandleSpec>;
  /** NEW: Per-dimension output field templates */
  output_field_templates?: Record<string, CapabilitySchemaField>;
  /** NEW: Per-folder state fields */
  state_per_folder_fields?: Record<string, CapabilitySchemaField>;
  /** NEW: Adapter specs for source-shape selection */
  adapters?: AdapterSpec[];
  /** NEW: PR5 conditional capability */
  when?: WhenClause;
}

export interface NodeTypeInfo {
  type_key: string;
  display_name: string;
  category: string;
  description?: string;
  icon?: string;
  input_ports: WorkflowPort[];
  output_ports: WorkflowPort[];
  config_schema: Record<string, ConfigFieldSpec | any>;
  profile_type?: string;
  capability_type?: string;
  /** Node semantic type - drives control vs worker behavior */
  node_semantic?: 'worker' | 'noop' | 'passthrough' | 'split' | 'merge' | 'decision' | 'switch' | 'approval';
  requires_connection_profile?: boolean;
  connection_type?: string;
  /** NEW: profile category filter for connection_profile_picker */
  connection_profile_type?: 'source' | 'sink' | 'shared';
  /** NEW: Dimension/nested queue support */
  supports_nested_queues?: boolean;
  supports_fan_out: boolean;
  supports_fan_in: boolean;
  default_timeout_seconds: number;
  default_max_retries: number;
  default_retry_delay_seconds: number;
  deprecated?: boolean;
  /** NEW: Lifecycle status — 'retired' nodes must be hidden from palette */
  status?: 'active' | 'deprecated' | 'retired';
  replacement_type_key?: string;
  version?: string | number;
  tags?: string[];
  /** Per-worker I/O schema for Input/Output tabs */
  capability_schema?: CapabilitySchema;
  capability_schemas_by_queue?: Record<string, CapabilitySchema>;
  /** Dynamic tabs configuration - drives the inspector tab plan (e.g., ['general','config','input','output']) */
  tabs?: string[];
  /** Run view schema for the Run tab during Quick Run */
  run_view_schema?: Record<string, any>;
}

export interface NodeTypesResponse {
  node_types: NodeTypeInfo[];
  count: number;
}

// ─── Decision Node Condition Model (matches prototype) ─────────
export type ConditionOperator =
  | '==' | '!=' | '>' | '<' | '>=' | '<='
  | 'contains' | 'not_contains' | 'starts_with' | 'ends_with'
  | 'is_empty' | 'is_not_empty' | 'in' | 'not_in';

export interface ConditionClause {
  /** Pipeline variable name being evaluated */
  variable: string;
  operator: ConditionOperator;
  /** Literal value to compare against (string/number/boolean) */
  value?: string | number | boolean;
  /** Alternatively, compare against another variable's value */
  value_variable?: string;
}

export interface NodeCondition {
  logic: 'and' | 'or';
  conditions: ConditionClause[];
  /** Nested condition groups for compound logic */
  groups?: NodeCondition[];
}

export interface WorkflowNodeInstance {
  id: string;
  type_key: string;
  step_name: string;
  position?: { x: number; y: number };
  profile_id?: number;
  profile_name?: string;
  connection_profile_name?: string;
  config?: Record<string, any>;
  /** Inline configuration values (non-bound inputs) */
  inline_config?: Record<string, any>;
  /** Decision node if/else condition (recursive group) */
  condition?: NodeCondition;
  /** Variable bindings for input/output wiring */
  bindings?: VariableBinding[];
  timeout_seconds: number;
  poll_interval_seconds: number;
  max_retries: number;
  retry_delay_seconds: number;
  [key: string]: any;
}

export interface WorkflowEdge {
  id?: string;
  source: string;
  target: string;
  source_port: string;
  target_port: string;
  priority?: number;
  is_default?: boolean;
  /** Branch label for Decision/Switch source nodes (e.g., 'True'/'False' or case port name) */
  branch?: string;
}

// Variable Binding for Input/Output wiring (matches prototype)
export interface VariableBinding {
  variable: string;
  slot: string;
  direction: 'in' | 'out';
  /** When true and direction="in", orchestrator fails the step if value is null at dispatch */
  instance_required?: boolean;
  /** When true and direction="in", step is skipped (not failed) when the artifact binding resolves to null */
  skip_if_null?: boolean;
}

export interface WorkflowGraph {
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
}

export interface ValidationIssue {
  node_id: string | null;
  edge_id: string | null;
  severity: 'error' | 'warning';
  message: string;
  rule_key?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

export interface SaveDesignRequest {
  template_name: string;
  description?: string;
  template_type?: string;
  graph: WorkflowGraph & {
    max_active_runs?: number;
    variables?: Array<{
      name: string;
      type: string;
      default_value?: string;
      description?: string;
      required?: boolean;
      allowed_values?: string[];
      is_system?: boolean;
    }>;
  };
}

export interface SaveDesignResponse {
  status: string;
  id: number;
  version: string;
}

export interface WorkflowDesign {
  id: number;
  template_name: string;
  template_type: string;
  description: string;
  version: string;
  is_active: boolean;
  created_datetime: string;
  graph_json: WorkflowGraph;
  design_schema_version?: number;
  is_graph_workflow?: boolean;
  created_at?: string;
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

export interface BuildRequest {
  workflow_name: string;
  description?: string;
  graph: WorkflowGraph;
  schedule: number | string;
  start_date_time: string;
  end_date_time?: string;
}

export interface BuildResponse {
  status: 'success' | 'validation_failed';
  build_id: number | null;
  pipeline_name: string | null;
  pipeline_design_id: number | null;
  deployment_version: number | null;
  airflow_dag_id: string | null;
  message: string | null;
}

export interface RunInfo {
  run_id: string;
  dag_id: string;
  state: string | null;
  start_date: string;
  end_date: string | null;
}

export interface RunsResponse {
  runs: RunInfo[];
  count: number;
}

export interface StepDetail {
  step_name: string;
  node_type: string;
  status: 'not_started' | 'submitted' | 'in_progress' | 'success' | 'failed' | 'skipped';
  attempt_number: number;
  max_retries: number;
  started_at: string | null;
  completed_at: string | null;
  task_ids: string[] | null;
  dispatch_payload: Record<string, any> | null;
}

export interface RunDetailResponse {
  dag_id: string;
  run_id: string;
  steps: StepDetail[];
}

export interface RetriggerRequest {
  dag_id: string;
  run_id: string;
  step_name: string;
  config_overrides?: Record<string, any>;
  reason?: string;
}

export interface RetriggerResponse {
  status: string;
  task_id: string | null;
  task_ids: string[] | null;
  attempt_number: number;
  message: string;
}

// Icon mapping for node types
export const NODE_TYPE_ICONS: Record<string, string> = {
  ingest: 'Download',
  parser: 'FileText',
  textprocessing: 'RefreshCw',
  chunking: 'Scissors',
  vectorize: 'Brain',
  export: 'Upload',
};

// Category display names
export const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
  Input: 'Input / Output',
  Processing: 'Processing',
  Output: 'Input / Output',
};

// Color mapping for node categories
export const CATEGORY_COLORS: Record<string, string> = {
  Input: '#4A90D9',
  Processing: '#F5A623',
  Output: '#7ED321',
};

// Status colors for step monitoring
export const STEP_STATUS_COLORS: Record<string, string> = {
  not_started: '#9CA3AF',
  submitted: '#3B82F6',
  in_progress: '#3B82F6',
  success: '#10B981',
  failed: '#EF4444',
  skipped: '#9CA3AF',
};
