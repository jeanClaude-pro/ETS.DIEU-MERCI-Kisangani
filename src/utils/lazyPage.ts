import { lazy, type ComponentType } from "react";

const KEY = "page-reload-at";
const RETRY_AFTER_MS = 30_000;

/** True once per half minute: enough to pick up a new version, never a loop. */
export function mayReload(last: string | null, now: number): boolean {
  const at = Number(last);
  return !last || !Number.isFinite(at) || now - at > RETRY_AFTER_MS;
}

/**
 * A screen loaded on demand. When the site was updated while this tab stayed
 * open, the old file no longer exists: the page reloads by itself, once, to
 * get the new version. A second failure is shown by the error screen.
 */
export const lazyPage = (load: () => Promise<{ default: ComponentType }>) => lazy(async () => {
  try {
    return await load();
  } catch (error) {
    let reload = false;
    try {
      reload = navigator.onLine && mayReload(sessionStorage.getItem(KEY), Date.now());
      if (reload) sessionStorage.setItem(KEY, String(Date.now()));
    } catch { reload = false; /* without storage a loop could not be stopped */ }
    if (!reload) throw error;
    window.location.reload();
    return new Promise<never>(() => undefined);
  }
});
