import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import type { GuardrailPolicy, GuardrailCatalog } from "./types";
import { defaultPolicy } from "./guardrailsCatalog";
import {
  fetchGuardrailsCatalog,
  fetchGuardrailsHealth,
  guardrailsLog,
} from "./guardrailsApi";

interface ServiceState {
  loading: boolean;
  healthy: boolean;
  catalog: GuardrailCatalog | null;
}

interface GuardrailsContextValue {
  draft: GuardrailPolicy;
  setDraft: (policy: GuardrailPolicy) => void;
  resetDraft: () => void;
  hasUnsavedChanges: boolean;
  setHasUnsavedChanges: (value: boolean) => void;
  /** Service health + check catalog (drives the "Service: connected/offline" strip). */
  service: ServiceState;
  /** Re-check service health and reload the check catalog. */
  refreshHealth: () => Promise<void>;
}

const GuardrailsContext = createContext<GuardrailsContextValue | null>(null);

export function GuardrailsProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<GuardrailPolicy>(defaultPolicy());
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [service, setService] = useState<ServiceState>({
    loading: true,
    healthy: false,
    catalog: null,
  });

  const resetDraft = useCallback(() => {
    setDraft(defaultPolicy());
    setHasUnsavedChanges(false);
  }, []);

  const refreshHealth = useCallback(async () => {
    setService((prev) => ({ ...prev, loading: true }));
    const [health, catalog] = await Promise.all([
      fetchGuardrailsHealth(),
      fetchGuardrailsCatalog(),
    ]);
    const healthy = health.enabled && health.status !== "offline";
    guardrailsLog("health", `service ${healthy ? "connected" : "offline"}`, {
      enabled: health.enabled,
      status: health.status,
      catalogEnabled: catalog.enabled,
      engines: catalog.engines?.length ?? 0,
    });
    setService({ loading: false, healthy, catalog });
  }, []);

  useEffect(() => {
    refreshHealth();
    const id = setInterval(refreshHealth, 30000);
    return () => clearInterval(id);
  }, [refreshHealth]);

  const value = useMemo<GuardrailsContextValue>(
    () => ({
      draft,
      setDraft,
      resetDraft,
      hasUnsavedChanges,
      setHasUnsavedChanges,
      service,
      refreshHealth,
    }),
    [draft, hasUnsavedChanges, resetDraft, service, refreshHealth],
  );

  return (
    <GuardrailsContext.Provider value={value}>
      {children}
    </GuardrailsContext.Provider>
  );
}

export function useGuardrails() {
  const ctx = useContext(GuardrailsContext);
  if (!ctx) {
    throw new Error("useGuardrails must be used within GuardrailsProvider");
  }
  return ctx;
}

export default GuardrailsProvider;
