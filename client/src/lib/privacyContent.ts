/**
 * Standardized privacy content model.
 *
 * This module is the single source of truth for the text of the Privacy Notice
 * and the Data Subject Consent Declaration. It is deliberately presentation-free:
 * content is expressed as structured blocks so the same copy can be rendered in a
 * modal, a standalone page, a printed PDF or a public marketing site without
 * being rewritten.
 *
 * To reuse this module on another web application (public or private):
 *   1. Edit PRIVACY_CONFIG below (organisation, contacts, retention, residency).
 *   2. Adjust or remove sections that do not apply — each section carries an
 *      `appliesTo` marker so public-site-only and authenticated-application-only
 *      sections can be filtered at render time.
 *   3. Bump noticeVersion / consentVersion so existing users are asked to
 *      re-read and re-confirm (see lib/consentStorage.ts).
 */

/** Which kind of deployment a section is relevant to. */
export type Audience = "public" | "application" | "both";

/** Structured content blocks — rendered generically by the privacy components. */
export type ContentBlock =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: Array<{ term?: string; text: string }> }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "note"; tone: "info" | "warn"; text: string }
  | { kind: "contacts"; items: Array<{ label: string; value: string; email?: string }> };

export interface ContentSection {
  /** Stable anchor id — also used by the section navigator. */
  id: string;
  title: string;
  appliesTo: Audience;
  blocks: ContentBlock[];
}

/* ------------------------------------------------------------------ */
/* Deployment configuration                                            */
/* ------------------------------------------------------------------ */

export interface PrivacyConfig {
  organisation: string;
  shortName: string;
  applicationName: string;
  assetReference: string;
  classification: string;
  noticeVersion: string;
  consentVersion: string;
  effectiveDate: string;
  contacts: Record<string, unknown>;
  supervisoryAuthority: Record<string, unknown>;
  dataResidency: string[];
}

export const PRIVACY_CONFIG: PrivacyConfig = {
  organisation: "",
  shortName: "",
  applicationName: "",
  assetReference: "",
  classification: "",
  noticeVersion: "",
  consentVersion: "",
  effectiveDate: "",
  contacts: {},
  supervisoryAuthority: {},
  dataResidency: [],
};

/** Fetch the consent notice and log the backend response for inspection. */
export async function fetchConsentNotice(): Promise<void> {
  try {
    const response = await fetch("/api/rbac/consent-notice", {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "include",
    });
    const data = (await response.json()) as {
      config?: {
        organisation?: string;
        short_name?: string;
        application_name?: string;
        asset_reference?: string;
        classification?: string;
        effective_date?: string;
        contacts?: Record<string, unknown>;
      };
      privacy_notice?: {
        version?: string;
        sections?: ContentSection[];
      };
      consent_declaration?: {
        version?: string;
        sections?: ContentSection[];
      };
      supervisory_authority?: Record<string, unknown>;
      data_residency?: string[];
    };

    Object.assign(PRIVACY_CONFIG, {
      organisation: data.config?.organisation ?? "",
      shortName: data.config?.short_name ?? "",
      applicationName: data.config?.application_name ?? "",
      assetReference: data.config?.asset_reference ?? "",
      classification: data.config?.classification ?? "",
      noticeVersion: data.privacy_notice?.version ?? "",
      consentVersion: data.consent_declaration?.version ?? "",
      effectiveDate: data.config?.effective_date ?? "",
      contacts: data.config?.contacts ?? {},
      supervisoryAuthority: data.supervisory_authority ?? {},
      dataResidency: data.data_residency ?? [],
    });

    const privacySections = Array.isArray(data.privacy_notice?.sections)
      ? data.privacy_notice.sections
      : [];
    const consentSections = Array.isArray(data.consent_declaration?.sections)
      ? data.consent_declaration.sections
      : [];

    PRIVACY_NOTICE_SECTIONS.splice(0, PRIVACY_NOTICE_SECTIONS.length, ...privacySections);
    CONSENT_DECLARATION_SECTIONS.splice(
      0,
      CONSENT_DECLARATION_SECTIONS.length,
      ...consentSections,
    );

    console.log("[consent-notice] response", {
      status: response.status,
      data,
      sections: PRIVACY_NOTICE_SECTIONS,
      consentDeclarationSections: CONSENT_DECLARATION_SECTIONS,
    });
  } catch (error) {
    console.error("[consent-notice] request failed", error);
  }
}


/* ------------------------------------------------------------------ */
/* Privacy Notice                                                      */
/* ------------------------------------------------------------------ */

export const PRIVACY_NOTICE_SECTIONS: ContentSection[] = [];
console.log("privacy notice sections", PRIVACY_NOTICE_SECTIONS);

/* ------------------------------------------------------------------ */
/* Consent declaration                                                 */
/* ------------------------------------------------------------------ */

export const CONSENT_DECLARATION_SECTIONS: ContentSection[] = [];
console.log("consent declaration sections", CONSENT_DECLARATION_SECTIONS);
void fetchConsentNotice();

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/**
 * Flatten sections to plain text.
 *
 * Used to digest the exact wording a user was shown, so a consent record can
 * later be tied to the precise text rather than only to a version label.
 */
export function serializeSections(sections: ContentSection[]): string {
  const lines: string[] = [];
  for (const section of sections) {
    lines.push(section.title);
    for (const block of section.blocks) {
      switch (block.kind) {
        case "p":
        case "note":
          lines.push(block.text);
          break;
        case "ul":
          for (const item of block.items) {
            lines.push(item.term ? `${item.term}: ${item.text}` : item.text);
          }
          break;
        case "table":
          lines.push(block.head.join(" | "));
          for (const row of block.rows) lines.push(row.join(" | "));
          break;
        case "contacts":
          for (const item of block.items) lines.push(`${item.label}: ${item.value}`);
          break;
      }
    }
  }
  return lines.join("\n");
}
