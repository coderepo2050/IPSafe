import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getConsent, setConsent } from "@/services/authService";
import { authLog, describeError } from "@/lib/authLog";
import { CONSENT_FORM_ENABLED } from "@/config/privacyFeatures";
import type { ConsentStatus, ConsentStatusResponse } from "@/types/auth";

type ModalType = "privacy" | "consent" | null;

interface PrivacyConsentContextValue {
  /** Which modal is currently open */
  activeModal: ModalType;
  /** Open the privacy notice modal */
  openPrivacyNotice: () => void;
  /** Open the consent preferences modal */
  openConsent: () => void;
  /** Close any open modal */
  closeModal: () => void;
  /**
   * Whether the consent gate is blocking the application. Mirrors
   * `consent_required` from the identity endpoint — server state, not local.
   */
  needsFirstTimeConsent: boolean;
  /** The stored decision and its timestamp, or nulls when none was ever recorded. */
  consentRecord: ConsentStatusResponse | null;
  /** Record a decision server-side, then re-read identity so the gate updates. */
  recordConsent: (status: ConsentStatus) => Promise<void>;
}

const PrivacyConsentContext = createContext<PrivacyConsentContextValue | undefined>(undefined);

/**
 * Consent state, owned by the server.
 *
 * The backend stores one status per user (`accepted` / `withdrawn` plus a
 * timestamp) and refuses every protected endpoint with
 * `403 {"detail":"consent_required"}` until the status is `accepted`. The
 * identity endpoint reports the same condition as `consent_required`, which is
 * what this provider gates on — the browser record is no longer authoritative.
 *
 * Since the audit review the consent form is no longer part of the journey
 * (CONSENT_FORM_ENABLED, config/privacyFeatures.ts). The server gate is left
 * wired up on purpose: while the backend still answers `consent_required` the
 * form has to stay reachable, because it is the only way a blocked user can
 * clear the block. Once the backend stops gating, this never fires and the form
 * is effectively gone.
 */
export function PrivacyConsentProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, consentRequired, refresh } = useAuth();
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [consentRecord, setConsentRecord] = useState<ConsentStatusResponse | null>(null);

  const needsFirstTimeConsent = isAuthenticated && consentRequired;

  // Read the stored decision so the modal can show what is on file. Reachable
  // while the gate is closed, which is what lets a blocked user see and change
  // their own status.
  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated) {
      setConsentRecord(null);
      return;
    }
    (async () => {
      try {
        const record = await getConsent();
        if (!cancelled) setConsentRecord(record);
      } catch (err) {
        // Non-fatal: the gate itself is driven by `consent_required`, so a
        // failed read only costs the "last updated" line in the modal.
        if (!cancelled) setConsentRecord(null);
        authLog.warn("consent", "could not read stored consent status", describeError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, consentRequired]);

  // The gate is not dismissible: while consent is outstanding the consent modal
  // is the only thing the user can reach, because every other call is refused.
  useEffect(() => {
    if (needsFirstTimeConsent) {
      authLog.info("consent", "consent gate is closed — opening the consent screen");
      setActiveModal("consent");
    } else if (!isAuthenticated) {
      setActiveModal(null);
    }
  }, [needsFirstTimeConsent, isAuthenticated]);

  const openPrivacyNotice = useCallback(() => setActiveModal("privacy"), []);

  // A no-op while the consent form is out of the journey. The one exception is
  // a closed server gate: there the form is the user's only way out, so it
  // still opens.
  const openConsent = useCallback(() => {
    if (!CONSENT_FORM_ENABLED && !needsFirstTimeConsent) return;
    setActiveModal("consent");
  }, [needsFirstTimeConsent]);

  const closeModal = useCallback(() => {
    // While the gate is open the user must not reach the app without a
    // decision. Closing the Privacy Notice therefore returns to the consent
    // modal rather than dismissing everything.
    if (needsFirstTimeConsent) {
      setActiveModal("consent");
      return;
    }
    setActiveModal(null);
  }, [needsFirstTimeConsent]);

  const recordConsent = useCallback(
    async (status: ConsentStatus) => {
      authLog.info("consent", `user chose "${status}"`);
      const record = await setConsent(status);
      setConsentRecord(record);
      // Re-read identity so `consent_required` reflects the new status: an
      // acceptance opens the app, a withdrawal closes it again.
      await refresh();
      if (status === "accepted") setActiveModal(null);
      authLog.info(
        "consent",
        status === "accepted"
          ? "consent accepted — application unblocked"
          : "consent withdrawn — application blocked until consent is given again",
        { decided_at: record.decided_at },
      );
    },
    [refresh],
  );

  const value = useMemo<PrivacyConsentContextValue>(
    () => ({
      activeModal,
      openPrivacyNotice,
      openConsent,
      closeModal,
      needsFirstTimeConsent,
      consentRecord,
      recordConsent,
    }),
    [
      activeModal,
      openPrivacyNotice,
      openConsent,
      closeModal,
      needsFirstTimeConsent,
      consentRecord,
      recordConsent,
    ],
  );

  return (
    <PrivacyConsentContext.Provider value={value}>
      {children}
    </PrivacyConsentContext.Provider>
  );
}

export function usePrivacyConsent(): PrivacyConsentContextValue {
  const ctx = useContext(PrivacyConsentContext);
  if (!ctx) {
    throw new Error("usePrivacyConsent must be used within a PrivacyConsentProvider");
  }
  return ctx;
}
