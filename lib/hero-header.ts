"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

/**
 * A page whose picture runs up under the site header says so here, and the
 * header goes clear over it until the page scrolls (as it does over the
 * landing hero). The header cannot know from the address alone: an event
 * without a cover, or an address that leads nowhere, has nothing to be
 * clear over.
 */
let claims = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Call from the page that puts a picture under the header. */
export function useHeroUnderHeader(active = true) {
  // Before paint, so the header never shows solid over the picture first.
  useLayoutEffect(() => {
    if (!active) return;
    claims += 1;
    listeners.forEach((listener) => listener());
    return () => {
      claims -= 1;
      listeners.forEach((listener) => listener());
    };
  }, [active]);
}

/**
 * For the header: is a picture under it? On the server the answer is
 * `assumed` (the address suggests one), so the first paint is already right
 * for the usual case.
 */
export function useHeroClaimed(assumed: boolean) {
  return useSyncExternalStore(
    subscribe,
    () => claims > 0,
    () => assumed,
  );
}
