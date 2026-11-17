import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { usePrivacyConsent } from "@/contexts/PrivacyConsentContext";
import { CONSENT_FORM_ENABLED } from "@/config/privacyFeatures";

interface PrivacyFooterProps {
  /** Visual variant: "login" renders centered muted links; "app" renders inline compact links */
  variant?: "login" | "app";
  className?: string;
}

/**
 * Shared footer links for Privacy Notice and Consent Preferences.
 * Opens modals via PrivacyConsentContext.
 *
 * A consent decision is stored against the signed-in account, so the consent
 * link is only offered once there is one. The Privacy Notice is static reading
 * and stays available to everyone, including on the login screen.
 *
 * The consent link is additionally gated on CONSENT_FORM_ENABLED, which the
 * audit review turned off — see config/privacyFeatures.ts.
 */
export function PrivacyFooter({ variant = "login", className }: PrivacyFooterProps) {
  const { openPrivacyNotice, openConsent } = usePrivacyConsent();
  const { isAuthenticated } = useAuth();

  const showConsentLink = CONSENT_FORM_ENABLED && isAuthenticated;

  if (variant === "app") {
    return (
      <div className={cn("flex items-center gap-4 text-xs", className)}>
        <button
          type="button"
          onClick={openPrivacyNotice}
          className="text-muted-foreground hover:text-foreground transition-colors underline-offset-2 hover:underline"
        >
          Privacy Notice
        </button>
        {showConsentLink && (
          <>
            <span className="text-muted-foreground/50">|</span>
            <button
              type="button"
              onClick={openConsent}
              className="text-muted-foreground hover:text-foreground transition-colors underline-offset-2 hover:underline"
            >
              Consent Preferences
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className={cn("flex items-center justify-center gap-4 text-xs text-muted-foreground", className)}>
      <button
        type="button"
        onClick={openPrivacyNotice}
        className="hover:text-foreground transition-colors underline-offset-2 hover:underline"
      >
        Privacy Notice
      </button>
      {showConsentLink && (
        <>
          <span className="opacity-50">|</span>
          <button
            type="button"
            onClick={openConsent}
            className="hover:text-foreground transition-colors underline-offset-2 hover:underline"
          >
            Consent Preferences
          </button>
        </>
      )}
    </div>
  );
}
