import { Link, useLocation } from "react-router-dom";
import { Eye, MapPin } from "lucide-react";
import { REGION_SCOPE_LABELS, regionScopeOf } from "../hooks/useRegionScope";
import { navigationSections } from "./navigationConfig";
import { ConnectionChip } from "./ConnectionStatus";
import ThemeButton from "./ThemeButton";
import { useAuth } from "../hooks/useAuth";

const navigationItems = navigationSections.flatMap((section) => section.items);

export default function AppHeader() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const current = navigationItems.find((item) =>
    pathname === item.path || (item.path !== "/" && pathname.startsWith(`${item.path}/`)),
  );
  const scope = regionScopeOf(user);
  const readOnly = user?.role === "shareholder";

  return (
    <header className="app-header">
      <Link to="/" className="app-header-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" aria-label="Retour à l’accueil">
        <span className="app-header-mark" aria-hidden="true"><img src="/Mrcleanlogo.png" alt="" /></span>
        <span>
          <small>C'est Dieu qui partage</small>
          <strong>{current?.label ?? "Espace de travail"}</strong>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-2">
        {scope && (
          <span
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800"
            title={readOnly ? "Compte actionnaire : consultation uniquement" : "Votre compte est limité à cette région"}
          >
            {readOnly ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
            {REGION_SCOPE_LABELS[scope]}
            <span className="hidden md:inline">{readOnly ? "· consultation" : "· votre région"}</span>
          </span>
        )}
        <ConnectionChip />
        <ThemeButton />
      </div>
    </header>
  );
}
