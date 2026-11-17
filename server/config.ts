/**
 * Centralized configuration for external API endpoints.
 * All server-side route handlers should import from here
 * instead of reading process.env directly with hardcoded fallbacks.
 *
 * To switch endpoints, update EXTERNAL_API_BASE_URL in .env
 * or use a profile-specific .env file (.env.server101, .env.server108).
 */

/** Main backend API base URL (FastAPI on port 8000) */
export const EXTERNAL_API_BASE_URL =
  process.env.EXTERNAL_API_BASE_URL || "http://10.73.88.101:8000";

/** Template/Workflow Designer API base URL (separate backend) */
export const TEMPLATE_API_BASE_URL =
  process.env.TEMPLATE_API_BASE_URL || "http://10.73.88.101:8000";

/** Evaluation API base URL (defaults to main backend) */
export const EVALUATION_API_BASE_URL =
  process.env.EVALUATION_API_BASE_URL || EXTERNAL_API_BASE_URL;

/** RTG API base URL */
export const RTG_API_BASE_URL =
  process.env.RTG_API_BASE_URL || "http://10.73.88.101:8000";

/** Guardrails API base URL (defaults to main backend) */
export const GUARDRAIL_API_BASE_URL =
  process.env.GUARDRAIL_API_BASE_URL || EXTERNAL_API_BASE_URL;

/** Network file share UNC path */
export const FILE_SHARE_PATH =
  process.env.FILE_SHARE_PATH || "\\\\10.73.88.101\\SampleInput";
