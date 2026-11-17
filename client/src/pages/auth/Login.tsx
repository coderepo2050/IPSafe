import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconView, IconHide, IconLoading, IconAlert } from "@/lib/icons";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { login as loginRequest } from "@/services/authService";
import { ApiError } from "@/services/apiClient";
import { authLog, describeError } from "@/lib/authLog";
import { SESSION_EXPIRED_FLAG } from "@/components/auth/SessionExpiredRedirectHandler";
import { BRAND } from "@/config/branding";
import { PrivacyFooter } from "@/components/layout/PrivacyFooter";
import { MAX_PASSWORD_LENGTH, MAX_USERNAME_LENGTH } from "@/lib/passwordPolicy";

export default function Login() {
  const [, setLocation] = useLocation();
  const { isAuthenticated, loading, setIdentity, refresh } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    username: "",
    password: "",
  });

  // If the user was force-logged-out mid-session, show a notice once.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_EXPIRED_FLAG) === "1") {
        setSessionExpired(true);
        sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Already authenticated → redirect away from the login screen.
  useEffect(() => {
    if (!loading && isAuthenticated) {
      setLocation("/");
    }
  }, [loading, isAuthenticated, setLocation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSessionExpired(false);

    if (!formData.username.trim() || !formData.password) {
      authLog.warn("login", "blocked before sending: missing username or password");
      setError("Username and password are required.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await loginRequest(formData.username, formData.password);
      // The login payload carries no first-login flags, so seed identity with
      // what it does return, then read /rbac/me for `consent_required`,
      // `must_set_security_questions` and `must_change_password`. Without the
      // refresh the gates never open.
      setIdentity({
        username: res.username,
        role: res.role,
        must_set_security_questions: false,
        must_change_password: false,
        consent_required: false,
      });
      await refresh();
      toast({
        title: "Welcome back!",
        description: "You have successfully signed in.",
      });
      setLocation("/");
    } catch (err) {
      let message = "Something went wrong. Please try again.";
      if (err instanceof ApiError) {
        if (err.status === 401) {
          message = "Invalid username or password.";
        } else if (err.status === 429) {
          message = "Too many attempts. Please try again shortly.";
        } else if (err.status >= 500) {
          message = "Server error. Please try again later.";
        } else {
          message = err.detail;
        }
      }
      authLog.warn("login", "sign in failed", {
        username: formData.username,
        shown: message,
        ...describeError(err),
      });
      setError(message);
      toast({
        title: "Authentication failed",
        description: message,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    // Credential screen: the native right-click menu is suppressed across the
    // whole form, not just outside the inputs.
    <div
      className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-background to-primary/5 p-4"
      data-no-context-menu
    >
      <div className="w-full max-w-md animate-in space-y-8 duration-700 fade-in slide-in-from-bottom-4">
        {/* Logo Space */}
        <div className="space-y-4 text-center">
          <div className="flex justify-center">
            <div className="flex h-20 w-20 items-center justify-center">
              <img src="/logo.png" alt={BRAND.name} className="max-h-full max-w-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
          </div>
        </div>

        {/* Login Form */}
        <Card variant="elevated" className="border-0 bg-card/95 backdrop-blur-sm">
          <CardHeader className="space-y-1 pb-6">
            {/* Brand Name */}
            <div className="mb-4 text-center">
              <h1 className="text-3xl font-bold tracking-tight text-foreground">
                {BRAND.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{BRAND.tagline}</p>
            </div>
            <CardTitle className="text-center text-2xl font-semibold">Welcome Back</CardTitle>
            <CardDescription className="text-center">
              Sign in to access your workspace
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Session expired notice */}
              {sessionExpired && !error && (
                <div className="flex animate-in items-center gap-2 rounded-xl border border-amber-300/40 bg-amber-50 p-3 text-sm text-amber-800 duration-300 fade-in slide-in-from-top-2 dark:bg-amber-500/10 dark:text-amber-300">
                  <IconAlert className="h-4 w-4 shrink-0" />
                  <span>Your session has expired. Please log in again.</span>
                </div>
              )}

              {/* Error Message */}
              {error && (
                <div className="flex animate-in items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive duration-300 fade-in slide-in-from-top-2">
                  <IconAlert className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <Label htmlFor="username" variant="form">Username</Label>
                <Input
                  id="username"
                  type="text"
                  autoComplete="username"
                  variant="modern"
                  placeholder="Enter your userid"
                  value={formData.username}
                  onChange={(e) => {
                    setFormData({
                      ...formData,
                      username: e.target.value.slice(0, MAX_USERNAME_LENGTH),
                    });
                    setError("");
                  }}
                  maxLength={MAX_USERNAME_LENGTH}
                  required
                  disabled={isLoading}
                  data-testid="input-username"
                />
              </div>

              <div className="space-y-2.5">
                <Label htmlFor="password" variant="form">Password</Label>
                <div className="relative w-full">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    variant="modern"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={(e) => {
                      setFormData({
                        ...formData,
                        password: e.target.value.slice(0, MAX_PASSWORD_LENGTH),
                      });
                      setError("");
                    }}
                    maxLength={MAX_PASSWORD_LENGTH}
                    required
                    disabled={isLoading}
                    className="pr-12"
                    data-testid="input-password"
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 z-10 -translate-y-1/2 border-none bg-transparent p-0 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPassword(!showPassword)}
                    disabled={isLoading}
                    data-testid="toggle-password-visibility"
                    tabIndex={-1}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <IconHide className="h-5 w-5 transition-colors" />
                    ) : (
                      <IconView className="h-5 w-5 transition-colors" />
                    )}
                  </button>
                </div>
              </div>

              {/* Remember me is still a placeholder; the account recovery link is live. */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="remember"
                    className="h-4 w-4 cursor-not-allowed rounded border-input text-primary opacity-50 transition-colors"
                    disabled
                    title="Coming soon"
                  />
                  <label htmlFor="remember" className="cursor-not-allowed text-sm text-muted-foreground opacity-50">
                    Remember me
                  </label>
                </div>
                <button
                  type="button"
                  className="text-sm font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
                  onClick={() => setLocation("/forgot-password")}
                  disabled={isLoading}
                  data-testid="link-forgot-password"
                >
                  Forgot password?
                </button>
              </div>

              {/* Sign In Button with extra top spacing */}
              <div className="pt-4">
                <Button
                  type="submit"
                  variant="brand"
                  size="xl"
                  className="w-full font-medium transition-transform hover:scale-[1.01]"
                  disabled={isLoading}
                  data-testid="button-signin"
                >
                  {isLoading ? (
                    <>
                      <IconLoading className="mr-2 h-4 w-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    "Sign In"
                  )}
                </Button>
              </div>

            </form>
          </CardContent>
        </Card>

        {/* Privacy & Consent footer links */}
        <PrivacyFooter variant="login" className="pt-2" />

      </div>
    </div>
  );
}
