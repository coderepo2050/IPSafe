import { useLocation } from "wouter";
import { GuardrailsProvider, useGuardrails } from "./GuardrailsContext";
import { GuardrailsLayout } from "./GuardrailsLayout";
import { PoliciesListPage } from "./PoliciesListPage";
import { PolicyEditorPage } from "./PolicyEditorPage";
import { TestPolicyPage } from "./TestPolicyPage";
import { AuditEventsPage } from "./AuditEventsPage";
import { CatalogAdminPage } from "./CatalogAdminPage";

export function GuardrailsPage() {
  return (
    <GuardrailsProvider>
      <GuardrailsInner />
    </GuardrailsProvider>
  );
}

function GuardrailsInner() {
  const [location, setLocation] = useLocation();
  const { service } = useGuardrails();

  const handleEdit = (name: string) => {
    setLocation(`/guardrails/policies/${encodeURIComponent(name)}/edit`);
  };

  const isEditor =
    location === "/guardrails/policies/new" ||
    (location.startsWith("/guardrails/policies/") && location !== "/guardrails/policies");

  return (
    <GuardrailsLayout service={service}>
      {location === "/guardrails/policies" && (
        <PoliciesListPage serviceHealthy={service.healthy} onEdit={handleEdit} />
      )}
      {isEditor && (
        <PolicyEditorPage serviceHealthy={service.healthy} catalog={service.catalog} />
      )}
      {location === "/guardrails/test" && (
        <TestPolicyPage serviceHealthy={service.healthy} />
      )}
      {location === "/guardrails/events" && (
        <AuditEventsPage serviceHealthy={service.healthy} catalog={service.catalog} />
      )}
      {location === "/guardrails/catalog-admin" && (
        <CatalogAdminPage />
      )}
    </GuardrailsLayout>
  );
}

export default GuardrailsPage;
