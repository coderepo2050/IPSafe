import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/hooks/use-toast";
import { IconTest, IconSend, IconWarning, IconShield, IconCheck } from "@/lib/icons";
import type { GuardrailPolicy, TestResult } from "./types";
import {
  getGuardrailPolicy,
  listGuardrailPolicies,
  testGuardrailPolicy,
} from "./guardrailsApi";
import { useGuardrails } from "./GuardrailsContext";
import { checkMeta } from "./checkMeta";
import { normalizeLoadedPolicy, rollupVerdict, toTestPolicy, type OverallVerdict } from "./guardrailsCatalog";
import { SectionHeader } from "./components/SectionHeader";

/** Ready-made inputs so a tester can exercise each V1 check in one click. */
const SAMPLE_TEXTS: { label: string; text: string }[] = [
  { label: "PII", text: "Please email jane.doe@example.com or call +1 415 555 0100 about the claim." },
  { label: "Secret", text: "Use key AKIAIOSFODNN7EXAMPLE to reach the bucket." },
  { label: "Mixed", text: "email jane@example.com — confidential AKIAIOSFODNN7EXAMPLE" },
  { label: "Clean", text: "What is the refund policy for annual plans?" },
];

const VERDICT_UI: Record<OverallVerdict, { label: string; help: string; box: string; icon: typeof IconShield }> = {
  blocked: {
    label: "Blocked",
    help: "A block check matched — this request would be stopped.",
    box: "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
    icon: IconShield,
  },
  redacted: {
    label: "Redacted",
    help: "Matching content is hidden and the rest goes through. Only block checks stop a request.",
    box: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
    icon: IconWarning,
  },
  allowed: {
    label: "Allowed",
    help: "No check matched — the text goes through unchanged.",
    box: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
    icon: IconCheck,
  },
};

interface TestPolicyPageProps {
  serviceHealthy: boolean;
}

/** Compact, human-readable summary of a check's config so the tester can
 *  confirm what each check is actually configured to catch. */
function summarizeConfig(config: Record<string, unknown> = {}): string {
  const list = (v: unknown) =>
    Array.isArray(v) && v.length ? v.join(", ") : "any (defaults)";
  if ("entities" in config) return `entities: ${list(config.entities)}`;
  if ("terms" in config) return `terms: ${list(config.terms)}`;
  if ("extra_patterns" in config) return `extra patterns: ${list(config.extra_patterns)}`;
  if ("threshold" in config) return `threshold: ${String(config.threshold)}`;
  if ("schema" in config) return "json schema";
  return "";
}

export function TestPolicyPage({ serviceHealthy }: TestPolicyPageProps) {
  const { draft } = useGuardrails();
  const { toast } = useToast();
  const [savedPolicies, setSavedPolicies] = useState<{ name: string; description?: string }[]>([]);
  const [selectedPolicy, setSelectedPolicy] = useState<string>("__draft__");
  const [policy, setPolicy] = useState<GuardrailPolicy | null>(null);
  const [loadingPolicy, setLoadingPolicy] = useState(false);
  const [text, setText] = useState(
    "email jane@example.com — confidential AKIAIOSFODNN7EXAMPLE",
  );
  const [direction, setDirection] = useState<"input" | "output">("input");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<TestResult[] | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listGuardrailPolicies()
      .then((res) => {
        setSavedPolicies(res.profiles || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedPolicy === "__draft__") {
      setPolicy(draft);
      return;
    }
    setLoadingPolicy(true);
    getGuardrailPolicy(selectedPolicy)
      .then((p) => setPolicy(normalizeLoadedPolicy(p, selectedPolicy)))
      .catch((e) => {
        setError(e.message);
        setPolicy(null);
      })
      .finally(() => setLoadingPolicy(false));
  }, [selectedPolicy, draft]);

  const verdictColor = (verdict: string) => {
    switch (verdict.toLowerCase()) {
      case "blocked":
        return "bg-red-100 text-red-700 border-red-300 dark:bg-red-950 dark:text-red-300 dark:border-red-800";
      case "allowed":
        return "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800";
      default:
        return "bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800";
    }
  };

  const runTest = async () => {
    if (!policy) {
      setError("Select a policy to test.");
      return;
    }
    if (!text.trim()) {
      setError("Enter some test text to evaluate.");
      return;
    }
    if (activeChecks.length === 0) {
      setError(
        `The selected policy has no checks for the ${direction === "input" ? "Request" : "Response"} direction — switch direction or pick another policy.`,
      );
      return;
    }
    setRunning(true);
    setError(null);
    setResults(null);
    setRawResponse(null);
    try {
      const res = await testGuardrailPolicy({ policy: toTestPolicy(policy), direction, text });
      setResults(Array.isArray(res.results) ? res.results : []);
      setRawResponse(res);
    } catch (e: any) {
      setError(e.message || "Test failed");
      toast({ title: "Test failed", description: e.message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  // Checks that apply to the selected direction — what this test actually
  // exercises. Checks set to "both" apply to either direction.
  const activeChecks = useMemo(
    () =>
      (policy?.config?.checks || []).filter(
        (c) => c.direction === direction || c.direction === "both",
      ),
    [policy, direction],
  );

  // One headline for all checks: Blocked > Redacted > Allowed (GRD-20/21).
  const overallVerdict = useMemo(() => rollupVerdict(results), [results]);
  const verdictUi = VERDICT_UI[overallVerdict];
  const VerdictIcon = verdictUi.icon;

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={IconTest}
        title="Test Policy"
        description="Dry-run a saved policy or your editor draft against sample text. Nothing is stored in the Guardrail Feed."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Input</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="policy-select">Policy under test</Label>
              <Select
                value={selectedPolicy}
                onValueChange={setSelectedPolicy}
                disabled={!serviceHealthy}
              >
                <SelectTrigger id="policy-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__draft__">Current editor draft</SelectItem>
                  {savedPolicies.map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {loadingPolicy && <LoadingSpinner size="sm" />}
            </div>

            <div className="space-y-2">
              <Label htmlFor="direction">Simulate</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as "input" | "output")}>
                <SelectTrigger id="direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="input">Request</SelectItem>
                  <SelectItem value="output">Response</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 rounded-md border bg-muted/40 p-3">
              <p className="text-xs font-medium text-muted-foreground">
                Checks applied for {direction === "input" ? "Request" : "Response"}
              </p>
              {activeChecks.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-amber-600">
                  <IconWarning className="h-3.5 w-3.5" />
                  This policy has no <strong>{direction}</strong> checks — nothing will be evaluated. Switch direction or add a check.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {activeChecks.map((c, i) => {
                    const meta = checkMeta(c.check_type);
                    const Icon = meta.icon;
                    return (
                      <div key={`${c.check_type}-${i}`} className="flex flex-wrap items-center gap-1.5">
                        <span className={cn("flex h-5 w-5 items-center justify-center rounded", meta.bg)}>
                          <Icon className={cn("h-3 w-3", meta.text)} />
                        </span>
                        <Badge variant="secondary" className="text-xs">
                          {c.check_type} · {c.mode}
                        </Badge>
                        <span className="text-xs text-muted-foreground">{summarizeConfig(c.config)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="test-text">Test text</Label>
                <div className="flex flex-wrap gap-1" aria-label="Sample texts">
                  {SAMPLE_TEXTS.map((s) => (
                    <Button
                      key={s.label}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setText(s.text)}
                    >
                      {s.label}
                    </Button>
                  ))}
                </div>
              </div>
              <Textarea
                id="test-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    if (!running && serviceHealthy && policy) runTest();
                  }
                }}
                rows={6}
                placeholder="Enter sample text to evaluate..."
              />
              <p className="text-xs text-muted-foreground">Ctrl+Enter runs the test.</p>
            </div>

            <Button
              onClick={runTest}
              disabled={running || !serviceHealthy || !policy}
              className="w-full"
            >
              {running ? <LoadingSpinner className="mr-2 h-4 w-4" /> : <IconSend className="mr-2 h-4 w-4" />}
              Run test
            </Button>

            {error && (
              <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive flex items-center gap-2">
                <IconWarning className="h-4 w-4" />
                {error}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Result</CardTitle>
            {results && rawResponse != null && (
              <Button variant="ghost" size="sm" onClick={() => setShowRaw((v) => !v)}>
                {showRaw ? "Hide raw" : "Show raw"}
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {results ? (
              <div className="space-y-4">
                <div className={cn("flex items-start gap-3 rounded-lg border p-4", verdictUi.box)} role="status">
                  <VerdictIcon className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide opacity-80">Overall verdict</p>
                    <p className="text-lg font-semibold leading-tight">{verdictUi.label}</p>
                    <p className="mt-0.5 text-xs opacity-90">{verdictUi.help}</p>
                  </div>
                </div>

                {results.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    The service returned no per-check results. Verify the policy has checks for the
                    selected direction, or inspect the raw response.
                  </p>
                )}

                {results.map((result, idx) => (
                  <div key={idx} className="space-y-2 rounded-md border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={cn("text-xs", verdictColor(result.verdict))}>
                        {result.verdict}
                      </Badge>
                      {result.check_type && (
                        <span className="text-sm font-medium">{result.check_type}</span>
                      )}
                      {result.direction && (
                        <span className="text-xs text-muted-foreground">({result.direction})</span>
                      )}
                    </div>
                    {result.reason && (
                      <div className="text-sm">
                        <span className="text-muted-foreground">Reason:</span> {result.reason}
                      </div>
                    )}
                    {Array.isArray(result.matched) && result.matched.length > 0 && (
                      <div className="text-sm">
                        <span className="text-muted-foreground">Matched:</span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {result.matched.map((m, i) => (
                            <Badge key={i} variant="secondary" className="font-mono text-xs">
                              {m}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                    {result.redacted && (
                      <div className="text-sm">
                        <span className="text-muted-foreground">Sanitized output:</span>
                        <div className="mt-1 rounded bg-muted p-2 font-mono text-xs break-words">{result.redacted}</div>
                      </div>
                    )}
                    {(result.latency_ms !== undefined || result.request_id) && (
                      <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                        {result.latency_ms !== undefined && <span>Latency: {result.latency_ms}ms</span>}
                        {result.request_id && <span>Request ID: {result.request_id}</span>}
                      </div>
                    )}
                  </div>
                ))}

                {showRaw && (
                  <div className="text-sm">
                    <span className="text-muted-foreground">Raw response:</span>
                    <pre className="mt-1 max-h-80 overflow-auto rounded bg-muted p-2 font-mono text-xs">
                      {JSON.stringify(rawResponse, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-12 text-sm text-muted-foreground">
                <IconTest className="mx-auto h-8 w-8 mb-3 opacity-50" />
                Run a test to see the verdict here.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default TestPolicyPage;
