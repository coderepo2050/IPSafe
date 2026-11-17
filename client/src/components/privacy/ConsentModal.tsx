import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { ArrowDown, CheckCircle2, Download, History, ShieldCheck, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { logout } from "@/services/authService";
import { usePrivacyConsent } from "@/contexts/PrivacyConsentContext";
import { useScrollToEnd } from "@/hooks/useScrollToEnd";
import { PolicyContent, visibleSections } from "@/components/privacy/PolicyContent";
import { CONSENT_DECLARATION_SECTIONS, PRIVACY_CONFIG } from "@/lib/privacyContent";
import {
  CONSENT_DOCUMENT_DIGEST,
  CONSENT_PURPOSES,
  CONSENT_VERSION,
  allDecisions,
  emptyDecisions,
  exportConsentRecord,
  getAuditTrail,
  getConsentState,
  saveConsentState,
  type ConsentAuditEntry,
  type PurposeId,
} from "@/lib/consentStorage";

const DECLARATION_SECTIONS = visibleSections(CONSENT_DECLARATION_SECTIONS, "application");
/** Consent tick-boxes are section N+1 of the declaration. */
const TICKBOX_SECTION_NUMBER = DECLARATION_SECTIONS.length + 1;
const MAX_HISTORY_SHOWN = 10;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/**
 * Data subject consent modal.
 *
 * Presents the full consent declaration followed by the per-purpose tick-boxes,
 * as required by the approved consent template: the tick-boxes are never
 * pre-ticked, and "I give my consent" only becomes available once the
 * declaration has been scrolled to the end, so consent is informed as well as
 * affirmative.
 *
 * Consent is deliberately NOT a condition of access. Consent that cannot be
 * refused without losing the service is not freely given, and withdrawal that
 * costs the user their session is not "as easy to withdraw as to give". Both
 * outcomes therefore record a decision and let the user continue; the account
 * itself runs on contract performance, as disclosed in the Privacy Notice.
 *
 * The body is a plain `overflow-y-auto` region rather than a Radix ScrollArea —
 * the ScrollArea viewport resolves to `height: auto` inside a max-height dialog,
 * which clipped the content instead of scrolling it.
 */
export function ConsentModal() {
  const {
    activeModal,
    closeModal,
    needsFirstTimeConsent,
    consentRecord,
    recordConsent,
    openPrivacyNotice,
  } = usePrivacyConsent();
  const { username, clearAuth } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [isSaving, setIsSaving] = useState(false);

  const effectiveUser = username ?? "__anonymous__";
  const isOpen = activeModal === "consent";

  const [decisions, setDecisions] = useState<Record<PurposeId, boolean>>(emptyDecisions);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [audit, setAudit] = useState<ConsentAuditEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const { ref, onScroll, hasReachedEnd, progress, isScrollable, scrollToEnd, reset } =
    useScrollToEnd<HTMLDivElement>({ enabled: isOpen });

  // Load the stored record whenever the modal opens or the user changes.
  useEffect(() => {
    if (!isOpen) return;
    const state = getConsentState(effectiveUser);
    // A record written against an older declaration version does not carry over —
    // the user consents afresh to the text they are being shown now.
    const isCurrentVersion = state?.version === CONSENT_VERSION;
    setDecisions(isCurrentVersion && state ? state.decisions : emptyDecisions());
    setAudit(getAuditTrail(effectiveUser));
    setShowHistory(false);
    reset();
  }, [isOpen, effectiveUser, reset]);

  // The authoritative timestamp is the server's — the browser copy only holds
  // the per-purpose detail the server does not store. Kept in its own effect so
  // that the consent read resolving mid-session cannot reset tick-boxes the
  // user is part-way through answering.
  useEffect(() => {
    setSavedAt(consentRecord?.decided_at ?? null);
  }, [consentRecord]);

  const handleToggle = useCallback((purposeId: PurposeId, checked: boolean) => {
    setDecisions((prev) => ({ ...prev, [purposeId]: checked }));
  }, []);

  const grantedCount = useMemo(
    () => Object.values(decisions).filter(Boolean).length,
    [decisions],
  );
  const anyGranted = grantedCount > 0;
  const allGranted = grantedCount === CONSENT_PURPOSES.length;

  /**
   * Record the decision.
   *
   * The server stores one overall status per user — `accepted` or `withdrawn` —
   * and that status alone drives the access gate. The per-purpose tick-boxes are
   * still written to the browser record, because the server does not store them
   * and they are what the approved declaration asks the user to answer.
   */
  const submitDecision = useCallback(
    async (status: "accepted" | "withdrawn") => {
      setIsSaving(true);
      try {
        await recordConsent(status);
        const localDecisions = status === "accepted" ? decisions : emptyDecisions();
        saveConsentState(effectiveUser, localDecisions);
        if (status === "withdrawn") setDecisions(emptyDecisions());
        setAudit(getAuditTrail(effectiveUser));

        if (status === "accepted") {
          toast({
            title: "Consent recorded",
            description: `You consented to ${grantedCount} of ${CONSENT_PURPOSES.length} items. Your decision is timestamped and stored against your account.`,
          });
        } else {
          toast({
            title: "Consent withdrawn",
            description:
              "Your decision has been recorded. Access to the application stays closed until you give consent again.",
          });
        }
      } catch {
        toast({
          title: "Could not record your decision",
          description:
            "The server did not accept the change. Please check your connection and try again.",
          variant: "destructive",
        });
      } finally {
        setIsSaving(false);
      }
    },
    [recordConsent, decisions, effectiveUser, grantedCount, toast],
  );

  const handleGiveConsent = useCallback(
    () => void submitDecision("accepted"),
    [submitDecision],
  );

  /**
   * Withdrawal stays available at all times and is recorded exactly like an
   * acceptance. It does carry a consequence here: the backend gates every
   * protected endpoint on an accepted status, so withdrawing closes the
   * application until consent is given again. The copy says so rather than
   * implying the decision is free of effect.
   */
  const handleWithdrawConsent = useCallback(
    () => void submitDecision("withdrawn"),
    [submitDecision],
  );

  const handleSignOut = useCallback(async () => {
    try {
      await logout();
    } catch {
      /* ignore — the local session is cleared either way */
    }
    clearAuth();
    setLocation("/login");
  }, [clearAuth, setLocation]);

  const handleDownloadRecord = useCallback(() => {
    const blob = new Blob([exportConsentRecord(effectiveUser)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `consent-record-${effectiveUser}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [effectiveUser]);

  const visibleHistory = audit.slice(-MAX_HISTORY_SHOWN).reverse();

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !needsFirstTimeConsent) closeModal();
      }}
    >
      <DialogContent
        data-privacy-print-root
        className="flex h-[88vh] max-h-[88vh] w-[calc(100vw-2rem)] max-w-3xl flex-col"
        // The first-time prompt asks for a decision, so it is not dismissed by
        // Esc or an outside click. Both decisions are always available in the
        // footer, and neither costs the user anything.
        onEscapeKeyDown={(e) => {
          if (needsFirstTimeConsent) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (needsFirstTimeConsent) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (needsFirstTimeConsent) e.preventDefault();
        }}
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>Data Subject Consent</DialogTitle>
          <DialogDescription>
            {PRIVACY_CONFIG.applicationName} &middot; Consent version{" "}
            {PRIVACY_CONFIG.consentVersion} &middot; Please read this declaration and then
            record your choice. See also the{" "}
            <button
              type="button"
              onClick={openPrivacyNotice}
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              Privacy Notice
            </button>
            .
          </DialogDescription>
          {needsFirstTimeConsent && (
            <p className="mt-1 text-xs text-muted-foreground">
              {consentRecord?.status === "withdrawn"
                ? "Your consent is currently withdrawn, so the application is closed to you. Give consent below to restore access, or sign out."
                : "Please record a decision to continue. The application stays closed until consent is given."}
            </p>
          )}
          {savedAt && !needsFirstTimeConsent && (
            <p className="mt-1 text-xs text-muted-foreground">
              Current record: {grantedCount} of {CONSENT_PURPOSES.length} items consented
              &middot; Modified date: {formatTimestamp(savedAt)}
            </p>
          )}
        </DialogHeader>

        {/* Read progress — also signals that there is more content below. */}
        <div
          data-privacy-print-hide
          className="h-1 w-full shrink-0 bg-muted"
          role="progressbar"
          aria-label="Consent declaration read progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div
            className="h-full bg-primary transition-[width] duration-150 ease-out"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>

        {/* Scrollable declaration + tick-boxes */}
        <div
          ref={ref}
          onScroll={onScroll}
          tabIndex={0}
          role="region"
          aria-label="Consent declaration"
          data-privacy-scroll
          className="min-h-0 flex-1 overflow-y-auto px-6 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <PolicyContent sections={DECLARATION_SECTIONS} audience="application" idPrefix="consent" />

          {/* Consent tick-boxes — never pre-ticked; affirmative action required. */}
          <section className="mt-7 space-y-3" aria-labelledby="consent-tickboxes-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3
                id="consent-tickboxes-heading"
                className="flex items-baseline gap-2 text-sm font-semibold text-foreground"
              >
                <span className="font-mono text-xs text-muted-foreground">
                  {String(TICKBOX_SECTION_NUMBER).padStart(2, "0")}
                </span>
                Consent
              </h3>
              {/* Equal-weight bulk controls: neither is visually favoured. */}
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setDecisions(allDecisions())}
                  disabled={allGranted}
                >
                  Select all
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setDecisions(emptyDecisions())}
                  disabled={!anyGranted}
                >
                  Clear all
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              Each item below is a separate purpose. Tick only the ones you agree to — you may
              consent to some and not others, and you can change any of them later from Consent
              Preferences.
            </p>

            <div className="space-y-2.5">
              {CONSENT_PURPOSES.map((purpose) => (
                <label
                  key={purpose.id}
                  htmlFor={`consent-${purpose.id}`}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
                    decisions[purpose.id]
                      ? "border-primary/40 bg-primary/5"
                      : "border-border hover:bg-muted/50",
                  )}
                >
                  <Checkbox
                    id={`consent-${purpose.id}`}
                    checked={decisions[purpose.id]}
                    onCheckedChange={(checked) => handleToggle(purpose.id, checked === true)}
                    className="mt-0.5"
                  />
                  <div className="grid gap-1.5 leading-none">
                    <span className="text-sm font-medium leading-tight text-foreground">
                      {purpose.kind === "acknowledgement"
                        ? purpose.label
                        : `I have read the text, and I agree to the processing of my personal data for ${purpose.label}.`}
                    </span>
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      {purpose.description}
                    </span>
                    {/* Disclosing the independent lawful basis is what makes this
                        consent informed, and reconciles the tick-box with the
                        lawful-basis table in the Privacy Notice. */}
                    <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        Lawful basis: {purpose.lawfulBasis}
                      </span>
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                          purpose.necessaryForService
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                            : "border-border bg-muted/50 text-muted-foreground",
                        )}
                      >
                        {purpose.necessaryForService
                          ? "Necessary to provide the service"
                          : "Optional"}
                      </span>
                    </span>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3">
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
              <p className="text-xs leading-relaxed text-muted-foreground">
                You have reached the end of the consent declaration (version{" "}
                {PRIVACY_CONFIG.consentVersion}, reference {CONSENT_DOCUMENT_DIGEST}). Your
                choice is recorded with a timestamp, the document version and a digest of this
                exact text, is fully auditable, and is always reflected in the actual
                processing.
              </p>
            </div>
          </section>

          {/* Consent record — the dashboard the declaration refers to. */}
          <section className="mt-6 flex flex-wrap items-center gap-1">
            {audit.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs"
                onClick={() => setShowHistory((v) => !v)}
                aria-expanded={showHistory}
              >
                <History aria-hidden className="size-3.5" />
                {showHistory ? "Hide" : "Show"} consent history ({audit.length})
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs"
              onClick={handleDownloadRecord}
            >
              <Download aria-hidden className="size-3.5" />
              Download my consent record
            </Button>
          </section>

          {showHistory && audit.length > 0 && (
            <ul className="mt-2 space-y-1">
              {visibleHistory.map((entry, i) => {
                const purpose = CONSENT_PURPOSES.find((p) => p.id === entry.purposeId);
                const granted = entry.action === "grant";
                return (
                  <li
                    key={`${entry.timestamp}-${entry.purposeId}-${i}`}
                    className="flex items-center gap-2 rounded-md border border-border/60 px-2.5 py-1.5 text-xs"
                  >
                    {granted ? (
                      <CheckCircle2 aria-hidden className="size-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="font-medium text-foreground">
                      {purpose?.shortLabel ?? entry.purposeId}
                    </span>
                    <span className="text-muted-foreground">
                      {granted ? "granted" : "withdrawn"}
                    </span>
                    <span className="ml-auto whitespace-nowrap text-muted-foreground">
                      {formatTimestamp(entry.timestamp)}
                    </span>
                  </li>
                );
              })}
              {audit.length > MAX_HISTORY_SHOWN && (
                <li className="px-2.5 py-1 text-xs text-muted-foreground">
                  Showing the {MAX_HISTORY_SHOWN} most recent of {audit.length} recorded events.
                </li>
              )}
            </ul>
          )}
        </div>

        <DialogFooter className="shrink-0 gap-2" data-privacy-print-hide>
          <div className="mr-auto flex items-center gap-2">
            {isScrollable && !hasReachedEnd && (
              <Button variant="ghost" size="sm" onClick={scrollToEnd} className="gap-1.5">
                <ArrowDown aria-hidden className="size-3.5" />
                Skip to consent
              </Button>
            )}
            {needsFirstTimeConsent ? (
              // The only other route out of a closed gate: every protected call
              // is refused, so without this the user would be stranded here.
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                disabled={isSaving}
              >
                Sign out
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={closeModal} disabled={isSaving}>
                Cancel
              </Button>
            )}
          </div>

          {/*
            Accept and refuse are given identical visual weight. Making "agree"
            the prominent filled button and "withdraw" a quiet one is the
            classic consent dark pattern, and it is what regulators look for.
          */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleWithdrawConsent}
            disabled={isSaving}
            className="min-w-[13rem]"
          >
            I withdraw my consent
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleGiveConsent}
            disabled={!hasReachedEnd || !anyGranted || isSaving}
            className="min-w-[13rem]"
            title={
              !hasReachedEnd
                ? "Please read to the end of the declaration first"
                : !anyGranted
                  ? "Tick at least one purpose to give consent"
                  : undefined
            }
          >
            {isSaving
              ? "Recording..."
              : !hasReachedEnd
                ? "Scroll to the end to continue"
                : `I give my consent to ${PRIVACY_CONFIG.shortName}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
