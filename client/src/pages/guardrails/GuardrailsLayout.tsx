import { useMemo } from "react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { IconShield, IconWarning, IconCheck, IconSliders } from "@/lib/icons";
import type { GuardrailCatalog } from "./types";
import { mergeCatalog } from "./guardrailsCatalog";
import { checkMeta } from "./checkMeta";
import { Hint } from "./components/Hint";

export type GuardrailsSubPage = "policies" | "editor" | "test" | "events" | "catalog-admin";

// Labels match the GUARDRAILS sidebar menu so users see one name per page.
const NAV_TABS: { label: string; path: string }[] = [
  { label: "Policies", path: "/guardrails/policies" },
  { label: "Test Policy", path: "/guardrails/test" },
  { label: "Guardrail Feed", path: "/guardrails/events" },
  { label: "Catalog Admin", path: "/guardrails/catalog-admin" },
];

interface GuardrailsLayoutProps {
  service: {
    loading: boolean;
    healthy: boolean;
    catalog: GuardrailCatalog | null;
  };
  children: React.ReactNode;
}

export function GuardrailsLayout({ service, children }: GuardrailsLayoutProps) {
  const [location, setLocation] = useLocation();
  const engines = useMemo(() => mergeCatalog(service.catalog), [service.catalog]);

  return (
    <div className="flex flex-col gap-4">
      {/* Header — title, service status and check catalog combined */}
      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between md:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <IconShield className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Guardrails</h1>
              <p className="text-sm text-muted-foreground">
                ContextCraft Classification Hub — define, test, and audit guardrail policies
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:shrink-0">
            {service.loading ? (
              <Skeleton className="h-7 w-32 rounded-full" />
            ) : (
              <span
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium",
                  service.healthy
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
                    : "border-destructive/30 bg-destructive/10 text-destructive",
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    service.healthy ? "bg-emerald-500" : "bg-destructive",
                  )}
                />
                {service.healthy ? (
                  <>
                    <IconCheck className="h-4 w-4" />
                    Service connected
                  </>
                ) : (
                  <>
                    <IconWarning className="h-4 w-4" />
                    Service offline
                  </>
                )}
              </span>
            )}
          </div>
        </div>
        {/* Navigation tabs */}
        <nav className="flex overflow-x-auto border-t">
          {NAV_TABS.map((tab) => {
            const active =
              tab.path === "/guardrails/policies"
                ? location === tab.path || location.startsWith("/guardrails/policies/")
                : location === tab.path;
            return (
              <button
                key={tab.path}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setLocation(tab.path)}
                className={cn(
                  "whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Catalog chips strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-t bg-muted/30 px-4 py-2 md:px-5">
          <span className="mr-1 text-xs font-medium text-muted-foreground">
            Checks {engines.length > 0 ? `(${engines.length}):` : "— service offline"}
          </span>
          {engines.map((e) => {
            const m = checkMeta(e.check_type);
            const Icon = m.icon;
            return (
              <Hint key={e.check_type} content={e.description || e.summary || e.check_type}>
                <Badge
                  variant="outline"
                  className="cursor-default gap-1 bg-background text-xs font-medium"
                  tabIndex={0}
                >
                  <Icon className={cn("h-3 w-3", m.text)} />
                  {e.label || e.check_type}
                </Badge>
              </Hint>
            );
          })}
        </div>
      </div>

      {!service.healthy && !service.loading && (
        <Alert variant="destructive">
          <IconWarning className="h-4 w-4" />
          <AlertTitle>Guardrail service is offline</AlertTitle>
          <AlertDescription>
            Save and test require the live service. Check your <code>GUARDRAIL_API_BASE_URL</code> configuration.
          </AlertDescription>
        </Alert>
      )}

      <div>{children}</div>
    </div>
  );
}

export default GuardrailsLayout;
