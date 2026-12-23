/* eslint-disable react-refresh/only-export-components */
"use client";
import * as React from "react";
import { toast } from "react-toastify";
import { getUnsentSales } from "../lib/localDb";
import { sendLeftoverSales } from "../services/leftoverSales";
import {
  ConnectivityController,
  type ConnectivityPhase,
  type ConnectivitySnapshot,
} from "../services/connectivityService";
import { serverUrl } from "../utils/constants";
import { useAuth } from "../hooks/useAuth";
import { refreshReceiptConfig } from "../services/receiptConfig/store";

export type ConnectivityStatus = ConnectivityPhase;

const BACKGROUND_REFRESH_MS = 5 * 60 * 1000;

interface ConnectivityContextValue extends ConnectivitySnapshot {
  /** Compatibility alias for older consumers. */
  lastCheckedAt: number | null;
  checkNow: () => Promise<ConnectivityStatus>;
  forceCheck: () => Promise<ConnectivityStatus>;
  /** Immediate check asked for by the person ("Réessayer"). */
  retry: () => Promise<ConnectivityStatus>;
  reportNetworkFailure: () => void;
}

/** Sales left by the former offline mode are handed to the server. */
async function recoverLeftoverSales(): Promise<void> {
  try {
    if ((await getUnsentSales()).length === 0) return;
    const { synced, attention } = await sendLeftoverSales();
    if (synced > 0) toast.success(`Anciennes ventes récupérées et enregistrées sur le serveur : ${synced}.`);
    if (attention > 0) toast.warning(`Anciennes ventes à vérifier : ${attention}. Ouvrez « Ventes à récupérer ».`);
  } catch { /* kept on the device and tried again */ }
}

const unavailableCheck = async (): Promise<ConnectivityStatus> => "offline";
const ConnectivityContext = React.createContext<ConnectivityContextValue>({
  status: "checking",
  lastSuccessfulCheck: null,
  lastAttempt: null,
  lastCheckedAt: null,
  consecutiveFailures: 0,
  checkNow: unavailableCheck,
  forceCheck: unavailableCheck,
  retry: unavailableCheck,
  reportNetworkFailure: () => undefined,
});

export const useConnectivity = () => React.useContext(ConnectivityContext);

export const ConnectivityProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [controller] = React.useState(
    () => new ConnectivityController(`${serverUrl}/health`),
  );
  const snapshot = React.useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const { token } = useAuth();
  const previousStable = React.useRef<"online" | "offline" | "degraded" | null>(null);
  const handledOnlineToken = React.useRef<string | null>(null);

  React.useEffect(() => {
    controller.start();

    const handleOnline = () => { void controller.browserOnline(); };
    const handleOffline = () => controller.browserOffline();
    const handleFocus = () => { void controller.activityHint(); };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void controller.activityHint();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      controller.stop();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [controller]);

  React.useEffect(() => {
    if (snapshot.status === "checking" || snapshot.status === "reconnecting") return;

    const before = previousStable.current;
    previousStable.current = snapshot.status;
    if (snapshot.status !== "online") {
      handledOnlineToken.current = null;
      if (before === "online") {
        toast.error("Connexion perdue. Les enregistrements sont suspendus.");
      }
      return;
    }

    if (!token || handledOnlineToken.current === token) return;
    handledOnlineToken.current = token;
    if (before && before !== "online") {
      toast.success("Connexion rétablie.");
    }
    window.dispatchEvent(new CustomEvent("backend-online"));
    void refreshReceiptConfig().catch(() => undefined);

    void recoverLeftoverSales();
  }, [snapshot.status, token]);

  // Receipts always print from this device's copy of the published
  // configuration; a tiny check keeps it recent while the app stays open.
  React.useEffect(() => {
    if (snapshot.status !== "online" || !token) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshReceiptConfig().catch(() => undefined);
      void recoverLeftoverSales();
    }, BACKGROUND_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [snapshot.status, token]);

  const checkNow = React.useCallback(
    async (): Promise<ConnectivityStatus> => controller.checkNow(),
    [controller],
  );
  const reportNetworkFailure = React.useCallback(
    () => controller.reportNetworkFailure(),
    [controller],
  );
  const value = React.useMemo<ConnectivityContextValue>(() => ({
    ...snapshot,
    lastCheckedAt: snapshot.lastAttempt,
    checkNow,
    forceCheck: checkNow,
    retry: controller.browserOnline,
    reportNetworkFailure,
  }), [checkNow, controller, reportNetworkFailure, snapshot]);

  return <ConnectivityContext.Provider value={value}>{children}</ConnectivityContext.Provider>;
};
