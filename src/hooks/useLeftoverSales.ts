import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { countLeftoverSales, type SyncState } from "../lib/localDb";
import type { NavigationItem } from "../components/navigationConfig";

const EMPTY: Record<SyncState, number> = {
  PENDING: 0, PENDING_CONFIRMATION: 0, SYNCING: 0, SYNCED: 0, CONFLICT: 0, FAILED_RETRYABLE: 0, FAILED_PERMANENT: 0,
};

/** Sales of the former offline mode still waiting for the server on this device. */
export function useLeftoverSales() {
  const [counts, setCounts] = useState<Record<SyncState, number>>(EMPTY);
  useEffect(() => {
    const subscription = liveQuery(countLeftoverSales).subscribe({ next: setCounts, error: () => setCounts(EMPTY) });
    return () => subscription.unsubscribe();
  }, []);
  const pending = counts.PENDING + counts.PENDING_CONFIRMATION + counts.SYNCING + counts.FAILED_RETRYABLE;
  const attention = counts.CONFLICT + counts.FAILED_PERMANENT;
  return { counts, pending, attention };
}

/** The recovery screen is listed only while something remains to recover. */
export const withLeftoverSales = (items: NavigationItem[], remaining: number): NavigationItem[] =>
  items.flatMap((item) => (item.id !== "sync" ? [item] : remaining > 0 ? [{ ...item, badge: remaining }] : []));
