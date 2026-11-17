/**
 * Graph (Neo4j) export target — form definition.
 *
 * The whole form is two fields the backend describes, so this file is little
 * more than a call into the shared catalog reader. It exists so the Export page
 * does not have to know the descriptor's shape.
 *
 * Served by `GET /kg-export/strategy-catalog` (verified live 2026-08-06):
 *
 *   connection_id  connection  required  category=knowledge_graph
 *                  "Neo4j (knowledge_graph) connection profile"
 *   database       string      optional  default "neo4j"
 *                  "Neo4j database to write into (must already exist — the
 *                   worker never creates one); defaults to 'neo4j' when left blank"
 *
 * Nothing here invents a field, a label or a help string: labels are derived
 * from the backend's own field names, help is its `description` verbatim.
 */

import { catalogFieldsToInputFields, type StrategyCatalogField } from '@/lib/strategyCatalog';
import type { ProfileInputFields } from '@/types/profileSchema';

/** The profile `type` a graph export saves under — from the kinds registry. */
export const KG_EXPORT_PROFILE_TYPE = 'kg_export';

export function buildKgExportFields(
  configFields: StrategyCatalogField[] | undefined,
  /** `graph_scope` is `{type: "profile", profile_type: "kg_scope"}`: its picker options. */
  profileOptions?: Record<string, string[]>,
): ProfileInputFields {
  return catalogFieldsToInputFields(configFields, {
    profileOptions,
    /**
     * Store the connection PROFILE NAME, not its UUID.
     *
     * Verified against the only real backend-written `kg_export` profile on the
     * dev backend: `getconfig` for `kg_export_test` returns
     * `{"connection_id": "neo4j"}` — the connection's name. Its UUID is
     * `5cd2323f-…`, which is not what was stored. This also matches what every
     * other profile page saves.
     *
     * Note the entity-extraction descriptor names its field `connection_id` too
     * but documents it as "LLM connection profile id"; the two are inconsistent
     * and worth settling with the backend team.
     */
    connectionValue: 'name',
  });
}

/**
 * Drop empty values so a saved graph config carries only what was set.
 *
 * `database` is optional with a backend default — sending `""` would be a
 * meaningless override, so an untouched field is simply omitted.
 */
export function pruneKgExportValues(
  values: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '') continue;
    next[key] = value;
  }
  return next;
}
