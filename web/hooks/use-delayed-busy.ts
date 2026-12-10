"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Spinner delay (ui-principles-3 §13): a loader appears only once work has taken 300ms, and once
 * shown it stays at least 500ms, so fast work never flashes a spinner and slow work never
 * flickers one. The label ("Retrying…") and the disabled state still change at once; only the
 * spinner waits.
 */
export function useDelayedBusy(busy: boolean, { delay = 300, min = 500 } = {}) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (busy) {
      const t = setTimeout(() => {
        shownAt.current = performance.now();
        setShown(true);
      }, delay);
      return () => clearTimeout(t);
    }
    const left = min - (performance.now() - shownAt.current);
    const t = setTimeout(() => setShown(false), Math.max(0, left));
    return () => clearTimeout(t);
  }, [busy, delay, min]);

  return shown;
}
