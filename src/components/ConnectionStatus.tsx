import { LoaderCircle, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { useConnectivity } from "../context/ConnectivityContext";

/** Header chip: is the server reachable right now? */
export function ConnectionChip() {
  const { status } = useConnectivity();
  const [label, Icon, tone] = status === "online"
    ? ["En ligne", Wifi, "border-emerald-200 bg-emerald-50 text-emerald-700"] as const
    : status === "checking" || status === "reconnecting"
      ? ["Connexion…", LoaderCircle, "border-slate-200 bg-slate-50 text-slate-700"] as const
      : ["Pas de connexion", WifiOff, "border-red-200 bg-red-50 text-red-700"] as const;
  return (
    <span role="status" className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold ${tone}`}>
      <Icon className={`h-3.5 w-3.5 ${Icon === LoaderCircle ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />{label}
    </span>
  );
}

/** Shown on every screen while the server can't be reached. */
export function ConnectionBanner() {
  const { status, retry } = useConnectivity();
  if (status === "online" || status === "checking") return null;
  return (
    <div className="mx-4 mt-4 sm:mx-6 lg:mx-8">
      <div className="ui-alert ui-alert-danger items-center" role="alert">
        <WifiOff aria-hidden="true" />
        <p className="min-w-0 flex-1"><strong className="font-semibold">{status === "degraded" ? "Serveur momentanément indisponible." : "Connexion Internet requise."}</strong> Rien n'est enregistré tant que la connexion n'est pas rétablie.</p>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => void retry()} disabled={status === "reconnecting"}>
          <RefreshCw className={status === "reconnecting" ? "motion-safe:animate-spin" : ""} /> Réessayer
        </button>
      </div>
    </div>
  );
}
