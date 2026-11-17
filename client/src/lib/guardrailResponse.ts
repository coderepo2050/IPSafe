/**
 * Reads a `/search` response and says whether a guardrail decided the outcome.
 *
 * Since guardrails-failmode-fix (2026-09-10) the backend separates three cases
 * that used to all come back as "blocked":
 *
 *   HTTP 200 + { status: "blocked" }                        → the text was screened and stopped
 *   HTTP 503 + { status: "guardrail_policy_invalid", … }      → the policy is broken; an admin must fix it
 *   HTTP 503 + { status: "guardrail_service_unavailable", … } → screening is down; try again later
 *
 * The three must never share wording: calling an outage "blocked" tells the user
 * their question was unsafe when the service was simply down.
 *
 * The body can arrive wrapped — FastAPI puts an HTTPException body under `detail`,
 * and the BFF proxies nest the upstream body under `data` (and `data.detail` for
 * errors). `readGuardrailOutcome` looks through those layers.
 *
 * Note: `guardrails.output.flagged` no longer exists (flag mode was removed) — do
 * not read it.
 *
 * See: FixSummary/requirements/guardrails/GUARDRAILS_HANDOVER_REQUIREMENTS.md §4.4
 */

export type GuardrailOutcomeKind =
  | "none"
  | "blocked"
  | "policy_invalid"
  | "service_unavailable";

export interface GuardrailOutcome {
  kind: GuardrailOutcomeKind;
  /** Backend explanation. For admins only — end users see the short message. */
  detail?: string;
  /** Where screening ran, e.g. "search.input" / "search.output". */
  enforcementPoint?: string;
}

export const NO_GUARDRAIL_OUTCOME: GuardrailOutcome = { kind: "none" };

const STATUS_TO_KIND: Record<string, Exclude<GuardrailOutcomeKind, "none">> = {
  blocked: "blocked",
  guardrail_policy_invalid: "policy_invalid",
  guardrail_service_unavailable: "service_unavailable",
};

/** The user-facing wording for each case. Deliberately distinct (GRD-33). */
export const GUARDRAIL_MESSAGES: Record<
  Exclude<GuardrailOutcomeKind, "none">,
  { title: string; description: string }
> = {
  blocked: {
    title: "Blocked by a guardrail",
    description:
      "A guardrail policy on this API stopped this request. Rephrase the question or remove sensitive content and try again.",
  },
  policy_invalid: {
    title: "This guardrail needs attention",
    description:
      "The guardrail policy attached to this API is not valid any more, so the search was stopped. Ask an administrator to fix the policy.",
  },
  service_unavailable: {
    title: "Screening temporarily unavailable",
    description:
      "The guardrail service could not be reached, so the search was stopped for safety. Nothing is wrong with your question — please try again in a few minutes.",
  },
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Every object layer a guardrail body may hide behind, outermost first. */
function candidateLayers(body: unknown): Record<string, unknown>[] {
  const layers: Record<string, unknown>[] = [];
  const queue: unknown[] = [body];
  // Depth is bounded: body → data → detail → detail covers every proxy we have.
  for (let depth = 0; depth < 4 && queue.length; depth++) {
    const next: unknown[] = [];
    for (const item of queue) {
      const rec = asRecord(item);
      if (!rec) continue;
      layers.push(rec);
      next.push(rec.data, rec.detail);
    }
    queue.splice(0, queue.length, ...next);
  }
  return layers;
}

/**
 * Classify a search response.
 *
 * @param httpStatus the HTTP status the browser saw (or the upstream status the
 *                   BFF reported — both are accepted).
 * @param body       the parsed JSON body, in whatever envelope it arrived.
 */
export function readGuardrailOutcome(httpStatus: number, body: unknown): GuardrailOutcome {
  const ok = httpStatus >= 200 && httpStatus < 300;

  for (const layer of candidateLayers(body)) {
    const status = typeof layer.status === "string" ? layer.status : undefined;
    const kind = status ? STATUS_TO_KIND[status] : undefined;
    if (!kind) continue;
    // A "blocked" status only counts on a successful response; the two 503
    // codes are recognised whatever status the proxy reported.
    if (kind === "blocked" && !ok) continue;

    const detail = typeof layer.detail === "string" ? layer.detail : undefined;
    const enforcementPoint =
      typeof layer.enforcement_point === "string" ? layer.enforcement_point : undefined;
    return { kind, detail, enforcementPoint };
  }

  return NO_GUARDRAIL_OUTCOME;
}

/** Plain-text line for places that can only show a string (chat transcript, logs). */
export function guardrailOutcomeText(outcome: GuardrailOutcome, showDetail: boolean): string {
  if (outcome.kind === "none") return "";
  const msg = GUARDRAIL_MESSAGES[outcome.kind];
  const base = `${msg.title}. ${msg.description}`;
  return showDetail && outcome.detail ? `${base}\n\nDetails: ${outcome.detail}` : base;
}
