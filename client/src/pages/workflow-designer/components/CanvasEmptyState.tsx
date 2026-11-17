import { Layers, MousePointer2, ArrowRight, GripVertical } from 'lucide-react';

interface CanvasEmptyStateProps {
  registryLoaded: boolean;
  paletteVisible: boolean;
  onShowPalette: () => void;
}

export default function CanvasEmptyState({
  registryLoaded,
  paletteVisible,
  onShowPalette,
}: CanvasEmptyStateProps) {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10">
      <div className="flex flex-col items-center gap-5 max-w-sm text-center">
        {/* Icon cluster */}
        <div className="relative w-20 h-20">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-primary/10 to-primary/5 border border-primary/15 shadow-inner" />
          <div className="absolute inset-0 flex items-center justify-center">
            <Layers className="w-9 h-9 text-primary/40" strokeWidth={1.5} />
          </div>
          {/* Decorative mini nodes */}
          <div className="absolute -top-2 -right-2 w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center shadow-sm">
            <div className="w-2 h-2 rounded-sm bg-blue-500" />
          </div>
          <div className="absolute -bottom-2 -left-2 w-7 h-7 rounded-lg bg-violet-100 dark:bg-violet-900/40 border border-violet-200 dark:border-violet-800 flex items-center justify-center shadow-sm">
            <div className="w-2 h-2 rounded-full bg-violet-500" />
          </div>
        </div>

        {/* Heading */}
        <div>
          <h3 className="text-base font-semibold text-foreground/80 mb-1">
            Empty Canvas
          </h3>
          <p className="text-sm text-muted-foreground/70 leading-relaxed">
            {registryLoaded
              ? 'Build your workflow by dragging nodes from the palette on the left.'
              : 'Loading node registry…'}
          </p>
        </div>

        {/* Steps hint */}
        {registryLoaded && (
          <div className="flex flex-col gap-2 text-left w-full pointer-events-auto">
            <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-muted/40 border border-border/50">
              <div className="w-5 h-5 rounded-full bg-primary/15 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-[9px] font-bold text-primary">1</span>
              </div>
              <div>
                {!paletteVisible ? (
                  <button
                    onClick={onShowPalette}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Open the node palette
                  </button>
                ) : (
                  <span className="text-xs font-medium text-foreground/80">Browse the node palette</span>
                )}
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Choose from Processing, Control, Export and more categories
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1 text-muted-foreground/40">
              <ArrowRight className="w-3 h-3" />
            </div>

            <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-muted/40 border border-border/50">
              <div className="w-5 h-5 rounded-full bg-primary/15 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-[9px] font-bold text-primary">2</span>
              </div>
              <div>
                <span className="text-xs font-medium text-foreground/80 flex items-center gap-1">
                  <GripVertical className="w-3 h-3 inline text-muted-foreground/60" />
                  Drag nodes onto the canvas
                </span>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Or press <kbd className="px-1 py-px rounded bg-muted border border-border text-[9px] font-mono">Enter</kbd> after selecting a node type
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1 text-muted-foreground/40">
              <ArrowRight className="w-3 h-3" />
            </div>

            <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-muted/40 border border-border/50">
              <div className="w-5 h-5 rounded-full bg-primary/15 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-[9px] font-bold text-primary">3</span>
              </div>
              <div>
                <span className="text-xs font-medium text-foreground/80 flex items-center gap-1">
                  <MousePointer2 className="w-3 h-3 inline text-muted-foreground/60" />
                  Connect nodes and configure
                </span>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Drag from a <span className="font-semibold" style={{ color: '#6B7280' }}>◆ diamond</span> output to a <span className="font-semibold" style={{ color: '#93C5FD' }}>● circle</span> input
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tip: or load sample */}
        {registryLoaded && (
          <p className="text-[10px] text-muted-foreground/50">
            Tip: use <strong>Reload Types → Load Sample</strong> in the toolbar to load a pre-built pipeline
          </p>
        )}
      </div>
    </div>
  );
}
