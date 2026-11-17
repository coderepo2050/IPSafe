import { IconAlert } from "@/lib/icons";

/**
 * Required VERBATIM by the backend (consumer-app-access-ui Ask 3, wording updated
 * 2026-09-18 by document-security-api-indicator). Do not paraphrase or soften:
 * the grant controls which APIs the credential reaches, never which documents
 * inside one, and on an enforcing API the filtering is only as trustworthy as
 * the calling application.
 */
export const CONSUMER_CREDENTIAL_WARNING =
  "On a search API that enforces document-level security, this credential reads only what the groups it asserts allow — and it can assert any groups, because ContextBuilder does not verify them. On an API that does not enforce, it reads that API's full corpus, unfiltered. Check each API's document-security label before granting.";

export function ConsumerCredentialWarning() {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        On a search API that enforces document-level security, this credential reads only what the groups it
        asserts allow — and it can assert <strong>any</strong> groups, because ContextBuilder does not verify
        them. On an API that does not enforce, it reads that API's full corpus, unfiltered. Check each API's
        document-security label before granting.
      </p>
    </div>
  );
}
