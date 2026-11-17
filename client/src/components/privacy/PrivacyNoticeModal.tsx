import { useCallback, useEffect, useState } from "react";
import { ArrowDown, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { usePrivacyConsent } from "@/contexts/PrivacyConsentContext";
import { useScrollToEnd } from "@/hooks/useScrollToEnd";
import { PolicyContent, visibleSections } from "@/components/privacy/PolicyContent";
import { PRIVACY_CONFIG, PRIVACY_NOTICE_SECTIONS } from "@/lib/privacyContent";
import { recordNoticeAcknowledgement } from "@/lib/consentStorage";
import { BRAND } from "@/config/branding";

const SECTIONS = visibleSections(PRIVACY_NOTICE_SECTIONS, "both");

/**
 * Privacy Notice modal — displays the full data privacy notice.
 *
 * The body is a real scroll container (not a Radix ScrollArea): the ScrollArea
 * viewport resolves to `height: auto` inside a max-height dialog, so its root
 * simply clipped the overflow and no scrollbar ever appeared. A plain
 * `overflow-y-auto` region picks up the app's native scrollbar styling from
 * index.css and gives us a scroll position to gate the acknowledgement on.
 */
export function PrivacyNoticeModal() {
  const { activeModal, closeModal } = usePrivacyConsent();
  const { username } = useAuth();
  const isOpen = activeModal === "privacy";

  const { ref, onScroll, hasReachedEnd, progress, isScrollable, scrollToEnd, reset } =
    useScrollToEnd<HTMLDivElement>({ enabled: isOpen });

  const [activeSection, setActiveSection] = useState(SECTIONS[0]?.id ?? "");

  // Start each viewing at the top so the progress indicator is honest.
  useEffect(() => {
    if (isOpen) reset();
  }, [isOpen, reset]);

  const handleScroll = useCallback(() => {
    onScroll();

    const container = ref.current;
    if (!container) return;

    // Highlight the section whose heading is closest above the reading line.
    const readingLine = container.getBoundingClientRect().top + 80;
    let current = SECTIONS[0]?.id ?? "";
    for (const section of SECTIONS) {
      const el = document.getElementById(`notice-${section.id}`);
      if (el && el.getBoundingClientRect().top <= readingLine) current = section.id;
    }
    setActiveSection(current);
  }, [onScroll, ref]);

  const jumpTo = useCallback((sectionId: string) => {
    document
      .getElementById(`notice-${sectionId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  /**
   * Record the acceptance and close.
   *
   * With the consent form out of the journey this is the only affirmative act
   * the user performs, so the acknowledgement it writes is the whole record of
   * what they accepted and when.
   */
  const handleAccept = useCallback(() => {
    if (username) recordNoticeAcknowledgement(username);
    closeModal();
  }, [username, closeModal]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) closeModal();
      }}
    >
      <DialogContent
        data-privacy-print-root
        className="flex h-[88vh] max-h-[88vh] w-[calc(100vw-2rem)] max-w-4xl flex-col"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>Privacy Notice</DialogTitle>
          <DialogDescription>
            {BRAND.name} &middot; {PRIVACY_CONFIG.classification} &middot; Version{" "}
            {PRIVACY_CONFIG.noticeVersion} &middot; Effective {PRIVACY_CONFIG.effectiveDate}
          </DialogDescription>
        </DialogHeader>

        {/* Read progress — also the affordance that tells the user there is more below. */}
        <div
          data-privacy-print-hide
          className="h-1 w-full shrink-0 bg-muted"
          role="progressbar"
          aria-label="Privacy notice read progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div
            className="h-full bg-primary transition-[width] duration-150 ease-out"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Section navigator */}
          <nav
            aria-label="Privacy notice sections"
            data-privacy-print-hide
            className="hidden w-56 shrink-0 overflow-y-auto border-r border-border bg-muted/20 py-3 lg:block"
          >
            <ul className="space-y-0.5 px-2">
              {SECTIONS.map((section, i) => (
                <li key={section.id}>
                  <button
                    type="button"
                    onClick={() => jumpTo(section.id)}
                    className={cn(
                      "flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                      activeSection === section.id
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <span className="font-mono text-[10px] opacity-60">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="leading-snug">{section.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {/* Scrollable document body */}
          <div
            ref={ref}
            onScroll={handleScroll}
            tabIndex={0}
            role="region"
            aria-label="Privacy notice content"
            data-privacy-scroll
            className="min-h-0 flex-1 overflow-y-auto px-6 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <PolicyContent sections={SECTIONS} audience="both" idPrefix="notice" />

            <div className="mt-8 flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3">
              <Check aria-hidden className="size-4 shrink-0 text-primary" />
              <p className="text-xs text-muted-foreground">
                You have reached the end of the Privacy Notice (version{" "}
                {PRIVACY_CONFIG.noticeVersion}).
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="shrink-0 gap-2" data-privacy-print-hide>
          <div className="mr-auto flex items-center gap-2">
            {isScrollable && !hasReachedEnd && (
              <Button variant="ghost" size="sm" onClick={scrollToEnd} className="gap-1.5">
                <ArrowDown aria-hidden className="size-3.5" />
                Skip to end
              </Button>
            )}
          </div>

          <Button
            size="sm"
            onClick={handleAccept}
            disabled={!hasReachedEnd}
            title={
              hasReachedEnd
                ? undefined
                : "Please scroll to the end of the notice before accepting"
            }
          >
            {hasReachedEnd ? "I Accept" : "Scroll to the end to continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
