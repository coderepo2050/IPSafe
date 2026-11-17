import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

/**
 * Small fixed badge naming the environment and build this instance is running.
 *
 * Deliberately hidden on production: the badge exists so nobody mistakes QA for
 * production, and a badge on production itself would just be noise. It is also
 * hidden on a developer's own machine, where the terminal already says.
 *
 * Click it to expand the full commit SHA and build time.
 */

interface BuildInfo {
  environment: "development" | "qa" | "uat" | "production" | "local";
  version: string;
  commit: string;
  shortCommit: string;
  buildTime: string;
  expectedPort: number;
  isDeployed: boolean;
}

/** Per-environment colour, chosen so QA and UAT are impossible to confuse at a glance. */
const ENVIRONMENT_STYLES: Record<string, string> = {
  development: "bg-sky-600/90 text-white ring-sky-300/40",
  qa: "bg-amber-600/90 text-white ring-amber-300/40",
  uat: "bg-violet-600/90 text-white ring-violet-300/40",
};

export function EnvironmentBadge() {
  const [expanded, setExpanded] = useState(false);

  const { data } = useQuery<BuildInfo>({
    queryKey: ["/api/version"],
    queryFn: async () => {
      const res = await fetch("/api/version");
      if (!res.ok) throw new Error("Could not read build info");
      return res.json();
    },
    // The answer only changes on redeploy, which restarts the process anyway.
    staleTime: Infinity,
    retry: false,
  });

  if (!data) return null;

  // Production and local machines get no badge - see the comment above.
  const style = ENVIRONMENT_STYLES[data.environment];
  if (!style) return null;

  const formattedBuildTime = data.buildTime
    ? new Date(data.buildTime).toLocaleString()
    : "unknown";

  return (
    <button
      type="button"
      onClick={() => setExpanded((open) => !open)}
      title="Click for full build details"
      aria-label={`Environment: ${data.environment}, version ${data.version}. Click for build details.`}
      className={`fixed bottom-3 left-3 z-[9998] rounded-md px-2.5 py-1 text-xs font-semibold uppercase tracking-wide shadow-lg ring-1 transition-opacity hover:opacity-100 opacity-80 ${style}`}
    >
      {data.environment} · v{data.version}
      {expanded && (
        <span className="ml-2 font-mono text-[10px] normal-case tracking-normal opacity-90">
          {data.shortCommit || "no commit"} · {formattedBuildTime} · :{data.expectedPort}
        </span>
      )}
    </button>
  );
}
