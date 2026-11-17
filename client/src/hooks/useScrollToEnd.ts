import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface UseScrollToEndOptions {
  /**
   * Pixels of slack allowed at the bottom before the content counts as read.
   * Guards against sub-pixel rounding and browser zoom, which can leave
   * scrollTop + clientHeight a fraction short of scrollHeight.
   */
  tolerance?: number;
  /** When false, the tracker resets and reports "not read". */
  enabled?: boolean;
}

interface UseScrollToEndResult<T extends HTMLElement> {
  /** Attach to the scrollable element. */
  ref: React.RefObject<T>;
  /** Attach to the same element's onScroll. */
  onScroll: () => void;
  /** True once the user has reached the bottom (latches — stays true). */
  hasReachedEnd: boolean;
  /** Read progress, 0..1 — drives the progress bar. */
  progress: number;
  /** True when the content is short enough that no scrolling is needed. */
  isScrollable: boolean;
  /** Programmatically scroll to the bottom (the "skip to the end" affordance). */
  scrollToEnd: () => void;
  /** Reset the latch, e.g. when the document version changes. */
  reset: () => void;
}

/**
 * Tracks whether the user has scrolled a container to its end.
 *
 * Used to gate consent/acknowledgement buttons so that a user cannot agree to a
 * document they have not been shown in full — the standard "scroll to accept"
 * pattern expected of privacy notices and consent forms.
 *
 * Handles three cases that a naive onScroll handler gets wrong:
 *   - content shorter than the viewport (nothing to scroll — counts as read);
 *   - content that grows or shrinks after mount (fonts, images, expanding rows);
 *   - the container being resized by the user or by a viewport change.
 */
export function useScrollToEnd<T extends HTMLElement = HTMLDivElement>({
  tolerance = 24,
  enabled = true,
}: UseScrollToEndOptions = {}): UseScrollToEndResult<T> {
  const ref = useRef<T>(null);
  const [hasReachedEnd, setHasReachedEnd] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isScrollable, setIsScrollable] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    const { scrollTop, scrollHeight, clientHeight } = el;
    const maxScroll = scrollHeight - clientHeight;

    // Content fits — there is nothing below the fold, so it has been seen.
    if (maxScroll <= tolerance) {
      setIsScrollable(false);
      setProgress(1);
      setHasReachedEnd(true);
      return;
    }

    setIsScrollable(true);
    setProgress(Math.min(1, Math.max(0, scrollTop / maxScroll)));
    // Latch: once the end is reached, scrolling back up does not un-read it.
    if (scrollTop + clientHeight >= scrollHeight - tolerance) {
      setHasReachedEnd(true);
    }
  }, [tolerance]);

  const reset = useCallback(() => {
    setHasReachedEnd(false);
    setProgress(0);
    if (ref.current) ref.current.scrollTop = 0;
  }, []);

  const scrollToEnd = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    // Smooth scrolling settles asynchronously; measure() will latch via onScroll,
    // but set it here too so a reduced-motion instant jump also registers.
    setHasReachedEnd(true);
    setProgress(1);
  }, []);

  // Measure synchronously after layout so the button state is correct on the
  // first paint rather than flickering from disabled to enabled.
  useLayoutEffect(() => {
    if (!enabled) {
      setHasReachedEnd(false);
      setProgress(0);
      return;
    }
    measure();
  }, [enabled, measure]);

  // Re-measure when the container or its content changes size.
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    // The first child is the content wrapper; observing it catches content that
    // grows after mount without changing the container's own size.
    if (el.firstElementChild) observer.observe(el.firstElementChild);

    return () => observer.disconnect();
  }, [enabled, measure]);

  return { ref, onScroll: measure, hasReachedEnd, progress, isScrollable, scrollToEnd, reset };
}
