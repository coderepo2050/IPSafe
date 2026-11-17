/**
 * Shared helpers for inferring metadata field definitions from a sample JSON file.
 * Used by both DataSourceConfigForm (react-hook-form controlled) and
 * ImportConnectorsPage (useState controlled).
 */

export interface InferredMetadataField {
  canonicalField: string;
  aliases: string;
  type: string;
}

const VALID_METADATA_TYPES = [
  "string", "integer", "float", "boolean", "list", "date", "datetime",
] as const;

function isValidMetadataType(t: unknown): t is string {
  return VALID_METADATA_TYPES.includes(t as typeof VALID_METADATA_TYPES[number]);
}

function inferMetadataType(value: unknown): string {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "integer";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return "date";
  return "string";
}

/**
 * Infers metadata field definitions from a parsed JSON object.
 *
 * Accepts two formats:
 * - Structured: `{ MetadataFieldMap: { fieldName: { aliases: [...], type: "..." } } }`
 * - Flat:       `{ fieldName: value, ... }` or `[ { fieldName: value, ... } ]`
 */
export function inferMetadataFields(json: unknown): InferredMetadataField[] {
  if (typeof json !== "object" || json === null) return [];

  // Structured format
  const root = json as Record<string, unknown>;
  const map =
    root["MetadataFieldMap"] ??
    root["metadataFieldMap"] ??
    root["metadata_field_map"];
  if (typeof map === "object" && map !== null && !Array.isArray(map)) {
    return Object.entries(map as Record<string, unknown>).map(([key, def]) => {
      const d = (typeof def === "object" && def !== null ? def : {}) as Record<string, unknown>;
      const rawAliases = d["aliases"];
      const aliases = Array.isArray(rawAliases)
        ? rawAliases.join(", ")
        : typeof rawAliases === "string"
        ? rawAliases
        : key;
      const type = isValidMetadataType(d["type"]) ? (d["type"] as string) : "string";
      return { canonicalField: key, aliases, type };
    });
  }

  // Flat format
  const target = Array.isArray(json) ? json[0] : json;
  if (typeof target !== "object" || target === null) return [];
  return Object.entries(target as Record<string, unknown>).map(([key, val]) => ({
    canonicalField: key,
    aliases: key,
    type: inferMetadataType(val),
  }));
}
