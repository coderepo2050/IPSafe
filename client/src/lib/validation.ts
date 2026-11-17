/**
 * DB Name validation rules (table names, connector IDs, scope fields, datasets):
 * - Lowercase letters, numbers, and underscores only
 * - Must start with a lowercase letter
 * - No spaces anywhere (including leading/trailing), uppercase, hyphens, or
 *   special characters
 * - Minimum 3 characters, maximum 40 characters
 */
export const DB_NAME_REGEX = /^[a-z][a-z0-9_]{2,39}$/;

export const DB_NAME_ERROR_MESSAGE =
  "Invalid name format. Use lowercase letters, numbers, and underscores only. Must start with a letter and be 3–40 characters (e.g. my_profile_name).";

export const DB_NAME_SPACES_ERROR_MESSAGE =
  "Spaces are not allowed in this name. Use underscores instead (e.g. my_table_name).";

/**
 * Validates a DB identifier exactly as typed — it is NOT trimmed, because a
 * leading, trailing or space-only value is itself invalid. Returns an error
 * message, or an empty string if valid (or truly empty — required checks
 * handle that).
 */
export function validateDbName(name: string): string {
  if (!name) return "";
  if (/\s/.test(name)) return DB_NAME_SPACES_ERROR_MESSAGE;
  if (!DB_NAME_REGEX.test(name)) return DB_NAME_ERROR_MESSAGE;
  return "";
}

/**
 * Profile Name validation rules (display labels, NOT database identifiers):
 * - Letters (upper or lower case), numbers, spaces, underscores, and hyphens
 * - Must start with a letter; must not end with a space
 * - Spaces only as single separators between words — no leading, trailing,
 *   or double spaces
 * - Minimum 3 characters, maximum 60 characters
 * - No special characters that could break filesystem paths or URLs
 *   (e.g. / \ : * ? " < > | . , etc.)
 *
 * This is intentionally more permissive than DB_NAME_REGEX so users can give
 * profiles meaningful, human-readable names like "My Parser Profile" or
 * "InvoiceExtractionV2", while still keeping the value safe to use in URLs.
 */
export const PROFILE_NAME_REGEX = /^(?=.{3,60}$)[A-Za-z][A-Za-z0-9_-]*(?: [A-Za-z0-9_-]+)*$/;

export const PROFILE_NAME_ERROR_MESSAGE =
  "Invalid name. Use letters, numbers, spaces, underscores, or hyphens. Must start with a letter and be 3–60 characters (e.g. My Profile Name).";

export const BLANK_NAME_ERROR_MESSAGE = "Name cannot be blank or only spaces.";

export const EDGE_SPACE_ERROR_MESSAGE = "Name cannot start or end with a space.";

export const DOUBLE_SPACE_ERROR_MESSAGE = "Use only a single space between words.";

/**
 * Validates a human-readable profile name exactly as typed — it is NOT
 * trimmed, so leading/trailing spaces are reported rather than silently
 * accepted. Returns an error message, or an empty string if valid (or truly
 * empty — required checks handle that).
 */
export function validateProfileName(name: string): string {
  if (!name) return "";
  if (!name.trim()) return BLANK_NAME_ERROR_MESSAGE;
  if (/^\s|\s$/.test(name)) return EDGE_SPACE_ERROR_MESSAGE;
  if (/\s\s/.test(name)) return DOUBLE_SPACE_ERROR_MESSAGE;
  if (!PROFILE_NAME_REGEX.test(name)) return PROFILE_NAME_ERROR_MESSAGE;
  return "";
}
