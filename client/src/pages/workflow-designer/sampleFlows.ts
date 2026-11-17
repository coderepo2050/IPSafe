import type { WorkflowNodeInstance, WorkflowEdge } from './types';

interface SampleFlow {
  key: string;
  label: string;
  name: string;
  description: string;
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
}

const makeNode = (
  id: string,
  type_key: string,
  step_name: string,
  x: number,
  y: number,
  extra: Partial<WorkflowNodeInstance> = {},
): WorkflowNodeInstance => ({
  id,
  type_key,
  step_name,
  position: { x, y },
  timeout_seconds: 3600,
  poll_interval_seconds: 10,
  max_retries: 0,
  retry_delay_seconds: 30,
  ...extra,
});

const edge = (id: string, source: string, target: string, sp = 'out', tp = 'in'): WorkflowEdge => ({
  id, source, target, source_port: sp, target_port: tp,
});

// ═══════════════════════════════════════════════════════════════════════
// 1. 6-Step Ingest Pipeline
// ═══════════════════════════════════════════════════════════════════════
const sixStepFlow: SampleFlow = {
  key: 'six',
  label: '6-Step Ingest Pipeline',
  name: 'sample_ingest_pipeline',
  description: '6-step document ingest pipeline (sample)',
  nodes: [
    makeNode('n1', 'ingest', 'folder_import', 40, 120, { profile_id: 40 }),
    makeNode('n2', 'parser', 'tesseract_parser', 300, 120, { profile_id: 31 }),
    makeNode('n3', 'textprocessing', 'basic_cleanup', 560, 120, { profile_id: 37 }),
    makeNode('n4', 'chunking', 'semantic_chunking', 820, 120, { profile_id: 33 }),
    makeNode('n5', 'vectorize', 'ollama_embedding', 1080, 120, { profile_id: 108 }),
    makeNode('n6', 'export', 'qdrant_export', 1340, 120, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5'), edge('e5', 'n5', 'n6'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 2. Advanced with Decision
// ═══════════════════════════════════════════════════════════════════════
const advancedFlow: SampleFlow = {
  key: 'advanced',
  label: 'Advanced with Decision',
  name: 'advanced_decision_pipeline',
  description: 'Pipeline with decision gate, merge, and LLM invoke',
  nodes: [
    makeNode('n1', 'ingest', 'folder_import', 40, 200, { profile_id: 40 }),
    makeNode('n2', 'parser', 'tesseract_parser', 300, 200, { profile_id: 31 }),
    makeNode('n3', 'classification', 'classify_doc_type', 560, 200, { profile_id: 50 }),
    makeNode('n4', 'decision', 'quality_gate', 820, 200),
    makeNode('n5', 'textprocessing', 'basic_cleanup', 1100, 80, { profile_id: 37 }),
    makeNode('n6', 'llm_invoke', 'summarize_doc', 1100, 340),
    makeNode('n7', 'merge', 'join_branches', 1380, 200),
    makeNode('n8', 'chunking', 'semantic_chunking', 1640, 200, { profile_id: 33 }),
    makeNode('n9', 'vectorize', 'ollama_embedding', 1900, 200, { profile_id: 108 }),
    makeNode('n10', 'export', 'qdrant_export', 2160, 200, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5', 'true', 'in'), edge('e5', 'n4', 'n6', 'false', 'in'),
    edge('e6', 'n5', 'n7'), edge('e7', 'n6', 'n7'),
    edge('e8', 'n7', 'n8'), edge('e9', 'n8', 'n9'), edge('e10', 'n9', 'n10'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 3. Intelligent Document Processing (IDP)
// ═══════════════════════════════════════════════════════════════════════
const idpFlow: SampleFlow = {
  key: 'idp',
  label: 'Intelligent Document Processing',
  name: 'idp_pipeline',
  description: 'IDP: classify, extract, summarise, notify',
  nodes: [
    makeNode('n1', 'ingest', 'doc_import', 40, 200, { profile_id: 40 }),
    makeNode('n2', 'parser', 'ocr_parse', 280, 200, { profile_id: 31 }),
    makeNode('n3', 'classification', 'classify_doc', 520, 200, { profile_id: 50 }),
    makeNode('n4', 'decision', 'confidence_gate', 780, 200),
    makeNode('n5', 'textprocessing', 'text_cleanup', 1060, 80, { profile_id: 37 }),
    makeNode('n6', 'extraction', 'extract_entities', 1300, 80, { profile_id: 60 }),
    makeNode('n7', 'prompt_template', 'summary_prompt', 1540, 80),
    makeNode('n8', 'llm_invoke', 'generate_summary', 1780, 80),
    makeNode('n9', 'notification', 'email_report', 2020, 80),
    makeNode('n10', 'noop', 'skip_low_conf', 1060, 340),
    makeNode('n11', 'merge', 'join_branches', 2260, 200),
    makeNode('n12', 'export', 'save_results', 2500, 200, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5', 'true', 'in'), edge('e5', 'n4', 'n10', 'false', 'in'),
    edge('e6', 'n5', 'n6'), edge('e7', 'n6', 'n7'), edge('e8', 'n7', 'n8'),
    edge('e9', 'n8', 'n9'), edge('e10', 'n9', 'n11'), edge('e11', 'n10', 'n11'),
    edge('e12', 'n11', 'n12'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 4. API Data Enrichment
// ═══════════════════════════════════════════════════════════════════════
const enrichmentFlow: SampleFlow = {
  key: 'enrichment',
  label: 'API Data Enrichment',
  name: 'data_enrichment_pipeline',
  description: 'HTTP, filter, split, transform, MCP, merge, aggregate',
  nodes: [
    makeNode('n1', 'http_request', 'fetch_data', 40, 200),
    makeNode('n2', 'filter', 'quality_filter', 320, 200),
    makeNode('n3', 'split', 'parallel_enrich', 600, 200),
    makeNode('n4', 'data_transform', 'reshape_data', 880, 60),
    makeNode('n5', 'custom_script', 'enrich_script', 880, 200),
    makeNode('n6', 'mcp_client', 'mcp_enrich', 880, 340),
    makeNode('n7', 'merge', 'collect_results', 1180, 200),
    makeNode('n8', 'aggregator', 'build_summary', 1460, 200),
    makeNode('n9', 'notification', 'slack_notify', 1740, 200),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'),
    edge('e3', 'n3', 'n4'), edge('e4', 'n3', 'n5'), edge('e5', 'n3', 'n6'),
    edge('e6', 'n4', 'n7'), edge('e7', 'n5', 'n7'), edge('e8', 'n6', 'n7'),
    edge('e9', 'n7', 'n8'), edge('e10', 'n8', 'n9'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 5. RAG with Quality Gate
// ═══════════════════════════════════════════════════════════════════════
const ragFlow: SampleFlow = {
  key: 'rag',
  label: 'RAG with Quality Gate',
  name: 'rag_quality_pipeline',
  description: 'RAG: ingest, parse, extract, LLM quality gate, embed, export',
  nodes: [
    makeNode('n1', 'ingest', 'load_docs', 40, 200, { profile_id: 40 }),
    makeNode('n2', 'parser', 'parse_docs', 280, 200, { profile_id: 31 }),
    makeNode('n3', 'textprocessing', 'normalize_text', 520, 200, { profile_id: 37 }),
    makeNode('n4', 'extraction', 'extract_entities', 760, 200, { profile_id: 60 }),
    makeNode('n5', 'passthrough', 'checkpoint', 1000, 200),
    makeNode('n6', 'decision', 'quality_gate', 1240, 200),
    makeNode('n7', 'chunking', 'semantic_chunks', 1520, 80, { profile_id: 33 }),
    makeNode('n8', 'vectorize', 'embed_chunks', 1760, 80, { profile_id: 108 }),
    makeNode('n9', 'export', 'qdrant_store', 2000, 80, { profile_id: 199 }),
    makeNode('n10', 'notification', 'reject_alert', 1520, 340),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5'), edge('e5', 'n5', 'n6'),
    edge('e6', 'n6', 'n7', 'true', 'in'), edge('e7', 'n6', 'n10', 'false', 'in'),
    edge('e8', 'n7', 'n8'), edge('e9', 'n8', 'n9'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 6. Multi-Model LLM Evaluation
// ═══════════════════════════════════════════════════════════════════════
const llmEvalFlow: SampleFlow = {
  key: 'llm_eval',
  label: 'Multi-Model LLM Evaluation',
  name: 'llm_eval_pipeline',
  description: 'Fan-out to 3 LLM models, merge, compare, report',
  nodes: [
    makeNode('n1', 'http_request', 'fetch_query', 40, 200),
    makeNode('n2', 'prompt_template', 'format_prompt', 320, 200),
    makeNode('n3', 'split', 'fan_out_models', 600, 200),
    makeNode('n4', 'llm_invoke', 'call_gpt4o', 880, 40),
    makeNode('n5', 'llm_invoke', 'call_claude', 880, 200),
    makeNode('n6', 'llm_invoke', 'call_llama3', 880, 360),
    makeNode('n7', 'merge', 'collect_responses', 1180, 200),
    makeNode('n8', 'custom_script', 'compare_models', 1460, 200),
    makeNode('n9', 'aggregator', 'response_stats', 1740, 200),
    makeNode('n10', 'data_transform', 'format_report', 2000, 200),
    makeNode('n11', 'notification', 'send_results', 2260, 200),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'),
    edge('e3', 'n3', 'n4'), edge('e4', 'n3', 'n5'), edge('e5', 'n3', 'n6'),
    edge('e6', 'n4', 'n7'), edge('e7', 'n5', 'n7'), edge('e8', 'n6', 'n7'),
    edge('e9', 'n7', 'n8'), edge('e10', 'n8', 'n9'),
    edge('e11', 'n9', 'n10'), edge('e12', 'n10', 'n11'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// Test A: Dual-Source Merge
// ═══════════════════════════════════════════════════════════════════════
const dualSourceFlow: SampleFlow = {
  key: 'test_dual_source',
  label: 'Dual-Source Merge',
  name: 'test_dual_source_merge',
  description: 'Two ingest sources fan-in at a merge before shared pipeline',
  nodes: [
    makeNode('n1', 'ingest', 'primary_import', 40, 80, { profile_id: 40 }),
    makeNode('n2', 'parser', 'primary_parser', 300, 80, { profile_id: 31 }),
    makeNode('n3', 'ingest', 'secondary_import', 40, 340, { profile_id: 41 }),
    makeNode('n4', 'parser', 'secondary_parser', 300, 340, { profile_id: 31 }),
    makeNode('n5', 'merge', 'join_sources', 600, 210),
    makeNode('n6', 'textprocessing', 'normalize_combined', 880, 210, { profile_id: 37 }),
    makeNode('n7', 'chunking', 'semantic_chunk', 1140, 210, { profile_id: 33 }),
    makeNode('n8', 'vectorize', 'embed_chunks', 1400, 210, { profile_id: 108 }),
    makeNode('n9', 'export', 'vector_export', 1660, 210, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n3', 'n4'),
    edge('e3', 'n2', 'n5'), edge('e4', 'n4', 'n5'),
    edge('e5', 'n5', 'n6'), edge('e6', 'n6', 'n7'),
    edge('e7', 'n7', 'n8'), edge('e8', 'n8', 'n9'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// Test B: Quality Gate (asymmetric decision)
// ═══════════════════════════════════════════════════════════════════════
const qualityGateFlow: SampleFlow = {
  key: 'test_quality_gate',
  label: 'Quality Gate (Decision)',
  name: 'test_quality_gate',
  description: 'Decision node with asymmetric branches (dead-end on false)',
  nodes: [
    makeNode('n1', 'ingest', 'folder_ingest', 40, 200, { profile_id: 40 }),
    makeNode('n2', 'parser', 'doc_parser', 300, 200, { profile_id: 31 }),
    makeNode('n3', 'textprocessing', 'text_cleanup', 560, 200, { profile_id: 37 }),
    makeNode('n4', 'decision', 'quality_gate', 840, 200),
    makeNode('n5', 'chunking', 'semantic_chunking', 1120, 80, { profile_id: 33 }),
    makeNode('n6', 'vectorize', 'embed_chunks', 1380, 80, { profile_id: 108 }),
    makeNode('n7', 'export', 'vector_db_export', 1640, 80, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5', 'true', 'in'),
    edge('e5', 'n5', 'n6'), edge('e6', 'n6', 'n7'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// Test C: Diamond — Parallel Chunking
// ═══════════════════════════════════════════════════════════════════════
const diamondFlow: SampleFlow = {
  key: 'test_diamond',
  label: 'Diamond — Parallel Chunking',
  name: 'test_diamond_chunking',
  description: 'Split to two chunking strategies, merge before embed',
  nodes: [
    makeNode('n1', 'ingest', 'doc_ingest', 40, 210, { profile_id: 40 }),
    makeNode('n2', 'parser', 'ocr_parser', 300, 210, { profile_id: 31 }),
    makeNode('n3', 'textprocessing', 'text_normalize', 560, 210, { profile_id: 37 }),
    makeNode('n4', 'split', 'chunking_fork', 820, 210),
    makeNode('n5', 'chunking', 'semantic_chunking', 1080, 80, { profile_id: 33 }),
    makeNode('n6', 'chunking', 'fixed_size_chunking', 1080, 340, { profile_id: 34 }),
    makeNode('n7', 'merge', 'join_chunks', 1360, 210),
    makeNode('n8', 'vectorize', 'embed_all_chunks', 1620, 210, { profile_id: 108 }),
    makeNode('n9', 'export', 'vector_store_export', 1880, 210, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5'), edge('e5', 'n4', 'n6'),
    edge('e6', 'n5', 'n7'), edge('e7', 'n6', 'n7'),
    edge('e8', 'n7', 'n8'), edge('e9', 'n8', 'n9'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// Test D: Cascading Decisions → Three-Way Merge
// ═══════════════════════════════════════════════════════════════════════
const cascadingFlow: SampleFlow = {
  key: 'test_cascading',
  label: 'Cascading Decisions',
  name: 'test_cascading_decisions',
  description: 'Two chained decisions producing three branch paths merged',
  nodes: [
    makeNode('n1', 'ingest', 'folder_import', 40, 260, { profile_id: 40 }),
    makeNode('n2', 'parser', 'doc_parser', 300, 260, { profile_id: 31 }),
    makeNode('n3', 'textprocessing', 'text_cleanup', 560, 260, { profile_id: 37 }),
    makeNode('n4', 'decision', 'length_check', 840, 260),
    makeNode('n5', 'decision', 'structure_check', 1120, 100),
    makeNode('n6', 'chunking', 'fine_grained_chunking', 1400, 40, { profile_id: 35 }),
    makeNode('n7', 'chunking', 'coarse_chunking', 1400, 160, { profile_id: 34 }),
    makeNode('n8', 'chunking', 'basic_chunking', 1400, 420, { profile_id: 33 }),
    makeNode('n9', 'merge', 'join_all_chunks', 1700, 260),
    makeNode('n10', 'vectorize', 'embed_chunks', 1980, 260, { profile_id: 108 }),
    makeNode('n11', 'export', 'vector_export', 2260, 260, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5', 'true', 'in'), edge('e5', 'n4', 'n8', 'false', 'in'),
    edge('e6', 'n5', 'n6', 'true', 'in'), edge('e7', 'n5', 'n7', 'false', 'in'),
    edge('e8', 'n6', 'n9'), edge('e9', 'n7', 'n9'), edge('e10', 'n8', 'n9'),
    edge('e11', 'n9', 'n10'), edge('e12', 'n10', 'n11'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 14. UC1: Support Ticket Processing (Enterprise Use Case)
// ═══════════════════════════════════════════════════════════════════════
const uc1SupportTicketFlow: SampleFlow = {
  key: 'uc1_support_ticket',
  label: 'UC1 — Support Ticket Processing',
  name: 'uc1_support_ticket_pipeline',
  description: 'Support ticket classification, sentiment analysis, and reporting',
  nodes: [
    makeNode('n1', 'ingest', 'ingest_tickets', 40, 200, { profile_id: 40 }),
    makeNode('n2', 'parser', 'unstructured_parser', 300, 200, { profile_id: 31 }),
    makeNode('n3', 'textprocessing', 'text_cleanup', 560, 200, { profile_id: 37 }),
    makeNode('n4', 'data_transform', 'to_llm_context', 820, 200, { config: { expression: 'parser_output[*].text | join(` `, @)', output_key: 'ticket_llm_context' } }),
    makeNode('n5', 'split', 'per_ticket_split', 1080, 200),
    makeNode('n6', 'classification', 'classify_ticket', 1340, 80, { profile_id: 50 }),
    makeNode('n7', 'llm_invoke', 'extract_sentiment', 1340, 320, { config: { model: 'gpt-4o-mini', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n8', 'merge', 'collect_ticket_results', 1620, 200),
    makeNode('n9', 'aggregator', 'roll_up_counts', 1880, 200, { config: { operation: 'count', group_by: 'ticket_category' } }),
    makeNode('n10', 'llm_invoke', 'generate_report', 2140, 200, { config: { model: 'gpt-4o', temperature: 0.3 }, connection_profile_name: 'openai_prod' }),
    makeNode('n11', 'http_request', 'post_to_ticketing', 2400, 200, { config: { method: 'POST', url: '/api/v1/reports' }, connection_profile_name: 'ticketing_api' }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5'), edge('e5', 'n5', 'n6'), edge('e6', 'n5', 'n7'),
    edge('e7', 'n6', 'n8'), edge('e8', 'n7', 'n8'), edge('e9', 'n8', 'n9'),
    edge('e10', 'n9', 'n10'), edge('e11', 'n10', 'n11'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 15. UC2: Legal Contract Intelligence (Enterprise Use Case)
// ═══════════════════════════════════════════════════════════════════════
const uc2LegalContractFlow: SampleFlow = {
  key: 'uc2_legal_contract',
  label: 'UC2 — Legal Contract Intelligence',
  name: 'uc2_legal_contract_pipeline',
  description: 'Legal contract parsing, clause classification, entity extraction, and risk analysis',
  nodes: [
    makeNode('n1', 'ingest', 'ingest_contracts', 40, 280, { profile_id: 40 }),
    makeNode('n2', 'split', 'route_by_mime', 280, 280),
    makeNode('n3', 'parser', 'azure_doc_parser', 520, 140, { profile_id: 42 }),
    makeNode('n4', 'parser', 'docling_parser', 520, 420, { profile_id: 7 }),
    makeNode('n5', 'merge', 'unify_parsed', 780, 280),
    makeNode('n6', 'textprocessing', 'legal_cleanup', 1020, 280, { profile_id: 37 }),
    makeNode('n7', 'chunking', 'hierarchical_chunks', 1260, 280, { profile_id: 36 }),
    makeNode('n8', 'split', 'per_clause_split', 1500, 280),
    makeNode('n9', 'classification', 'classify_clause', 1740, 100, { profile_id: 50 }),
    makeNode('n10', 'data_transform', 'to_entity_context', 1740, 280),
    makeNode('n11', 'llm_invoke', 'extract_entities', 1980, 280, { config: { model: 'gpt-4o', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n12', 'data_transform', 'to_risk_context', 1740, 460),
    makeNode('n13', 'llm_invoke', 'flag_risk', 1980, 460, { config: { model: 'gpt-4o', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n14', 'merge', 'merge_clause_enrichments', 2240, 280),
    makeNode('n15', 'vectorize', 'embed_clauses', 2480, 280, { profile_id: 108 }),
    makeNode('n16', 'export', 'qdrant_export', 2720, 280, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n2', 'n4'),
    edge('e4', 'n3', 'n5'), edge('e5', 'n4', 'n5'), edge('e6', 'n5', 'n6'),
    edge('e7', 'n6', 'n7'), edge('e8', 'n7', 'n8'), edge('e9', 'n8', 'n9'),
    edge('e10', 'n8', 'n10'), edge('e11', 'n8', 'n12'), edge('e12', 'n10', 'n11'),
    edge('e13', 'n12', 'n13'), edge('e14', 'n9', 'n14'), edge('e15', 'n11', 'n14'),
    edge('e16', 'n13', 'n14'), edge('e17', 'n14', 'n15'), edge('e18', 'n15', 'n16'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 16. UC3: Enterprise Knowledge Base Ingestion (Enterprise Use Case)
// ═══════════════════════════════════════════════════════════════════════
const uc3EnterpriseKBFlow: SampleFlow = {
  key: 'uc3_enterprise_kb',
  label: 'UC3 — Enterprise Knowledge Base',
  name: 'uc3_enterprise_kb_pipeline',
  description: 'Mixed content type ingestion with format-specific parsers and unified export',
  nodes: [
    makeNode('n1', 'ingest', 'ingest_mixed', 40, 320, { profile_id: 40 }),
    makeNode('n2', 'classification', 'classify_content_type', 300, 320, { profile_id: 50 }),
    makeNode('n3', 'decision', 'route_by_content_type', 580, 320),
    makeNode('n4', 'parser', 'mineru_pdf', 860, 80, { profile_id: 8 }),
    makeNode('n5', 'parser', 'unstructured_html', 860, 220, { profile_id: 23 }),
    makeNode('n6', 'parser', 'docling_docx', 860, 360, { profile_id: 7 }),
    makeNode('n7', 'data_transform', 'xml_to_parsed_doc', 860, 500),
    makeNode('n8', 'parser', 'llamaparser_ppt', 860, 640, { profile_id: 43 }),
    makeNode('n9', 'merge', 'unify_all_formats', 1160, 360),
    makeNode('n10', 'textprocessing', 'normalise_text', 1420, 360, { profile_id: 37 }),
    makeNode('n11', 'chunking', 'semantic_chunks', 1680, 360, { profile_id: 33 }),
    makeNode('n12', 'vectorize', 'ollama_embed', 1940, 360, { profile_id: 108 }),
    makeNode('n13', 'export', 'opensearch_export', 2200, 360, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'),
    edge('e3', 'n3', 'n4', 'true', 'in'), edge('e4', 'n3', 'n5', 'true', 'in'), edge('e5', 'n3', 'n6', 'true', 'in'),
    edge('e6', 'n3', 'n7', 'true', 'in'), edge('e7', 'n3', 'n8', 'false', 'in'),
    edge('e8', 'n4', 'n9'), edge('e9', 'n5', 'n9'), edge('e10', 'n6', 'n9'),
    edge('e11', 'n7', 'n9'), edge('e12', 'n8', 'n9'), edge('e13', 'n9', 'n10'),
    edge('e14', 'n10', 'n11'), edge('e15', 'n11', 'n12'), edge('e16', 'n12', 'n13'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 17. UC4: Regulatory Filing Compliance Review (Enterprise Use Case)
// ═══════════════════════════════════════════════════════════════════════
const uc4RegulatoryFilingFlow: SampleFlow = {
  key: 'uc4_regulatory_filing',
  label: 'UC4 — Regulatory Filing Compliance',
  name: 'uc4_regulatory_filing_pipeline',
  description: 'Multi-format regulatory filing ingestion with financial extraction and compliance review',
  nodes: [
    makeNode('n1', 'ingest', 'ingest_filings', 40, 320, { profile_id: 40 }),
    makeNode('n2', 'split', 'route_by_format', 300, 320),
    makeNode('n3', 'data_transform', 'xbrl_to_parsed', 540, 140),
    makeNode('n4', 'parser', 'awstextract_pdf', 540, 320, { profile_id: 42 }),
    makeNode('n5', 'parser', 'unstructured_html', 540, 500, { profile_id: 23 }),
    makeNode('n6', 'merge', 'unify_formats', 800, 320),
    makeNode('n7', 'textprocessing', 'normalise_filing', 1060, 320, { profile_id: 37 }),
    makeNode('n8', 'classification', 'classify_filing_type', 1320, 320, { profile_id: 50 }),
    makeNode('n9', 'decision', 'route_by_filing', 1580, 320),
    makeNode('n10', 'data_transform', 'to_financial_context', 1840, 180),
    makeNode('n11', 'llm_invoke', 'extract_financials', 2100, 180, { config: { model: 'gpt-4o', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n12', 'data_transform', 'to_violation_context', 1840, 460),
    makeNode('n13', 'llm_invoke', 'flag_violations', 2100, 460, { config: { model: 'gpt-4o', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n14', 'merge', 'merge_analysis', 2360, 320),
    makeNode('n15', 'notification', 'hitl_review_request', 2620, 320, { config: { channel: 'email', message_template: 'Compliance review required' }, connection_profile_name: 'email_service' }),
    makeNode('n16', 'data_transform', 'inject_approval', 2880, 320),
    makeNode('n17', 'llm_invoke', 'generate_report', 3140, 320, { config: { model: 'gpt-4o', temperature: 0.3 }, connection_profile_name: 'openai_prod' }),
    makeNode('n18', 'http_request', 'post_to_compliance_system', 3400, 320, { config: { method: 'POST', url: '/api/v1/compliance/reports' }, connection_profile_name: 'compliance_api' }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n2', 'n4'), edge('e4', 'n2', 'n5'),
    edge('e5', 'n3', 'n6'), edge('e6', 'n4', 'n6'), edge('e7', 'n5', 'n6'),
    edge('e8', 'n6', 'n7'), edge('e9', 'n7', 'n8'), edge('e10', 'n8', 'n9'),
    edge('e11', 'n9', 'n10', 'true', 'in'), edge('e12', 'n9', 'n12', 'true', 'in'),
    edge('e13', 'n10', 'n11'), edge('e14', 'n12', 'n13'), edge('e15', 'n11', 'n14'),
    edge('e16', 'n13', 'n14'), edge('e17', 'n14', 'n15'), edge('e18', 'n15', 'n16'),
    edge('e19', 'n16', 'n17'), edge('e20', 'n17', 'n18'),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 18. UC5: Policy Document Lifecycle Management (Enterprise Use Case)
// ═══════════════════════════════════════════════════════════════════════
const uc5PolicyLifecycleFlow: SampleFlow = {
  key: 'uc5_policy_lifecycle',
  label: 'UC5 — Policy Document Lifecycle',
  name: 'uc5_policy_lifecycle_pipeline',
  description: 'Policy document ingestion with version comparison and stakeholder notification',
  nodes: [
    makeNode('n1', 'ingest', 'ingest_policies', 40, 280, { profile_id: 40 }),
    makeNode('n2', 'parser', 'docling_parser', 300, 280, { profile_id: 7 }),
    makeNode('n3', 'textprocessing', 'clean_policy', 560, 280, { profile_id: 37 }),
    makeNode('n4', 'data_transform', 'to_header_context', 820, 280),
    makeNode('n5', 'classification', 'classify_domain', 1080, 280, { profile_id: 50 }),
    makeNode('n6', 'split', 'parallel_analysis', 1340, 280),
    makeNode('n7', 'data_transform', 'to_provisions_context', 1580, 140),
    makeNode('n8', 'llm_invoke', 'extract_provisions', 1840, 140, { config: { model: 'gpt-4o', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n9', 'http_request', 'fetch_previous_version', 1580, 420, { config: { method: 'GET', url: '/api/v1/dms/previous' }, connection_profile_name: 'dms_api' }),
    makeNode('n10', 'merge', 'collect_versions', 2100, 280),
    makeNode('n11', 'llm_invoke', 'diff_versions', 2360, 280, { config: { model: 'gpt-4o', temperature: 0.1 }, connection_profile_name: 'openai_prod' }),
    makeNode('n12', 'decision', 'significant_changes_gate', 2620, 280),
    makeNode('n13', 'notification', 'hitl_policy_review', 2900, 140, { config: { channel: 'email', message_template: 'Policy review required' }, connection_profile_name: 'email_service' }),
    makeNode('n14', 'notification', 'stakeholder_notify', 2900, 420, { config: { channel: 'slack', message_template: 'Policy updated' }, connection_profile_name: 'slack_webhook' }),
    makeNode('n15', 'merge', 'post_review_merge', 3160, 280),
    makeNode('n16', 'chunking', 'semantic_chunk_policy', 3420, 280, { profile_id: 33 }),
    makeNode('n17', 'vectorize', 'embed_policy', 3680, 280, { profile_id: 108 }),
    makeNode('n18', 'export', 'opensearch_export', 3940, 280, { profile_id: 199 }),
  ],
  edges: [
    edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'),
    edge('e4', 'n4', 'n5'), edge('e5', 'n5', 'n6'), edge('e6', 'n6', 'n7'),
    edge('e7', 'n6', 'n9'), edge('e8', 'n7', 'n8'), edge('e9', 'n8', 'n10'),
    edge('e10', 'n9', 'n10'), edge('e11', 'n10', 'n11'), edge('e12', 'n11', 'n12'),
    edge('e13', 'n12', 'n13', 'true', 'in'), edge('e14', 'n12', 'n14', 'false', 'in'),
    edge('e15', 'n13', 'n15'), edge('e16', 'n14', 'n15'), edge('e17', 'n15', 'n16'),
    edge('e18', 'n16', 'n17'), edge('e19', 'n17', 'n18'),
  ],
};

export const SAMPLE_FLOWS: SampleFlow[] = [
  sixStepFlow,
  advancedFlow,
  idpFlow,
  enrichmentFlow,
  ragFlow,
  llmEvalFlow,
  dualSourceFlow,
  qualityGateFlow,
  diamondFlow,
  cascadingFlow,
  // Enterprise Use Cases (from prototype)
  uc1SupportTicketFlow,
  uc2LegalContractFlow,
  uc3EnterpriseKBFlow,
  uc4RegulatoryFilingFlow,
  uc5PolicyLifecycleFlow,
];

export function getSampleFlow(key: string): SampleFlow | undefined {
  return SAMPLE_FLOWS.find((f) => f.key === key);
}
