import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { allowedRolesForPath, hasRole } from "@/utils/roleUtils";
import type { Role } from "@/types/auth";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

interface ProtectedRouteProps {
  children: React.ReactNode;
  /**
   * Explicit roles allowed for this route. When omitted, the allowed roles are
   * resolved from the current path via the route access matrix (roleUtils).
   */
  allowedRoles?: Role[];
}

/**
 * Route-level auth + role guard.
 *   - Not authenticated → redirect to /login
 *   - Authenticated but role not allowed → redirect to /403
 *   - While the initial session check is in flight → loading spinner
 */
export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const [location, setLocation] = useLocation();
  const { isAuthenticated, role, loading } = useAuth();

  const effectiveRoles = allowedRoles ?? allowedRolesForPath(location);
  const roleAllowed = isAuthenticated && hasRole(role, effectiveRoles);

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) {
      setLocation("/login");
    } else if (!roleAllowed) {
      setLocation("/403");
    }
  }, [loading, isAuthenticated, roleAllowed, setLocation]);

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated || !roleAllowed) {
    return null;
  }

  return <>{children}</>;
}
