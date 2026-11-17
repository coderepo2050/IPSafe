import { useRef, useState } from "react";
import { IconRefresh } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

export default function HelpGuidePage() {
  const [key, setKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const handleLoad = () => {
    setLoading(false);
  };

  const reload = () => {
    setLoading(true);
    setKey((k) => k + 1);
  };

  return (
    <TooltipProvider>
      {/* fullBleed gives us flex-1 flex-col overflow-hidden from AppLayout */}
      <div className="relative flex flex-col h-full overflow-hidden">

        {/* ── Floating action bar — top-right corner overlay ───────── */}
        <div className="absolute top-2 right-3 z-20 flex items-center gap-2 pointer-events-none">
          <span className="hidden sm:inline pointer-events-auto text-xs text-muted-foreground px-2.5 py-1 rounded-md bg-background/80 backdrop-blur-sm border border-border select-none shadow-sm">
            Read only
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="pointer-events-auto min-w-[8.5rem] justify-center bg-background/80 backdrop-blur-sm shadow-sm"
                onClick={reload}
                disabled={loading}
                aria-label={loading ? "Refreshing help guide" : "Reload help guide"}
              >
                <IconRefresh className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                {loading ? "Refreshing..." : "Refresh"}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">{loading ? "Refreshing help guide..." : "Reload help guide"}</TooltipContent>
          </Tooltip>
        </div>

        {/* ── Loading overlay ──────────────────────────────────────── */}
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-background z-10">
            <LoadingSpinner size="lg" />
          </div>
        )}

        {/* ── iframe — full bleed, no border ──────────────────────── */}
        <iframe
          ref={iframeRef}
          key={key}
          src="/help-guide.html"
          title="TCS AI Context Builder Help Guide"
          className="block w-full flex-1 min-h-0 border-0"
          sandbox="allow-scripts allow-same-origin"
          onLoad={handleLoad}
        />

      </div>
    </TooltipProvider>
  );
}
