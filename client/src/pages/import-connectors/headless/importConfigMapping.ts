/**
 * Import profile — the bridge between the hand-built form and the ingest
 * capability schema.
 *
 * WHY THIS FILE EXISTS
 * `ImportConnectorsPage.tsx` renders the folder connector by hand, field by
 * field. That is fine for the fields it owns, but it meant a field the backend
 * added simply never appeared — it had to be noticed by eye and then coded in.
 * That is exactly how `input_adapter`, `adapter_config`, `MetadataFormat`,
 * `SecurityFieldMap` and `EnablePathScoping` sat unsent for as long as they did.
 *
 * `HAND_BUILT_IMPORT_KEYS` below closes that hole the same way the Export page
 * already does: anything the ingest schema declares that is NOT in this set is
 * rendered generically by `<ImportSchemaFields>`. So the next field the backend
 * adds shows up on its own, and the only maintenance is deleting a key from this
 * set if the hand-built form ever stops owning it.
 *
 * See: FixSummary/requirements/profile pages/VALIDATION-TRACKING.md
 */

import { useMemo } from 'react';
import type { PresentationOverlay } from '@/components/profile-form';
import { useCapabilities, mergedInputFields } from '@/contexts/CapabilitiesContext';
import type { ProfileFieldSpec } from '@/types/profileSchema';

/** Values for the schema-driven residue, keyed by the backend's own field name. */
export type ImportSchemaValues = Record<string, unknown>;

/**
 * Config keys the hand-built part of the Import form already owns.
 *
 * Verified against the live ingest capability (`queue_name: folder`) — these are
 * every field it declares. The residue is therefore empty TODAY, which is the
 * point: `<ImportSchemaFields>` renders nothing now and starts rendering by
 * itself the moment the backend declares something new.
 *
 * `ImportSource` is listed because the page sets it from the connector choice,
 * not from a form control; the schema also marks it `queue_routing`, so the
 * renderer would hide it regardless.
 */
export const HAND_BUILT_IMPORT_KEYS: ReadonlySet<string> = new Set([
  // Routing / identity
  'ImportSource',
  'input_adapter',
  'adapter_config',
  // Folder source
  'FolderUNCPath',
  'NumFiles',
  'CDCEnabled',
  'IncludeSubfolders',
  'AcceptedFileTypes',
  'EnablePathScoping',
  // Metadata
  'MetadataEnabled',
  'MetadataMode',
  'MetadataFormat',
  'MetadataManifestFile',
  'MetadataMatchingKey',
  'MetadataFieldMap',
  // Security
  'SecurityFieldMap',
  // S3 variant, owned by the same hand-built form
  'connection_profile_name',
  'prefix_override',
  // Never user input
  'name',
  'description',
]);

/**
 * Presentation hints for Import fields rendered generically.
 *
 * Deliberately empty: there is no residue today, so every entry here would be a
 * guess about a field that does not exist yet. The backend serves `description`
 * for its ingest fields, and the renderer turns a scalar-with-`allowed` into a
 * dropdown on its own, so a new field is already presentable without help.
 * Add an entry only when a real field renders badly.
 */
export const IMPORT_PRESENTATION_OVERLAY: PresentationOverlay = {};

// ─────────────────────────────────────────────────────────────────────────────
// Schema presence — the single source of truth for WHICH fields exist
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The set of field keys the backend's ingest capability currently declares.
 *
 * The hand-built form must gate every field it draws on this set. Without it a
 * hand-coded field outlives its schema entry: `input_adapter` and
 * `adapter_config` were withdrawn by the backend on 2026-09-18 and the form kept
 * rendering both, asking users to fill in settings the worker no longer reads.
 *
 * Presence here — not the existence of JSX — decides whether a field is shown
 * and whether it is saved. A field the backend withdraws disappears on its own;
 * a field it adds is picked up by `<ImportSchemaFields>`.
 */
export function useIngestSchemaKeys(): ReadonlySet<string> {
  const { ingestCapabilities } = useCapabilities();

  return useMemo(() => {
    const keys = new Set<string>();
    for (const capability of ingestCapabilities.filter((c) => c.is_enabled)) {
      for (const key of Object.keys(mergedInputFields(capability))) {
        keys.add(key);
      }
    }
    return keys;
  }, [ingestCapabilities]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Security vocabulary — derived from the response, not hardcoded
// ─────────────────────────────────────────────────────────────────────────────

export interface SecurityVocabulary {
  /** Canonical keys the backend currently accepts, in declared order. */
  keys: string[];
  /** Keys the backend says MUST be declared as `mandatory`. */
  alwaysMandatory: ReadonlySet<string>;
  /**
   * The reserved principal that marks a document open to everyone
   * (`public:all` today). Empty when the description names none.
   */
  reservedPrincipal: string;
  /** The field's own description, shown as section help. */
  description: string;
}

/**
 * Pull the canonical security vocabulary out of `SecurityFieldMap`.
 *
 * The backend carries this as ENGLISH PROSE inside `description`, not as
 * `properties`, so it has to be read out of the sentence:
 *
 *   "...canonical security vocabulary (allow_principals, classification,
 *    policy_source, policy_version, captured_at). allow_principals MUST be
 *    declared with required: mandatory whenever this map is used at all..."
 *
 * Parsing prose is not how this should work — `properties` on the field would
 * make it structural — but hardcoding the list is worse, and has already
 * failed once: the list shipped with six keys, the backend dropped
 * `deny_principals`, and the hardcoded table kept offering it.
 *
 * Returns an EMPTY vocabulary when the sentence cannot be parsed. Callers must
 * render nothing in that case rather than falling back to a remembered list —
 * a stale vocabulary is exactly the bug this replaces.
 */
export function parseSecurityVocabulary(spec: ProfileFieldSpec | undefined): SecurityVocabulary {
  const description = typeof spec?.description === 'string' ? spec.description : '';
  const empty: SecurityVocabulary = {
    keys: [],
    alwaysMandatory: new Set(),
    reservedPrincipal: '',
    description,
  };
  if (!description) return empty;

  // The vocabulary is the first parenthesised group that is a plain
  // comma-separated list of snake_case identifiers. This deliberately skips
  // "(mandatory|optional, default optional)", which carries a pipe.
  let keys: string[] = [];
  const groupRe = /\(([^()]+)\)/g;
  let group: RegExpExecArray | null;
  while ((group = groupRe.exec(description)) !== null) {
    const inner = group[1];
    if (inner.indexOf('|') !== -1) continue;
    const parts = inner.split(',').map((part: string) => part.trim());
    if (parts.length < 2) continue;
    if (!parts.every((part: string) => /^[a-z][a-z0-9_]*$/.test(part))) continue;
    keys = parts;
    break;
  }
  if (keys.length === 0) return empty;

  // "<key> MUST be declared with required: mandatory"
  const alwaysMandatory = new Set<string>();
  const ruleRe = /\b([a-z][a-z0-9_]*)\b[^.]{0,80}?MUST be declared with required:\s*mandatory/gi;
  let rule: RegExpExecArray | null;
  while ((rule = ruleRe.exec(description)) !== null) {
    alwaysMandatory.add(rule[1]);
  }

  // "Use the reserved principal \"public:all\" for a document intentionally
  // open to everyone." Surfaced as placeholder text rather than hardcoded, so
  // a renamed convention follows the backend.
  const reserved = /reserved principal\s+["“]([^"”]+)["”]/i.exec(description);
  const reservedPrincipal = reserved ? reserved[1] : '';

  return { keys, alwaysMandatory, reservedPrincipal, description };
}

/** Read the security vocabulary from the live ingest capability. */
export function useSecurityVocabulary(): SecurityVocabulary {
  const { ingestCapabilities } = useCapabilities();

  return useMemo(() => {
    for (const capability of ingestCapabilities.filter((c) => c.is_enabled)) {
      const spec = mergedInputFields(capability)['SecurityFieldMap'];
      if (spec) return parseSecurityVocabulary(spec);
    }
    return { keys: [], alwaysMandatory: new Set<string>(), reservedPrincipal: '', description: '' };
  }, [ingestCapabilities]);
}
