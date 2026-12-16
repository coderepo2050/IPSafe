/**
 * Centralized configuration for external API endpoints.
 * All server-side route handlers should import from here
 * instead of reading process.env directly with hardcoded fallbacks.
 *
 * To switch endpoints, update EXTERNAL_API_BASE_URL in .env
 * or use a profile-specific .env file (.env.server101, .env.server108).
 */

/**
 * Main backend API base URLs (FastAPI on port 8000). EXTERNAL_API_BASE_URL may list
 * several hosts separated by commas; server/backendPool.ts fails over between them.
 */
export const EXTERNAL_API_BASE_URLS = (process.env.EXTERNAL_API_BASE_URL ?? "")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);
if (EXTERNAL_API_BASE_URLS.length === 0) EXTERNAL_API_BASE_URLS.push("http://10.73.88.101:8000");

/** First configured host. backendFetch and the /backend proxy send it to the active host. */
export const EXTERNAL_API_BASE_URL = EXTERNAL_API_BASE_URLS[0];

/** Template/Workflow Designer API base URL (defaults to main backend) */
export const TEMPLATE_API_BASE_URL =
  process.env.TEMPLATE_API_BASE_URL || EXTERNAL_API_BASE_URL;

/** Evaluation API base URL (defaults to main backend) */
export const EVALUATION_API_BASE_URL =
  process.env.EVALUATION_API_BASE_URL || EXTERNAL_API_BASE_URL;

/** RTG API base URL (defaults to main backend) */
export const RTG_API_BASE_URL =
  process.env.RTG_API_BASE_URL || EXTERNAL_API_BASE_URL;

/** Guardrails API base URL (defaults to main backend) */
export const GUARDRAIL_API_BASE_URL =
  process.env.GUARDRAIL_API_BASE_URL || EXTERNAL_API_BASE_URL;

/** Network file share UNC path */
export const FILE_SHARE_PATH =
  process.env.FILE_SHARE_PATH || "\\\\10.73.88.101\\SampleInput";
