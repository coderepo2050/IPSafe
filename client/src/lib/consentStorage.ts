/**
 * Consent storage utility — localStorage-based.
 * Keyed per username so multi-user demo works.
 * Replace localStorage calls with API requests when backend is ready.
 *
 * Design notes that matter for audit:
 *
 *  - A *decision* is recorded, not just an agreement. Declining every purpose is
 *    a valid, recorded outcome and satisfies the first-login prompt. Re-asking a
 *    user who has already declined would be a nag pattern and would undermine
 *    "freely given" consent.
 *  - The record stores the document version and a digest of the exact text that
 *    was displayed, so it can later be proven what the user was shown.
 *  - Consent is never a precondition of access. The lawful basis for operating
 *    the account is contract performance (see the Privacy Notice); the tick-boxes
 *    are an additional, auditable consent record on top of that.
 */

import {
  CONSENT_DECLARATION_SECTIONS,
  PRIVACY_CONFIG,
  PRIVACY_NOTICE_SECTIONS,
  serializeSections,
} from "@/lib/privacyContent";

/**
 * The six tick-boxes from the approved consent template.
 *
 * `lawfulBasis` reconciles this consent form with the lawful-basis table in the
 * Privacy Notice: consent is recorded for audit, but most of this processing
 * also has an independent lawful basis, which is disclosed to the user so the
 * consent is genuinely informed.
 *
 * `necessaryForService` marks processing without which an account cannot exist.
 * It is still refusable — refusing does not lock the user out; it is recorded,
 * and the user is pointed at account closure and the Data Protection Office.
 */
export interface ConsentPurpose {
  id: string;
  kind: "purpose" | "acknowledgement";
  shortLabel: string;
  label: string;
  lawfulBasis: string;
  necessaryForService: boolean;
  description: string;
}

/** Populated from the consent-notice API when this module is loaded. */
export const CONSENT_PURPOSES: ConsentPurpose[] = [];

export type PurposeId = ConsentPurpose["id"];

/** How the decision was collected — recorded for audit evidence. */
export type ConsentMethod = "web-form-tickbox";

export interface ConsentState {
  /** Version of the consent declaration the user was shown. */
  version: string;
  /** Version of the privacy notice in force at the time. */
  noticeVersion: string;
  /** Digest of the exact declaration text displayed — evidence of what was shown. */
  documentDigest: string;
  decisions: Record<PurposeId, boolean>;
  /** Set whenever the user makes an explicit decision, including a full decline. */
  decisionRecordedAt?: string;
  method: ConsentMethod;
  updatedAt: string;
  /** Set when the user read the privacy notice to the end. */
  acknowledgedNoticeAt?: string;
}

export interface ConsentAuditEntry {
  purposeId: PurposeId;
  action: "grant" | "withdraw";
  timestamp: string;
  /** Consent document version in force at the time of the action. */
  version: string;
}

const STORAGE_KEY_PREFIX = "cc_consent_";
const AUDIT_KEY_PREFIX = "cc_consent_audit_";

export const CONSENT_VERSION = PRIVACY_CONFIG.consentVersion;
export const NOTICE_VERSION = PRIVACY_CONFIG.noticeVersion;

/** Cap on stored audit entries, so a demo browser profile cannot grow unbounded. */
const MAX_AUDIT_ENTRIES = 500;

/**
 * Stable, non-cryptographic digest (FNV-1a, 32-bit) of the document text.
 *
 * This is evidence of *which text* was displayed, not a security control, so a
 * fast synchronous hash is appropriate — `crypto.subtle` is async and would
 * force every caller to become a promise for no benefit here.
 */
function digest(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Digest of the consent declaration text currently shown to users. */
export let CONSENT_DOCUMENT_DIGEST = digest(
  serializeSections(CONSENT_DECLARATION_SECTIONS) +
    CONSENT_PURPOSES.map((p) => `${p.id}|${p.label}|${p.description}`).join("\n"),
);

/** Digest of the privacy notice text currently shown to users. */
export const NOTICE_DOCUMENT_DIGEST = digest(serializeSections(PRIVACY_NOTICE_SECTIONS));

function storageKey(username: string) {
  return `${STORAGE_KEY_PREFIX}${username}`;
}

function auditKey(username: string) {
  return `${AUDIT_KEY_PREFIX}${username}`;
}

/** Load the consent purposes from the consent-notice API. */
export async function fetchConsentPurposes(): Promise<void> {
  try {
    const response = await fetch("/api/rbac/consent-notice", {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "include",
    });
    if (!response.ok) return;

    const data = (await response.json()) as {
      consent_declaration?: {
        purposes?: Array<{
          id: string;
          kind: "purpose" | "acknowledgement";
          short_label: string;
          label: string;
          lawful_basis: string;
          necessary_for_service: boolean;
          description: string;
        }>;
      };
    };
    const purposes = data.consent_declaration?.purposes;
    if (!Array.isArray(purposes)) return;

    CONSENT_PURPOSES.splice(
      0,
      CONSENT_PURPOSES.length,
      ...purposes.map((purpose) => ({
        id: purpose.id,
        kind: purpose.kind,
        shortLabel: purpose.short_label,
        label: purpose.label,
        lawfulBasis: purpose.lawful_basis,
        necessaryForService: purpose.necessary_for_service,
        description: purpose.description,
      })),
    );
    CONSENT_DOCUMENT_DIGEST = digest(
      serializeSections(CONSENT_DECLARATION_SECTIONS) +
        CONSENT_PURPOSES.map((p) => `${p.id}|${p.label}|${p.description}`).join("\n"),
    );
  } catch {
    // Consent storage remains usable if the notice API is unavailable.
  }
}

/** All purposes set to false — the GDPR/DPDP default (never pre-ticked). */
export function emptyDecisions(): Record<PurposeId, boolean> {
  const decisions = {} as Record<PurposeId, boolean>;
  for (const p of CONSENT_PURPOSES) decisions[p.id] = false;
  return decisions;
}

/** All purposes set to true. */
export function allDecisions(): Record<PurposeId, boolean> {
  const decisions = {} as Record<PurposeId, boolean>;
  for (const p of CONSENT_PURPOSES) decisions[p.id] = true;
  return decisions;
}

/** Get current consent state for a user. Returns null if never set. */
export function getConsentState(username: string): ConsentState | null {
  try {
    const raw = localStorage.getItem(storageKey(username));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentState;
    // Normalize records written before a purpose was added, so a missing key
    // reads as "not consented" rather than undefined.
    return { ...parsed, decisions: { ...emptyDecisions(), ...parsed.decisions } };
  } catch {
    return null;
  }
}

/**
 * Save consent decisions and append to the audit trail.
 *
 * Declining everything is a decision like any other and is recorded as such —
 * `decisionRecordedAt` is always stamped.
 */
export function saveConsentState(
  username: string,
  decisions: Record<PurposeId, boolean>,
  options: { acknowledgedNotice?: boolean } = {},
): ConsentState {
  const prev = getConsentState(username);
  const now = new Date().toISOString();

  const state: ConsentState = {
    version: CONSENT_VERSION,
    noticeVersion: NOTICE_VERSION,
    documentDigest: CONSENT_DOCUMENT_DIGEST,
    decisions,
    decisionRecordedAt: now,
    method: "web-form-tickbox",
    updatedAt: now,
    acknowledgedNoticeAt: options.acknowledgedNotice ? now : prev?.acknowledgedNoticeAt,
  };

  try {
    localStorage.setItem(storageKey(username), JSON.stringify(state));

    // Append audit entries for changed decisions. A version bump is itself a
    // change of agreement, so re-consenting to a new version is always recorded.
    const audit = getAuditTrail(username);
    const versionChanged = prev != null && prev.version !== CONSENT_VERSION;
    for (const purpose of CONSENT_PURPOSES) {
      const prevValue = prev?.decisions[purpose.id] ?? false;
      const newValue = decisions[purpose.id] ?? false;
      if (prevValue !== newValue || (versionChanged && newValue)) {
        audit.push({
          purposeId: purpose.id,
          action: newValue ? "grant" : "withdraw",
          timestamp: now,
          version: CONSENT_VERSION,
        });
      }
    }
    localStorage.setItem(auditKey(username), JSON.stringify(audit.slice(-MAX_AUDIT_ENTRIES)));
  } catch {
    // Storage can be full or blocked (private mode). The in-memory decision
    // still applies for this session; surfacing a hard failure here would
    // block the user from using the app at all.
  }

  return state;
}

/** Record that the user read the privacy notice to the end. */
export function recordNoticeAcknowledgement(username: string): void {
  const prev = getConsentState(username);
  const now = new Date().toISOString();
  const state: ConsentState = {
    version: prev?.version ?? CONSENT_VERSION,
    noticeVersion: NOTICE_VERSION,
    documentDigest: prev?.documentDigest ?? CONSENT_DOCUMENT_DIGEST,
    decisions: prev?.decisions ?? emptyDecisions(),
    decisionRecordedAt: prev?.decisionRecordedAt,
    method: prev?.method ?? "web-form-tickbox",
    updatedAt: prev?.updatedAt ?? now,
    acknowledgedNoticeAt: now,
  };
  try {
    localStorage.setItem(storageKey(username), JSON.stringify(state));
  } catch {
    /* see saveConsentState */
  }
}

/** Get full audit trail for a user, oldest first. */
export function getAuditTrail(username: string): ConsentAuditEntry[] {
  try {
    const raw = localStorage.getItem(auditKey(username));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ConsentAuditEntry[]) : [];
  } catch {
    return [];
  }
}

/** Withdraw all consent for a user. */
export function withdrawAllConsent(username: string): ConsentState {
  return saveConsentState(username, emptyDecisions());
}

/** Check if user has given consent for at least one purpose. */
export function hasAnyConsent(username: string): boolean {
  const state = getConsentState(username);
  if (!state) return false;
  return Object.values(state.decisions).some(Boolean);
}

/**
 * Whether consent is currently held for a specific purpose.
 *
 * This is the hook the rest of the application should use so that consent is
 * "always reflected in the actual processing", as the consent template requires:
 * gate consent-based features on this rather than assuming consent was given.
 */
export function hasConsentFor(username: string, purposeId: PurposeId): boolean {
  const state = getConsentState(username);
  if (!state || state.version !== CONSENT_VERSION) return false;
  return state.decisions[purposeId] === true;
}

/**
 * Whether the user has made a decision against the current declaration version.
 *
 * A recorded decline counts — the user is not asked again until the declaration
 * itself changes. Re-prompting someone who already said no would be a nag
 * pattern and would call "freely given" into question.
 */
export function hasRecordedDecision(username: string): boolean {
  const state = getConsentState(username);
  if (!state) return false;
  return state.version === CONSENT_VERSION && Boolean(state.decisionRecordedAt);
}

/** Whether the user has read the current version of the privacy notice. */
export function hasReadCurrentNotice(username: string): boolean {
  const state = getConsentState(username);
  return Boolean(state?.acknowledgedNoticeAt && state.noticeVersion === NOTICE_VERSION);
}

/**
 * The user's full consent record, ready to be downloaded.
 *
 * Supports the right of access and gives the data subject their own copy of the
 * evidence — the same record an auditor would inspect.
 */
export function exportConsentRecord(username: string): string {
  const state = getConsentState(username);
  return JSON.stringify(
    {
      subject: username,
      application: PRIVACY_CONFIG.applicationName,
      assetReference: PRIVACY_CONFIG.assetReference,
      exportedAt: new Date().toISOString(),
      consentDeclarationVersion: CONSENT_VERSION,
      privacyNoticeVersion: NOTICE_VERSION,
      consentDocumentDigest: CONSENT_DOCUMENT_DIGEST,
      noticeDocumentDigest: NOTICE_DOCUMENT_DIGEST,
      record: state,
      purposes: CONSENT_PURPOSES.map((p) => ({
        id: p.id,
        label: p.label,
        lawfulBasis: p.lawfulBasis,
        necessaryForService: p.necessaryForService,
        consented: state?.decisions[p.id] ?? false,
      })),
      auditTrail: getAuditTrail(username),
    },
    null,
    2,
  );
}

void fetchConsentPurposes();
