import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { AUTH_UNAUTHORIZED_EVENT } from "@/services/apiClient";
import { authLog } from "@/lib/authLog";

/** sessionStorage flag (not a credential) so /login can show the expiry notice. */
export const SESSION_EXPIRED_FLAG = "cc:session-expired";

/**
 * Global handler for mid-session force-logout. Any 401 from the apiClient
 * dispatches `auth:unauthorized`; here we clear auth state and redirect to
 * /login. Pages with unsaved work should persist it via their own
 * useUnsavedChanges hooks before the redirect lands.
 */
export function SessionExpiredRedirectHandler() {
  const [location, setLocation] = useLocation();
  const { clearAuth, isAuthenticated } = useAuth();

  useEffect(() => {
    const onUnauthorized = () => {
      // Only act if the user currently believes they are logged in — avoids a
      // redundant redirect loop while sitting on a screen that is reachable
      // without a session. A 401 there means "bad credentials", shown inline,
      // not "your session expired".
      if (location === "/login" || location === "/forgot-password") {
        authLog.info("session", "401 on a session-free screen — shown inline, not a redirect", {
          location,
        });
        return;
      }

      authLog.warn("session", "401 received — forcing sign out and redirecting to /login", {
        location,
        wasAuthenticated: isAuthenticated,
      });

      // Notify any listeners (e.g. designer pages) to stash unsaved work.
      window.dispatchEvent(new CustomEvent("auth:stash-unsaved"));

      if (isAuthenticated) {
        try {
          sessionStorage.setItem(SESSION_EXPIRED_FLAG, "1");
        } catch {
          /* ignore storage failures */
        }
      }
      clearAuth();
      setLocation("/login");
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () =>
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
  }, [location, isAuthenticated, clearAuth, setLocation]);

  return null;
}
