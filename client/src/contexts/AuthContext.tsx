import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getMe } from "@/services/authService";
import { CONSENT_REQUIRED_EVENT } from "@/services/apiClient";
import { authLog, describeError } from "@/lib/authLog";
import { queryClient } from "@/lib/queryClient";
import type { MeResponse, Role } from "@/types/auth";

type AuthContextValue = {
  isAuthenticated: boolean;
  username?: string;
  role?: Role;
  loading: boolean;
  /**
   * First-login gates, all read from GET /rbac/me. The login response does not
   * carry them, so they are only known after an identity read.
   *
   * Order: consent → security questions → change password. The backend puts
   * change-password *behind* the consent gate, so consent must be cleared
   * first. It does NOT block anything while security questions are
   * outstanding, so the UI alone enforces that step and its place in the order.
   */
  consentRequired: boolean;
  mustSetSecurityQuestions: boolean;
  mustChangePassword: boolean;
  /** Re-check the session via GET /rbac/me. Returns the identity or null. */
  refresh: () => Promise<MeResponse | null>;
  /** Set identity locally after a successful login (avoids an extra /me call). */
  setIdentity: (identity: MeResponse) => void;
  /** Clear local auth state (used on logout / forced 401). */
  clearAuth: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentityState] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);
  const consentRefreshInFlight = useRef(false);

  const refresh = useCallback(async (): Promise<MeResponse | null> => {
    try {
      const me = await getMe();
      if (mounted.current) setIdentityState(me);
      // State the resulting gate in one line, so the console says which screen
      // the user should be seeing next and why.
      authLog.info(
        "gate",
        me.consent_required
          ? "consent gate OPEN — consent screen must be shown"
          : me.must_set_security_questions
            ? "security-questions gate OPEN — setup dialog must be shown"
            : me.must_change_password
              ? "password gate OPEN — forced change must be shown"
              : "no gates — application is reachable",
        {
          consent_required: me.consent_required,
          must_set_security_questions: me.must_set_security_questions,
          must_change_password: me.must_change_password,
        },
      );
      return me;
    } catch (err) {
      // 401 or network error → treat as not authenticated.
      if (mounted.current) setIdentityState(null);
      authLog.warn("identity", "identity unavailable; treating as signed out", {
        ...describeError(err),
      });
      return null;
    }
  }, []);

  const setIdentity = useCallback((next: MeResponse) => {
    setIdentityState(next);
  }, []);

  const clearAuth = useCallback(() => {
    authLog.info("session", "local auth state cleared");
    setIdentityState(null);
    // KA-14: the Knowledge Assistant demo-user sign-in ends with the CB login.
    fetch("/api/chat/logout", { method: "POST", credentials: "include" }).catch(() => {});
    queryClient.removeQueries({ queryKey: ["chat"] });
    queryClient.removeQueries({ queryKey: ["chat-admin"] });
  }, []);

  // Session check on app load.
  useEffect(() => {
    mounted.current = true;
    (async () => {
      await refresh();
      if (mounted.current) setLoading(false);
    })();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  // A protected call refused with `consent_required` means the server-side
  // status changed under us — the user withdrew here, in another tab, or the
  // session predates the consent gate. Re-read identity so `consentRequired`
  // flips and the consent screen opens.
  //
  // A gated page fires many queries at once and every one of them comes back
  // 403, so this is guarded twice: it does nothing once the flag is already
  // set, and it never runs two identity reads concurrently. Without the guard a
  // single blocked screen would produce one /rbac/me call per failed query.
  useEffect(() => {
    const onConsentRequired = () => {
      if (identity?.consent_required === true) return;
      if (consentRefreshInFlight.current) return;
      authLog.warn(
        "gate",
        "a protected call was refused with consent_required — re-reading identity",
      );
      consentRefreshInFlight.current = true;
      void refresh().finally(() => {
        consentRefreshInFlight.current = false;
      });
    };
    window.addEventListener(CONSENT_REQUIRED_EVENT, onConsentRequired);
    return () =>
      window.removeEventListener(CONSENT_REQUIRED_EVENT, onConsentRequired);
  }, [refresh, identity?.consent_required]);

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated: identity !== null,
      username: identity?.username,
      role: identity?.role,
      loading,
      consentRequired: identity?.consent_required === true,
      mustSetSecurityQuestions: identity?.must_set_security_questions === true,
      mustChangePassword: identity?.must_change_password === true,
      refresh,
      setIdentity,
      clearAuth,
    }),
    [identity, loading, refresh, setIdentity, clearAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
