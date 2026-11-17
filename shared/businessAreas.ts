/**
 * Industry and function lists for Application Access Profiles.
 *
 * Agreed with business on 2026-09-24. Both are optional on a profile and both
 * end with "Other", so nobody is blocked while the lists are being settled.
 * Edit here only — the screens and the server both read these.
 */

export const INDUSTRIES = [
  "BFSI (Banking, Financial Services & Insurance)",
  "Healthcare & Life Sciences",
  "Retail & Consumer Goods",
  "Manufacturing",
  "Telecom & Media",
  "Energy & Utilities",
  "Travel, Transport & Logistics",
  "Public Sector & Government",
  "Education",
  "Technology & Services",
  "Other",
] as const;

export const BUSINESS_FUNCTIONS = [
  "Claims",
  "Underwriting",
  "Policy Servicing",
  "Medical Review",
  "Finance",
  "Legal & Compliance",
  "Human Resources",
  "Procurement",
  "Customer Service",
  "Sales & Marketing",
  "Operations",
  "Risk & Audit",
  "IT & Engineering",
  "General / Shared",
  "Other",
] as const;

/** Longest value stored for either field (database columns are varchar(100)). */
export const BUSINESS_AREA_MAX = 100;

/** "BFSI · Claims", "Claims", or "" when neither is set. */
export function businessAreaLabel(industry?: string | null, businessFunction?: string | null): string {
  return [shortIndustry(industry), businessFunction].filter(Boolean).join(" · ");
}

/** "BFSI (Banking, …)" → "BFSI" so chips and cards stay readable. */
export function shortIndustry(industry?: string | null): string {
  if (!industry) return "";
  const open = industry.indexOf(" (");
  return open > 0 ? industry.slice(0, open) : industry;
}
